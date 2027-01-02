/* Плашки новой навигации в настоящем приложении (jsdom): знакомство для новой
   установки, отложенная просьба об отзыве через существующую форму и
   «Вернуть прежнюю навигацию» после загрузки прогресса из облака.
   Логика сроков без DOM — tests/navigation-rollout.test.js. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { bootApp } = require('./helpers/app-dom.cjs');

const KEY = 'medzo-navigation-v1';
const DAY = 86400000;
const state = (app) => JSON.parse(app.window.localStorage.getItem(KEY));
const prompt = (app) => { const el = app.$('#navigationPrompt'); return el && !el.hidden ? el.dataset.kind : ''; };
const accepted = () => ({ ok: true, id: 7, notified: true });
const NOW = 1_800_000_000_000;
// Настоящая первая установка: в хранилище нет ничего, даже отметок о подсказках.
const FIRST_INSTALL = { navigation: 'auto', seenTour: false, seenSettingsHint: false, seenGift: false, seenNewAppearance: false };
const dueState = (over = {}) => JSON.stringify({ schema: 1, mode: 'new', cohort: 'new', createdAt: NOW - 20 * DAY, changedAt: 0, offer: 'none', notice: 'seen', restore: 'none', feedback: { status: 'waiting', shown: 0, snoozeUntil: 0 }, visits: { count: 4, lastAt: NOW - 2 * DAY }, newSince: NOW - 20 * DAY, ...over });

test('новая установка: знакомство ждёт окончания экскурсии, «Понятно» — и после перезагрузки его нет', async () => {
  const app = await bootApp(FIRST_INSTALL);
  let next;
  try {
    await app.waitFor(() => app.$('dialog.tour[open]'), { message: 'экскурсия' });
    assert.equal(prompt(app), '', 'поверх экскурсии плашки нет');
    app.click('[data-tour-skip]');
    await app.waitFor(() => prompt(app) === 'notice', { message: 'знакомство после экскурсии' });
    assert.match(app.text('#navigationPrompt'), /Medzo обновился/);
    assert.match(app.text('#navigationPrompt'), /учебные данные и прогресс сохранены/);
    assert.ok(app.$('#navigationPrompt').classList.contains('nav-prompt--notice'), 'новое оформление компактное');
    app.click('[data-nav-prompt="notice"][data-nav-action="ok"]');
    assert.equal(prompt(app), '');
    assert.equal(state(app).notice, 'seen');
    next = await app.reloaded();
    assert.equal(next.document.documentElement.dataset.navigation, 'new');
    assert.equal(prompt(next), '', 'закрытое знакомство не возвращается');
    assert.deepEqual(app.errors, []);
  } finally { (next || app).close(); }
});

test('плашку знакомства можно закрыть крестиком; она не занимает место повторно', async () => {
  const app = await bootApp(FIRST_INSTALL);
  try {
    await app.waitFor(() => app.$('dialog.tour[open]'), { message: 'экскурсия' });
    app.click('[data-tour-skip]');
    await app.waitFor(() => prompt(app) === 'notice', { message: 'знакомство' });
    app.click('#navigationPrompt .nav-prompt__close');
    assert.equal(prompt(app), '');
    assert.equal(state(app).notice, 'seen');
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('знакомство: «Написать отзыв» открывает существующую форму обратной связи', async () => {
  const app = await bootApp({ ...FIRST_INSTALL, hash: '#/study' });
  try {
    assert.equal(prompt(app), 'notice');
    app.click('[data-nav-prompt="notice"][data-nav-action="feedback"]');
    await app.waitFor(() => app.$('.feedback-modal form'), { message: 'форма' });
    assert.equal(app.$('.feedback-form [data-kind="idea"]').getAttribute('aria-checked'), 'true');
    assert.equal(app.$$('.feedback-modal').length, 1, 'новой формы не появилось');
    assert.equal(prompt(app), '');
  } finally { app.close(); }
});

test('просьба об отзыве: не сразу; через неделю и три запуска — на спокойном экране, не внутри тестов', async () => {
  const early = await bootApp({ navigation: 'auto', now: NOW, storage: { [KEY]: dueState({ newSince: NOW - 2 * DAY }) } });
  try { assert.equal(prompt(early), '', 'меньше недели — молчим'); } finally { early.close(); }
  const app = await bootApp({ now: NOW, hash: '#/train', storage: { [KEY]: dueState() } });
  try {
    assert.equal(prompt(app), '', 'в настройке теста — нет');
    await app.go('#/');
    assert.equal(prompt(app), 'feedback');
    assert.equal(state(app).feedback.shown, 1);
    await app.go('#/progress');
    assert.equal(state(app).feedback.shown, 1, 'переход по экранам — не новый показ');
    app.click('[data-nav-prompt="feedback"][data-nav-action="later"]');
    assert.equal(prompt(app), '');
    assert.equal(state(app).feedback.status, 'snoozed');
    assert.equal(state(app).feedback.snoozeUntil, NOW + 7 * DAY);
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('просьба об отзыве: отзыв засчитывается только после отправки из этой формы', async () => {
  const app = await bootApp({ now: NOW, storage: { [KEY]: dueState() }, functions: { 'medzo-feedback': accepted } });
  try {
    app.click('[data-nav-prompt="feedback"][data-nav-action="write"]');
    await app.waitFor(() => app.$('.feedback-modal form'), { message: 'форма' });
    assert.equal(state(app).feedback.status, 'snoozed', 'открыть форму — ещё не отзыв');
    const area = app.$('.feedback-form textarea');
    area.value = 'Новая навигация удобная';
    app.$('.feedback-form').dispatchEvent(new app.window.Event('submit', { bubbles: true, cancelable: true }));
    await app.waitFor(() => state(app).feedback.status === 'done', { message: 'отзыв засчитан' });
    assert.equal(app.calls.filter((c) => c.fn === 'medzo-feedback').length, 1);
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
  // Другая отправка (жалоба на вопрос из тренировки) просьбу не закрывает.
  const other = await bootApp({ now: NOW, hash: '#/settings', storage: { [KEY]: dueState() }, functions: { 'medzo-feedback': accepted } });
  try {
    other.click('[data-feedback]');
    await other.waitFor(() => other.$('.feedback-modal form'), { message: 'форма из настроек' });
    other.$('.feedback-form textarea').value = 'Опечатка в вопросе';
    other.$('.feedback-form').dispatchEvent(new other.window.Event('submit', { bubbles: true, cancelable: true }));
    await other.waitFor(() => other.calls.some((c) => c.fn === 'medzo-feedback'), { message: 'отправка' });
    await other.settle();
    assert.equal(state(other).feedback.status, 'waiting');
  } finally { other.close(); }
});

test('просьба об отзыве без сети: отзыв в очереди — ещё не засчитан; засчитывается, когда очередь дойдёт до сервера', async () => {
  let online = false;
  const functions = { 'medzo-feedback': () => { if (!online) throw new TypeError('offline'); return accepted(); } };
  const app = await bootApp({ now: NOW, storage: { [KEY]: dueState() }, functions });
  try {
    app.click('[data-nav-prompt="feedback"][data-nav-action="write"]');
    await app.waitFor(() => app.$('.feedback-modal form'), { message: 'форма' });
    app.$('.feedback-form textarea').value = 'Навигация понятная';
    app.$('.feedback-form').dispatchEvent(new app.window.Event('submit', { bubbles: true, cancelable: true }));
    await app.waitFor(() => app.window.localStorage.getItem('medzo-feedback-outbox-v1'), { message: 'отзыв в очереди' });
    assert.equal(state(app).feedback.status, 'snoozed', 'сохранённый в очереди отзыв не считается отправленным');
    online = true;
    app.window.dispatchEvent(new app.window.Event('online'));
    await app.waitFor(() => !app.window.localStorage.getItem('medzo-feedback-outbox-v1'), { message: 'очередь отправлена' });
    await app.waitFor(() => state(app).feedback.status === 'done', { message: 'отзыв засчитан после доставки' });
    const sent = app.calls.filter((c) => c.fn === 'medzo-feedback');
    assert.equal(sent.at(-1).body.message, 'Навигация понятная');
    assert.equal('tag' in sent.at(-1).body, false, 'служебная метка на сервер не уходит');
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('«Не предлагать» — навсегда; прежняя навигация просьбу об отзыве не получает', async () => {
  const app = await bootApp({ now: NOW, storage: { [KEY]: dueState() } });
  let next;
  try {
    app.click('[data-nav-prompt="feedback"][data-nav-action="never"]');
    assert.equal(state(app).feedback.status, 'dismissed');
    next = await app.reloaded();
    assert.equal(prompt(next), '');
  } finally { (next || app).close(); }
  const legacy = await bootApp({ now: NOW, storage: { [KEY]: dueState({ mode: 'legacy', cohort: 'returning', offer: 'declined' }) } });
  try { assert.equal(prompt(legacy), ''); } finally { legacy.close(); }
});

test('другое устройство: после загрузки прогресса из облака — «Вернуть прежнюю навигацию»; данные на месте, сами не переключаем', async () => {
  const progress = { q1: { attempts: 1, correct: 1, wrong: 0, streak: 1, last: 'correct', lastAt: NOW - DAY } };
  const storage = { [KEY]: JSON.stringify({ schema: 1, mode: 'new', cohort: 'new', createdAt: NOW - 60000, changedAt: 0, offer: 'none', notice: 'pending', restore: 'none', feedback: { status: 'waiting', shown: 0, snoozeUntil: 0 }, visits: { count: 1, lastAt: NOW - 60000 }, newSince: NOW - 60000 }),
    'anatomy-colloquium-selected': '1', 'anatomy-colloquium-v1': JSON.stringify({ progress, favorites: { q1: true } }) };
  const app = await bootApp({ now: NOW, storage, session: { 'medzo-navigation-cloud-data': '1' } });
  let next;
  try {
    assert.equal(app.document.documentElement.dataset.navigation, 'new');
    assert.equal(prompt(app), 'restore');
    assert.match(app.text('#navigationPrompt'), /С возвращением/);
    app.click('[data-nav-prompt="restore"][data-nav-action="legacy"]');
    await app.settle();
    assert.equal(app.document.documentElement.dataset.navigation, 'legacy', 'сразу, без перезагрузки');
    assert.equal(prompt(app), '');
    assert.ok(app.window.AT.annotations.isFavorite('q1'), 'избранное на месте');
    assert.equal(app.window.AT.getState().progress.q1.correct, 1, 'прогресс на месте');
    next = await app.reloaded();
    assert.equal(next.document.documentElement.dataset.navigation, 'legacy', 'выбор сохранён');
    assert.equal(prompt(next), '');
    assert.deepEqual(app.errors, []);
  } finally { (next || app).close(); }
});

test('синхронизация отмечает загрузку из облака перед перезагрузкой', () => {
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'js', 'study-sync.js'), 'utf8');
  const reloads = src.match(/[^;{}]*location\.reload\(\)/g) || [];
  assert.equal(reloads.length, 5);
  assert.equal((src.match(/cloudData\(\);location\.reload\(\)/g) || []).length, 5, 'каждая перезагрузка после данных из облака/копии ставит флаг');
});
