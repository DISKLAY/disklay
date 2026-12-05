/* Сеть пропала посреди теста (сессия началась онлайн): ответы сохраняются на
   устройстве, страница не перезагружается, после возврата сети они уходят в облако. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { bootApp } = require('./helpers/app-dom.cjs');

const session = JSON.stringify({ userId: '777', session: 'user.token', expiresAt: Math.floor(Date.now() / 1000) + 3600 });

function cloud() {
  const state = { revision: 0, snapshot: { schema: 1, records: {} }, puts: [] };
  state.handlers = {
    'medzo-study-sync': (body) => {
      if (body.action === 'get') return { revision: state.revision, snapshot: state.snapshot };
      if (body.action === 'put') {
        if (body.revision !== state.revision) return { __status: 409, body: { conflict: true } };
        state.revision += 1; state.snapshot = body.snapshot; state.puts.push(body.snapshot);
        return { revision: state.revision };
      }
      if (body.action === 'leaderboard-get') return { leaders: [], member: null };
      if (body.action === 'histology-get') return { overrides: {} };
      return { ok: true };
    },
    'medzo-oral-sync': () => ({ revision: 0, snapshot: { schema: 1, tickets: {}, cards: {} } }),
    'medzo-myology-sync': () => ({ revision: 0, snapshot: { schema: 1, skills: {}, questions: {} } }),
  };
  return state;
}
const cloudProgress = (c) => {
  const record = c.snapshot.records['anatomy-colloquium-v1'];
  return record && record.progress || {};
};

test('онлайн-старт: офлайн посреди теста — ответ сохранён на устройстве и после сети ушёл в облако без перезагрузки', async () => {
  const c = cloud();
  const app = await bootApp({ hash: '#/train', storage: { 'anatomy-colloquium-selected': '1', 'medzo-study-sync-session-v1': session }, functions: c.handlers });
  try {
    const { window } = app, AT = window.AT;
    app.click('[data-action="start-train"]');
    await app.waitFor(() => AT.currentSession(), { message: 'тренировка началась' });
    await app.waitFor(() => c.puts.length >= 1, { message: 'первое сохранение в облако' });

    app.setOnline(false);
    await app.settle();
    assert.equal(app.$('#offlineBanner').hidden, false, 'баннер офлайна показан');
    assert.match(app.text('#offlineBanner'), /сохраняется на устройстве и отправится в облако/);
    assert.equal(app.$('#offlineReload').hidden, true);

    const putsBefore = c.puts.length;
    const id = AT.currentSession().ids[AT.currentSession().index];
    const q = AT.dataset.questions.find((x) => x.id === id);
    for (const index of AT.keyApi.forQuestion(q).answers) app.click(`[data-action="toggle-option"][data-index="${index}"]`);
    app.click('[data-action="check"]');
    await app.waitFor(() => app.$('[data-action="next"]'), { message: 'ответ проверен' });
    await new Promise((resolve) => setTimeout(resolve, 1800)); // дольше задержки автосинхронизации
    const saved = JSON.parse(window.localStorage.getItem('anatomy-colloquium-v1'));
    assert.equal(saved.progress[id].attempts, 1, 'ответ записан на устройство');
    assert.equal(c.puts.length, putsBefore, 'в офлайне облако не трогаем');
    assert.equal(cloudProgress(c)[id], undefined);

    app.setOnline(true);
    await app.waitFor(() => cloudProgress(c)[id], { message: 'офлайн-ответ отправлен в облако' });
    assert.equal(cloudProgress(c)[id].attempts, 1);
    assert.equal(app.$('#offlineBanner').hidden, true, 'баннер скрыт');
    assert.equal(app.reloadRequested, false, 'страница не перезагружалась');
    assert.ok(AT.currentSession(), 'тренировка продолжается');
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('офлайн-старт с действиями: после возврата сети пустое состояние не уходит в облако, «Обновить» загружает прогресс', async () => {
  // Устройство и облако синхронизированы: в облаке и на устройстве один ответ.
  const c = cloud();
  const progress = { q1: { attempts: 3, correct: 3, wrong: 0, streak: 3, last: 'correct', lastAt: Date.now() - 86400000 } };
  const record = { progress };
  c.revision = 4; c.snapshot = { schema: 2, records: { 'anatomy-colloquium-v1': record } };
  const { digest } = require('../js/study-sync-engine.js');
  const storage = {
    'anatomy-colloquium-selected': '1',
    'anatomy-colloquium-v1': JSON.stringify(record),
    'medzo-study-sync-session-v1': session,
    'medzo-study-sync-meta-v1': JSON.stringify({ userId: '777', revision: 4, hash: await digest(c.snapshot) }),
  };
  const app = await bootApp({ hash: '#/train', storage, offline: true, functions: c.handlers });
  try {
    assert.equal(app.window.MedzoOffline.scratch, true);
    assert.equal(app.window.AT.analytics.progressOf('q1').attempts, 0, 'офлайн-старт — чистый лист');
    app.$('[data-action="start-train"]').dispatchEvent(new app.window.Event('pointerdown', { bubbles: true }));
    app.click('[data-action="start-train"]');
    await app.settle();

    app.setOnline(true);
    await new Promise((resolve) => setTimeout(resolve, 1800));
    assert.equal(app.reloadRequested, false, 'тест не обрывается');
    assert.match(app.text('#offlineBanner'), /Сеть появилась/);
    assert.equal(app.$('#offlineReload').hidden, false);
    assert.equal(c.puts.length, 0, 'облако не перезаписано пустым состоянием');
    assert.equal(c.snapshot.records['anatomy-colloquium-v1'].progress.q1.attempts, 3);

    app.click('#offlineReload');
    await app.waitFor(() => app.reloadRequested, { message: 'перезагрузка по кнопке' });
    // Синхронизируемые ключи офлайн-старт не трогал, поэтому «перезагрузка» — с исходным хранилищем
    // (app.reloaded() читал бы его через ту же подмену getItem и получил бы пустоту).
    app.close();
    const next = await bootApp({ hash: '#/train', storage, functions: c.handlers });
    try {
      assert.equal(next.window.AT.analytics.progressOf('q1').attempts, 3, 'прогресс вернулся');
      assert.equal(next.$('#offlineBanner').hidden, true);
    } finally { next.close(); }
  } finally { app.close(); }
});
