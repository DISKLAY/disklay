/* Повторение на сегодня в настоящем приложении (jsdom): баннер, очередь по всем
   базам, тренировка «На сегодня» и перенос срока после ответа. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { bootApp } = require('./helpers/app-dom.cjs');

const DAY = 86400000;
const now = Date.now();
const entry = (due, extra = {}) => ({ attempts: 2, correct: 1, wrong: 1, streak: 1, last: 'correct', lastAt: now - 2 * DAY, srs: { interval: 1, due }, ...extra });
const storage = {
  'anatomy-colloquium-selected': '1',
  'anatomy-colloquium-v1': JSON.stringify({ progress: {
    q1: entry(now - 3 * DAY), q2: entry(now - DAY), q3: entry(now + 5 * DAY),
    // Старая запись без расписания: последняя попытка — ошибка, значит пора.
    q4: { attempts: 1, correct: 0, wrong: 1, streak: 0, last: 'wrong', lastAt: now - 2 * DAY },
  } }),
  'anatomy-colloquium-v1-2': JSON.stringify({ progress: { q1: entry(now - DAY), q2: entry(now - DAY), q5: entry(now + 9 * DAY) } }),
};

test('главная: баннер «Повторение на сегодня» — одна строка и кнопка', async () => {
  const app = await bootApp({ hash: '#/', storage });
  try {
    await app.waitFor(() => app.$('[data-review-banner]'), { message: 'баннер повторения' });
    const text = app.text('[data-review-banner]');
    assert.match(text, /Повторение на сегодня: 3 вопроса/);
    assert.doesNotMatch(text, /В других базах|Верные ответы возвращаются/, 'без пояснений мелким шрифтом');
    assert.equal(app.$('[data-review-start]').getAttribute('href'), '#/train?scope=due');
  } finally { app.close(); }
});

test('«Базы» показывают, сколько повторить в каждой базе', async () => {
  const app = await bootApp({ hash: '#/tests', storage });
  try {
    await app.waitFor(() => app.$('[data-test-base="1"]'));
    assert.match(app.text('[data-test-base="1"] .test-base__due'), /повторить: 3/);
    assert.match(app.text('[data-test-base="2"] .test-base__due'), /повторить: 2/);
    assert.equal(app.$('[data-test-base="7"] .test-base__due'), null);
  } finally { app.close(); }
});

test('тренировка «На сегодня»: только наступившие вопросы, ошибки первыми, потом просроченные; верный ответ переносит срок', async () => {
  const app = await bootApp({ hash: '#/', storage });
  try {
    await app.waitFor(() => app.$('[data-review-start]'));
    app.click('[data-review-start]');
    await app.waitFor(() => app.$('[data-scope="due"].is-active'), { message: 'выбран фильтр «На сегодня»' });
    assert.match(app.text('#app'), /Доступно по текущему фильтру: 3/);
    assert.equal(app.$('[data-review-banner]'), null, 'на экране с этим фильтром баннер не дублируется');
    app.click('[data-action="start-train"]');
    await app.waitFor(() => app.window.AT.currentSession());
    const AT = app.window.AT, session = AT.currentSession();
    assert.deepEqual(Array.from(session.ids), ['q4', 'q1', 'q2']);
    assert.match(session.label, /Повторение на сегодня/);

    const answerCorrectly = async (id) => {
      const q = AT.dataset.questions.find((x) => x.id === id);
      for (const index of AT.keyApi.forQuestion(q).answers) app.click(`[data-action="toggle-option"][data-index="${index}"]`);
      app.click('[data-action="check"]');
      await app.waitFor(() => app.$('[data-action="next"]'));
    };
    await answerCorrectly('q4');
    assert.equal(AT.analytics.progressOf('q4').srs.interval, 1, 'после ошибки лесенка с 1 дня');
    assert.equal(AT.analytics.reviewSummary().due, 2);
    app.click('[data-action="next"]');
    await app.waitFor(() => AT.currentSession().index === 1);
    await answerCorrectly('q1');
    const p = AT.analytics.progressOf('q1');
    assert.equal(p.srs.interval, 2, 'после 1 дня — 2 дня');
    assert.ok(p.srs.due > Date.now() + 1.9 * DAY);
    assert.equal(AT.analytics.reviewSummary().due, 1);
    assert.equal(AT.analytics.reviewSummary().reviewed, 2, 'повторено сегодня');
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('без истории ответов баннера нет и в тестах есть фильтр «На сегодня»', async () => {
  const app = await bootApp({ hash: '#/train' });
  try {
    assert.equal(app.$('[data-review-banner]'), null);
    assert.ok(app.$('[data-scope="due"]'));
    app.click('[data-scope="due"]');
    await app.settle();
    assert.equal(app.$('[data-action="start-train"]').disabled, true);
    // Пустой режим объясняет, почему пусто, и ведёт в «Умную очередь».
    assert.match(app.text('[data-due-empty]'), /на которые вы уже отвечали/);
    app.click('[data-due-empty] [data-scope="smart"]');
    await app.settle();
    assert.ok(app.$('[data-scope="smart"].is-active'));
    assert.equal(app.$('[data-action="start-train"]').disabled, false);
  } finally { app.close(); }
});

test('пустое «На сегодня»: «всё повторено» или подсказка выбрать все темы', async () => {
  const later = { 'anatomy-colloquium-selected': '1', 'anatomy-colloquium-v1': JSON.stringify({ progress: { q1: entry(now + 1.5 * DAY), q2: entry(now + 5 * DAY) } }) };
  let app = await bootApp({ hash: '#/train?scope=due', storage: later });
  try {
    await app.waitFor(() => app.$('[data-due-empty]'));
    assert.match(app.text('[data-due-empty]'), /На сегодня всё повторено/);
    assert.ok(app.$('[data-due-empty] [data-scope="smart"]'));
  } finally { app.close(); }

  app = await bootApp({ hash: '#/train?scope=due', storage });
  try {
    const AT = app.window.AT;
    const otherTopic = AT.dataset.topics.find((t) => !AT.dataset.topicQuestions(t.id).some((q) => ['q1', 'q2', 'q4'].includes(q.id)));
    app.click('[data-action="toggle-topic-train"][data-topic="' + otherTopic.id + '"]');
    await app.waitFor(() => app.$('[data-due-empty]'), { message: 'подсказка при пустых темах' });
    assert.match(app.text('[data-due-empty]'), /во всей базе — 3 вопроса/);
    app.click('[data-due-empty] [data-topic="all"]');
    await app.waitFor(() => !app.$('[data-due-empty]'));
    assert.match(app.text('#app'), /Доступно по текущему фильтру: 3/);
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('«Считаю выученным» в ошибках убирает вопрос и из повторения на сегодня', async () => {
  const fresh = { 'anatomy-colloquium-selected': '1', 'anatomy-colloquium-v1': JSON.stringify({ progress: {
    q1: entry(now + 5 * 60000, { attempts: 1, correct: 0, wrong: 1, streak: 0, last: 'wrong', lastAt: now - 5 * 60000, srs: { interval: 0, due: now + 5 * 60000 } }),
  } }) };
  const app = await bootApp({ hash: '#/mistakes', storage: fresh });
  try {
    const AT = app.window.AT;
    assert.equal(AT.analytics.reviewSummary().due, 1);
    await app.waitFor(() => app.$('[data-action="mark-mastered"][data-qid="q1"]'), { message: 'кнопка «Считаю выученным»' });
    app.click('[data-action="mark-mastered"][data-qid="q1"]');
    await app.settle();
    const p = AT.analytics.progressOf('q1');
    assert.equal(p.streak, 2);
    assert.ok(p.srs.due > Date.now() + 3.9 * DAY, 'следующий повтор — через 4 дня');
    assert.equal(AT.analytics.reviewSummary().due, 0);
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('после перерыва вся база «на сегодня»: баннер предлагает порцию на 20 минут, а не 84', async () => {
  const progress = {};
  for (let i = 1; i <= 211; i++) progress['q' + i] = entry(now - (1 + (i % 5)) * DAY);
  const big = { 'anatomy-colloquium-selected': '1', 'anatomy-colloquium-v1': JSON.stringify({ progress }) };
  const app = await bootApp({ hash: '#/', storage: big });
  try {
    await app.waitFor(() => app.$('[data-review-banner]'), { message: 'баннер повторения' });
    const text = app.text('[data-review-banner]');
    assert.match(text, /Повторение на сегодня: 50 вопросов · около 20 мин/);
    assert.doesNotMatch(text, /ждут следующих дней/);
    app.click('[data-review-start]');
    await app.waitFor(() => app.$('[data-scope="due"].is-active'));
    assert.match(app.text('#app'), /Доступно по текущему фильтру: 50/);

    // Порция пройдена (все 50 сегодня повторены) — предлагаем «Ещё порцию», но не навязываем.
    const AT = app.window.AT, today = app.window.MedzoReview.endOfDay(Date.now());
    const ids = AT.pickQuestions({ topicIds: ['all'], scope: 'due', limit: 0 });
    for (const id of ids) Object.assign(AT.analytics.progressOf(id), { srs: { interval: 1, due: Date.now() + DAY, rev: today } });
    await app.go('#/');
    assert.match(app.text('[data-review-banner]'), /Порция на сегодня пройдена: повторено 50/);
    assert.equal(app.$('[data-review-more]').getAttribute('href'), '#/train?scope=due&more=1');
    app.click('[data-review-more]');
    await app.waitFor(() => /Доступно по текущему фильтру: 50/.test(app.text('#app')), { message: 'ещё порция' });
    app.click('[data-scope="smart"]');
    app.click('[data-scope="due"]');
    await app.settle();
    assert.ok(app.$('[data-action="review-more"]'), 'без «ещё порции» фильтр пуст и объясняет почему');
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});
