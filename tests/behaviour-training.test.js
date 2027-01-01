/* Behavioural tests for the main learning loop in the real app (jsdom). */
const test = require('node:test');
const assert = require('node:assert/strict');
const { bootApp } = require('./helpers/app-dom.cjs');

/** Indexes (1-based) of the correct options for the question on screen. */
function correctOptions(app) {
  const AT = app.window.AT, session = AT.currentSession();
  const q = AT.dataset.questions.find((x) => x.id === session.ids[session.index]);
  // Copy: arrays from the jsdom realm are not deepStrictEqual to Node arrays.
  return Array.from(AT.keyApi.forQuestion(q).answers);
}

test('тренировка: ответ, проверка, разбор и переход дальше; прогресс сохраняется', async () => {
  let app = await bootApp({ hash: '#/train' });
  try {
    app.click('[data-action="start-train"]');
    await app.waitFor(() => app.$('.runner [data-action="toggle-option"]'), { message: 'первый вопрос' });
    assert.equal(app.window.location.hash, '#/run');
    const check = () => app.$('[data-action="check"]');
    assert.equal(check().disabled, true, 'без выбора проверить нельзя');

    const right = correctOptions(app);
    for (const index of right) app.click(`[data-action="toggle-option"][data-index="${index}"]`);
    assert.equal(check().disabled, false);
    // Options are shuffled on screen: compare as sets.
    const byNumber = (a, b) => a - b;
    assert.deepEqual(app.$$('[data-action="toggle-option"][aria-pressed="true"]').map((b) => Number(b.dataset.index)).sort(byNumber), right.slice().sort(byNumber));
    app.click('[data-action="check"]');
    await app.waitFor(() => app.$('[data-action="next"]'), { message: 'разбор ответа' });
    for (const index of right) assert.match(app.$(`[data-action="toggle-option"][data-index="${index}"]`).textContent, /верно/);

    const AT = app.window.AT, session = AT.currentSession(), firstId = session.ids[0];
    assert.equal(session.results[firstId].correct, true);
    app.click('[data-action="next"]');
    await app.waitFor(() => AT.currentSession().index === 1, { message: 'второй вопрос' });

    // Незаконченная тренировка переживает перезагрузку и предлагается на «Базах».
    const id = AT.currentSession().id;
    app = await app.reloaded();
    await app.go('#/tests');
    await app.waitFor(() => app.$('.banner--resume'), { message: 'баннер продолжения' });
    assert.match(app.text('.banner--resume'), /Незаконченная тренировка/);
    app.click('.banner--resume');
    await app.waitFor(() => app.window.location.hash === '#/run' && app.$('.runner'));
    assert.equal(app.window.AT.currentSession().id, id);
    assert.equal(app.window.AT.currentSession().index, 1);
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});


test('избранное — независимый фильтр для любого режима; подсказки объясняют повторение', async () => {
  const app = await bootApp({ hash: '#/train' });
  try {
    const AT = app.window.AT;
    const favoriteIds = Array.from(AT.dataset.questions.slice(0, 3), q => q.id);
    favoriteIds.forEach(id => AT.annotations.toggleFavorite(id));
    assert.deepEqual(Array.from(AT.pickQuestions({ topicIds: ['all'], scope: 'smart', limit: 0, favoritesOnly: true })).sort(),
      favoriteIds.slice().sort(), 'фильтр применяется после умной очереди');
    assert.equal(app.$('[data-scope="favorites"]'), null, 'отдельного режима избранного нет');

    app.click('[data-action="scope-info"][data-scope-info="due"]');
    assert.equal(app.$('[data-scope-note="due"]').hidden, false);
    assert.match(app.text('[data-scope-note="due"]'), /графику интервального повторения/);
    app.click('[data-action="scope-info"][data-scope-info="smart"]');
    assert.equal(app.$('[data-scope-note="smart"]').hidden, false);
    assert.match(app.text('[data-scope-note="smart"]'), /неправильно/);

    const toggle = app.$('[data-favorites-only]');
    assert.equal(toggle.checked, false);
    app.click(toggle);
    await app.waitFor(() => app.$('[data-favorites-only]').checked, { message: 'фильтр избранного включён' });
    assert.match(app.text('#app'), /Доступно по текущему фильтру: 3/);
    app.click('[data-action="start-train"]');
    await app.waitFor(() => app.$('.runner'), { message: 'тренировка избранных' });
    assert.deepEqual(Array.from(AT.currentSession().ids).sort(), favoriteIds.slice().sort());
    assert.match(AT.currentSession().label, /Избранное/);
    assert.equal(app.window.localStorage.getItem('medzo-train-favorites-only-v1'), '1');
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('старые ссылки на избранные переводятся на независимый фильтр', async () => {
  const app = await bootApp({ hash: '#/train?scope=favorites' });
  try {
    assert.equal(app.$('[data-scope="all"].is-active') !== null, true, 'выбран обычный режим «Все подряд»');
    assert.equal(app.$('[data-scope="favorites"]'), null, 'отдельного режима больше нет');
    assert.equal(app.$('[data-favorites-only]').checked, true, 'фильтр избранного включён');
    assert.equal(app.window.localStorage.getItem('medzo-train-favorites-only-v1'), '1');
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('ошибочный ответ подсвечивает пропущенные варианты, отрабатывается по старой ссылке «Ошибки» и разбирается из статистики', async () => {
  const app = await bootApp({ hash: '#/train' });
  try {
    app.click('[data-action="start-train"]');
    await app.waitFor(() => app.$('.runner [data-action="toggle-option"]'));
    const AT = app.window.AT, right = correctOptions(app);
    const total = app.$$('[data-action="toggle-option"]').length;
    const wrong = Array.from({ length: total }, (_, i) => i + 1).find((i) => !right.includes(i));
    app.click(`[data-action="toggle-option"][data-index="${wrong}"]`);
    app.click('[data-action="check"]');
    await app.waitFor(() => app.$('[data-action="next"]'));
    assert.match(app.$(`[data-action="toggle-option"][data-index="${wrong}"]`).textContent, /лишнее/);
    for (const index of right) assert.match(app.$(`[data-action="toggle-option"][data-index="${index}"]`).textContent, /пропущено/);
    const qid = AT.currentSession().ids[0];
    assert.equal(AT.currentSession().results[qid].correct, false);

    // Старая ссылка на «Ошибки» открывает «Умную очередь» в «Тестах»: ошибка в ней первая.
    app.window.location.hash = '#/mistakes';
    await app.waitFor(() => app.window.location.hash === '#/train?scope=smart' && app.$('[data-scope="smart"].is-active'), { message: '«Умная очередь»' });
    assert.equal(app.$('[data-scope="wrong"]'), null, 'режима «Только ошибки» нет');
    assert.equal(app.$('[data-scope="learning"]'), null, 'режима «Не освоено» нет');
    assert.equal(app.$('.anatomy-training-nav [aria-current="page"]').textContent, 'Тесты');
    // Прошлый тест не закончен: «Начать новый тест» просит подтверждения.
    app.click('[data-action="start-train"]');
    await app.waitFor(() => app.$('.modal [data-modal="ok"]'), { message: 'подтверждение нового теста' });
    app.click('.modal [data-modal="ok"]');
    await app.waitFor(() => AT.currentSession() && app.$('.runner'), { message: 'отработка ошибки' });
    assert.equal(AT.currentSession().ids[0], qid, 'ошибка — первой в умной очереди');

    // «Разобрать ошибки» в статистике — ровно те вопросы, что в ошибках, без добора.
    const mistakes = Array.from(AT.analytics.mistakes(), (q) => q.id);
    assert.ok(mistakes.includes(qid));
    await app.go('#/stats');
    await app.waitFor(() => !app.$('.modal'), { message: 'прошлое подтверждение закрыто' });
    assert.match(app.text('[data-action="train-mistakes"]:not([data-topic])'), new RegExp('Разобрать ошибки \\(' + mistakes.length + '\\)'));
    app.click('[data-action="train-mistakes"]:not([data-topic])');
    await app.waitFor(() => app.$('.modal [data-modal="ok"]'), { message: 'подтверждение: тест не закончен' });
    app.click('.modal [data-modal="ok"]');
    await app.waitFor(() => app.window.location.hash === '#/run' && app.$('.runner'), { message: 'разбор ошибок' });
    assert.deepEqual(Array.from(AT.currentSession().ids).sort(), mistakes.slice().sort());
    assert.equal(AT.currentSession().label, 'Разбор ошибок');

    // Повторные заходы в статистику не копят подтверждения: одно окно на одно нажатие.
    const topic = AT.dataset.byId.get(qid).topic;
    const inTopic = Array.from(AT.analytics.mistakes().filter((q) => q.topic === topic), (q) => q.id);
    for (let i = 0; i < 3; i++) { await app.go('#/tests'); await app.go('#/stats'); }
    const topicButton = app.$(`.tp-row [data-action="train-mistakes"][data-topic="${topic}"]`);
    assert.match(topicButton.textContent, new RegExp('Разобрать ошибки \\(' + inTopic.length + '\\)'));
    assert.equal(app.$$('.tp-row [data-action="train-mistakes"]').length, new Set(Array.from(AT.analytics.mistakes(), (q) => q.topic)).size, 'кнопка только у тем с ошибками');
    app.click(topicButton);
    await app.waitFor(() => app.$('.modal [data-modal="ok"]'), { message: 'подтверждение для темы' });
    await app.settle();
    assert.equal(app.$$('.modal').length, 1, 'окно подтверждения одно');
    app.click('.modal [data-modal="ok"]');
    await app.waitFor(() => app.window.location.hash === '#/run' && AT.currentSession().label !== 'Разбор ошибок', { message: 'разбор ошибок темы' });
    assert.deepEqual(Array.from(AT.currentSession().ids).sort(), inTopic.sort());
    assert.equal(AT.currentSession().label, 'Разбор ошибок · ' + AT.dataset.topics.find((t) => t.id === topic).title);
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('выбор нескольких тем в тестах не закрывает список и сужает подборку', async () => {
  const app = await bootApp({ hash: '#/train' });
  try {
    const picker = app.$('[data-topic-picker]');
    picker.open = true;
    const topics = () => app.$$('[data-topic-picker] [data-topic]:not([data-topic="all"])');
    app.click(topics()[0]);
    await app.settle();
    app.click(topics()[1]);
    await app.settle();
    assert.equal(app.$('[data-topic-picker]').open, true);
    assert.equal(app.$$('[data-topic-picker] [aria-pressed="true"]').length, 2);
    const chosen = topics().filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.dataset.topic);
    app.click('[data-action="start-train"]');
    await app.waitFor(() => app.window.AT.currentSession());
    const AT = app.window.AT, session = AT.currentSession();
    assert.ok(session.ids.every((id) => chosen.includes(AT.dataset.questions.find((q) => q.id === id).topic)), 'только выбранные темы');
  } finally { app.close(); }
});

test('без ошибок старая ссылка «Ошибки» не тупик: открывается «Умная очередь»; в статистике нет пустого разбора', async () => {
  const app = await bootApp({ hash: '#/mistakes' });
  try {
    await app.waitFor(() => app.window.location.hash === '#/train?scope=smart' && app.$('[data-scope="smart"].is-active'), { message: '«Умная очередь»' });
    assert.deepEqual(app.$$('[data-scope]').map((b) => b.dataset.scope), ['due', 'smart', 'unseen', 'all']);
    assert.equal(app.$('[data-action="start-train"]').disabled, false);
    assert.ok(!app.$$('.anatomy-training-nav a').some((a) => a.textContent === 'Ошибки'), 'вкладки «Ошибки» нет');
    await app.go('#/stats');
    assert.equal(app.$$('#app a[href="#/mistakes"]').length, 0);
    assert.equal(app.$('[data-action="train-mistakes"]'), null, 'без ошибок кнопки разбора нет');
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});
