/* Режим заучивания на экране тренировки: переключатель с пояснением, карусель
   внутри сеанса, статистика и валюта только за первый ответ, итоги. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { bootApp } = require('./helpers/app-dom.cjs');

const KEY = 'medzo-train-memorize-v1';
const current = (app) => { const AT = app.window.AT, s = AT.currentSession(); return AT.dataset.byId.get(s.memo.current); };
const right = (app) => Array.from(app.window.AT.keyApi.forQuestion(current(app)).answers);
async function answer(app, correct) {
  const ok = right(app);
  const pick = correct ? ok : [app.$$('[data-action="toggle-option"]').map((b) => Number(b.dataset.index)).find((i) => !ok.includes(i))];
  for (const i of pick) app.click(`[data-action="toggle-option"][data-index="${i}"]`);
  app.click('[data-action="check"]');
  await app.waitFor(() => app.$('[data-action="next"]'), { message: 'разбор' });
}
async function next(app) {
  const before = app.window.AT.currentSession() && app.window.AT.currentSession().memo.turn;
  app.click('[data-action="next"]');
  await app.waitFor(() => !app.$('[data-action="next"]') || app.window.location.hash === '#/summary', { message: 'следующая карточка' });
  return before;
}

test('переключатель внизу: пояснение скрыто до нажатия «i», выбор запоминается', async () => {
  let app = await bootApp({ hash: '#/train' });
  try {
    const footer = app.$('.panel__footer--train');
    assert.ok(footer.querySelector('[data-memorize]'), 'переключатель рядом с «Начать»');
    assert.equal(app.$('[data-memorize]').checked, false);
    assert.equal(app.$('#memorizeNote').hidden, true, 'пояснение скрыто');
    app.click('[data-action="memorize-info"]');
    assert.equal(app.$('#memorizeNote').hidden, false);
    assert.equal(app.$('[data-action="memorize-info"]').getAttribute('aria-expanded'), 'true');
    assert.match(app.text('#memorizeNote'), /В работе 7 вопросов.*только за первый ответ/s);
    app.click('[data-action="memorize-info"]');
    assert.equal(app.$('#memorizeNote').hidden, true);
    // Режимов «Не освоено» и «Только ошибки» нет.
    assert.deepEqual(app.$$('[data-scope]').map((b) => b.dataset.scope), ['due', 'smart', 'favorites', 'unseen', 'all']);

    app.$('[data-memorize]').click();
    assert.equal(app.window.localStorage.getItem(KEY), '1');
    app = await app.reloaded();
    await app.waitFor(() => app.$('[data-memorize]'));
    assert.equal(app.$('[data-memorize]').checked, true);
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('карусель: ошибка возвращается через 3 карточки; повтор не меняет статистику и валюту', async () => {
  let app = await bootApp({ hash: '#/train', storage: { [KEY]: '1' } });
  try {
    app.click('[data-action="set-limit"][data-limit="10"]');
    app.click('[data-action="start-train"]');
    await app.waitFor(() => app.$('.runner [data-action="toggle-option"]'), { message: 'первый вопрос' });
    const AT = app.window.AT, session = AT.currentSession();
    assert.ok(session.memo, 'сеанс в режиме заучивания');
    assert.match(session.label, /^Заучивание · /);
    assert.match(app.text('.runner__counter'), /^Выучено 0 из 10$/);
    assert.equal(app.$('[data-action="prev"]'), null, '«Назад» нет');
    assert.ok(app.$('[data-action="memo-finish"]'), '«Завершить» в любой момент');

    const hardId = session.memo.current;
    await answer(app, false);
    assert.match(app.text('.memo-note'), /Вернётся через 3 вопроса/);
    const firstProgress = { ...AT.progressOf(hardId) };
    assert.equal(firstProgress.attempts, 1);
    const coins = AT.game.ensure().coins;

    for (let i = 0; i < 3; i++) {
      await next(app);
      assert.notEqual(current(app).id, hardId);
      await answer(app, true);
      assert.match(app.text('.memo-note'), /Выучен/);
    }
    assert.match(app.text('.runner__counter'), /^Выучено 3 из 10$/);
    const coinsAfterFirst = AT.game.ensure().coins;
    assert.ok(coinsAfterFirst > coins, 'за первые верные ответы валюта начислена');

    await next(app);
    assert.equal(current(app).id, hardId, 'ошибочный вопрос вернулся через 3 карточки');
    assert.equal(app.$('[data-action="check"]').disabled, true, 'повтор начинается с чистого выбора');
    assert.match(app.$$('.question .badge--accent').map((b) => b.textContent).join(' '), /Повтор/);
    await answer(app, true);
    assert.match(app.text('.memo-note'), /Ещё раз верно — и выучен/);
    assert.deepEqual({ ...AT.progressOf(hardId) }, firstProgress, 'повтор не пишется в прогресс');
    assert.equal(AT.game.ensure().coins, coinsAfterFirst, 'за повтор валюты нет');
    assert.equal(session.results[hardId].correct, false, 'в итогах — первый ответ');

    // Карусель переживает перезагрузку на середине.
    app = await app.reloaded();
    await app.go('#/run');
    await app.waitFor(() => app.$('.runner'), { message: 'сеанс восстановлен' });
    assert.match(app.text('.runner__counter'), /^Выучено 3 из 10$/);
    assert.ok(app.$('[data-action="next"]'), 'разбор ответа сохранён');
    assert.equal(app.$('[data-action="prev"]'), null);
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('итоги: все выбранные выучены — сеанс заканчивается сам; «Завершить» — в итоги идут показанные', async () => {
  let app = await bootApp({ hash: '#/train', storage: { [KEY]: '1' } });
  try {
    app.click('[data-action="set-limit"][data-limit="10"]');
    app.click('[data-action="start-train"]');
    await app.waitFor(() => app.$('.runner [data-action="toggle-option"]'));
    const AT = app.window.AT;
    const hardId = AT.currentSession().memo.current;
    let guard = 0, wrongOnce = true;
    while (app.window.location.hash === '#/run' && guard++ < 40) {
      const id = current(app).id;
      await answer(app, !(id === hardId && wrongOnce));
      if (id === hardId) wrongOnce = false;
      await next(app);
    }
    await app.waitFor(() => app.window.location.hash === '#/summary', { message: 'итоги' });
    assert.match(app.text('.memo-result'), /Выучено 10 из 10 · повторов: 2/);
    assert.match(app.text('.memo-result'), /по первому ответу/);
    assert.match(app.text('.result-hero'), /9 из 10 оценённых вопросов верно/);
    assert.match(app.text('[data-action="retry-hard"]'), /Заучить трудные ещё раз \(1\)/);
    const record = AT.getState().sessions[0];
    assert.equal(record.memorize, true);
    assert.equal(record.learned, 10);
    assert.equal(record.repeats, 2);
    assert.equal(record.total, 10);

    app.click('[data-action="retry-hard"]');
    await app.waitFor(() => AT.currentSession() && app.$('.runner'), { message: 'заучивание трудных' });
    assert.deepEqual(Array.from(AT.currentSession().ids), [hardId]);
    assert.ok(AT.currentSession().memo, 'снова в режиме заучивания');

    // Досрочное завершение: в итоги и историю — только показанные вопросы.
    app.close();
    app = await bootApp({ hash: '#/train', storage: { [KEY]: '1' } });
    app.click('[data-action="set-limit"][data-limit="20"]');
    app.click('[data-action="start-train"]');
    await app.waitFor(() => app.$('.runner [data-action="toggle-option"]'));
    await answer(app, true); await next(app);
    await answer(app, false);
    app.click('[data-action="memo-finish"]');
    await app.waitFor(() => app.$('.modal [data-modal="ok"]'), { message: 'подтверждение' });
    assert.match(app.text('.modal'), /Выучено 1 из 20/);
    app.click('.modal [data-modal="ok"]');
    await app.waitFor(() => app.window.location.hash === '#/summary', { message: 'итоги' });
    assert.equal(app.window.AT.getState().sessions[0].total, 2);
    assert.match(app.text('.memo-result'), /Выучено 1 из 20 · повторов: 0 · не доучены: 1/);
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('награда за выучивание: +8 валюты и +4 рейтинга после ошибки, не чаще раза в день на вопрос', async () => {
  const app = await bootApp({ hash: '#/train', storage: { [KEY]: '1' } });
  try {
    app.click('[data-action="set-limit"][data-limit="10"]');
    app.click('[data-action="start-train"]');
    await app.waitFor(() => app.$('.runner [data-action="toggle-option"]'));
    const AT = app.window.AT, game = () => AT.game.ensure();
    const hardId = AT.currentSession().memo.current;
    await answer(app, false);
    for (let i = 0; i < 3; i++) { await next(app); await answer(app, true); }
    await next(app);
    assert.equal(current(app).id, hardId);
    await answer(app, true);
    const before = { coins: game().coins, rating: game().rating };
    // Ещё один верный повтор (через 5 карточек) — и вопрос выучен после ошибки.
    for (let i = 0; i < 5; i++) { await next(app); await answer(app, true); }
    const between = { coins: game().coins, rating: game().rating };
    await next(app);
    assert.equal(current(app).id, hardId);
    await answer(app, true);
    assert.match(app.text('.memo-note'), /Выучен · \+8 валюты и \+4 рейтинга/);
    assert.equal(game().coins - between.coins, 8);
    assert.equal(game().rating - between.rating, 4);
    assert.ok(between.coins > before.coins, 'новые вопросы по-прежнему дают валюту за первый ответ');
    assert.match(AT.progressOf(hardId).learnedOn, /^\d{4}-\d{2}-\d{2}$/);
    const g = AT.game.sessionGame(AT.currentSession());
    assert.equal(g.learnedCount, 1);
    assert.equal(g.learnCoins, 8);

    // Второй раз за день тот же вопрос награды не даёт.
    assert.equal(AT.game.awardLearned(AT.currentSession(), AT.dataset.byId.get(hardId)), null);

    let guard = 0;
    for (;;) {
      await next(app);
      await app.settle();
      if (app.window.location.hash !== '#/run' || guard++ > 40) break;
      await answer(app, true);
    }
    await app.waitFor(() => app.window.location.hash === '#/summary', { message: 'итоги' });
    assert.match(app.text('.game-result:not(.memo-result)'), /валюты за ответы · \+8 валюты за выучивание \(1 вопрос\)/);
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});
