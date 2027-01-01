/* Rollout навигации (js/navigation-rollout.js) без DOM: определение установки,
   версионированное состояние и решения пользователя. Поведение в приложении —
   tests/behaviour-navigation-rollout.test.js. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'js', 'navigation-rollout.js'), 'utf8');
const KEY = 'medzo-navigation-v1';

function makeStore(initial, { broken = false } = {}) {
  const values = new Map(Object.entries(initial || {}));
  return {
    get length() { if (broken) throw new Error('blocked'); return values.size; },
    key(i) { return Array.from(values.keys())[i] ?? null; },
    getItem(k) { if (broken) throw new Error('blocked'); return values.has(k) ? values.get(k) : null; },
    setItem(k, v) { if (broken) throw new Error('blocked'); values.set(k, String(v)); },
    removeItem(k) { values.delete(k); },
    dump() { return Object.fromEntries(values); },
  };
}

/** Запуск модуля «как при загрузке страницы» на заданном хранилище. */
function boot(local = {}, { now = 1_000_000, broken = false } = {}) {
  const store = makeStore(local, { broken });
  const attrs = {};
  const events = [];
  const window = {
    localStorage: store,
    document: { documentElement: { setAttribute: (k, v) => { attrs[k] = v; }, classList: { contains: () => false } }, readyState: 'complete', querySelectorAll: () => [], getElementById: () => null, addEventListener() {} },
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init && init.detail; } },
    dispatchEvent: (e) => events.push(e),
  };
  vm.runInNewContext(source, { window, Date: { now: () => now }, JSON, Number, String, Object, Array, Math });
  return { nav: window.MedzoNav, store, attrs, events, saved: () => JSON.parse(store.getItem(KEY)) };
}

test('первая установка (пустое хранилище) — сразу новая навигация, без предложения', () => {
  const { nav, attrs, saved } = boot();
  assert.equal(nav.isNew(), true);
  assert.equal(attrs['data-navigation'], 'new');
  assert.equal(saved().schema, 1);
  assert.equal(saved().cohort, 'new');
  assert.equal(nav.prompt('dashboard'), null);
});

test('обновление: данные прежней версии без состояния навигации — прежняя навигация и предложение', () => {
  for (const key of ['anatomy-colloquium-v1', 'anatomy-colloquium-v1-2', 'anatomy-colloquium-selected', 'anatomy-colloquium-theme',
    'histology-prototype-v1', 'anatomy-practical-skills-1-v1', 'medzo-study-sync-session-v1', 'medzo-myology-skills-v1', 'medzo-tour-seen-v1']) {
    const { nav, attrs, saved } = boot({ [key]: '{}' });
    assert.equal(nav.isNew(), false, key);
    assert.equal(attrs['data-navigation'], 'legacy', key);
    assert.equal(saved().cohort, 'returning', key);
    assert.equal(nav.prompt('dashboard').kind, 'offer', key);
  }
});

test('посторонние ключи (не данные Medzo) первую установку не превращают в обновление', () => {
  const { nav } = boot({ 'some-other-site': '1', 'medzo-open-tab': '1' });
  assert.equal(nav.isNew(), true);
});

test('сохранённое решение главнее данных: новая установка не «стареет» от собственных сохранений', () => {
  const first = boot();
  // Приложение за первый запуск пишет свои данные — это не делает установку старой.
  const next = boot({ ...first.store.dump(), 'anatomy-colloquium-v1': '{"progress":{}}', 'medzo-tour-seen-v1': '1' });
  assert.equal(next.nav.isNew(), true);
  assert.equal(next.nav.prompt('dashboard'), null);
});

test('отказ от предложения сохраняется и больше не предлагается', () => {
  const first = boot({ 'anatomy-colloquium-v1': '{}' });
  first.nav.act('offer', 'decline');
  assert.equal(first.nav.prompt('dashboard'), null);
  const next = boot(first.store.dump());
  assert.equal(next.nav.isNew(), false);
  assert.equal(next.nav.state().offer, 'declined');
  assert.equal(next.nav.prompt('dashboard'), null);
});

test('«Попробовать» включает новую навигацию, сообщает приложению и переживает перезапуск', () => {
  const first = boot({ 'anatomy-colloquium-v1': '{}' }, { now: 5000 });
  first.nav.act('offer', 'try');
  assert.equal(first.nav.isNew(), true);
  assert.equal(first.attrs['data-navigation'], 'new');
  assert.equal(first.events.length, 1);
  assert.equal(first.events[0].type, 'medzo-navigation-change');
  const next = boot(first.store.dump());
  assert.equal(next.nav.isNew(), true);
  assert.equal(next.nav.state().offer, 'accepted');
  assert.equal(next.nav.state().cohort, 'returning', 'опыт прежней версии остаётся известен');
  assert.equal(next.nav.state().changedAt, 5000);
});

test('переключатель в настройках: туда и обратно, предложение закрывается', () => {
  const app = boot({ 'anatomy-colloquium-v1': '{}' });
  assert.equal(app.nav.setMode('new', 'settings'), true);
  assert.equal(app.nav.state().offer, 'accepted');
  app.nav.setMode('legacy', 'settings');
  assert.equal(app.nav.isNew(), false);
  assert.equal(app.nav.prompt('dashboard'), null, 'после осознанного выбора предложение не возвращается');
  assert.equal(app.nav.setMode('weird'), false);
  assert.equal(app.saved().mode, 'legacy');
});

test('версионированное состояние: битое значение не ломает запуск, неизвестная схема сохраняет выбор без плашек', () => {
  assert.equal(boot({ [KEY]: '{not json', 'anatomy-colloquium-v1': '{}' }).nav.isNew(), false, 'битое — заново по данным');
  const future = boot({ [KEY]: JSON.stringify({ schema: 7, mode: 'new', offer: 'pending' }), 'anatomy-colloquium-v1': '{}' });
  assert.equal(future.nav.isNew(), true);
  assert.equal(future.nav.prompt('dashboard'), null);
  assert.equal(boot({ [KEY]: JSON.stringify({ schema: 1, mode: 'sideways' }) }).nav.isNew(), true);
});

test('внутри упражнения и в админ-панели плашек нет', () => {
  const { nav } = boot({ 'anatomy-colloquium-v1': '{}' });
  assert.equal(nav.prompt('run'), null);
  assert.equal(nav.prompt('admin'), null);
  assert.equal(nav.prompt('tests').kind, 'offer');
});

test('недоступное хранилище: новая навигация, без ошибок', () => {
  const { nav } = boot({}, { broken: true });
  assert.equal(nav.isNew(), true);
  assert.equal(nav.setMode('legacy'), true, 'переключение работает до перезагрузки');
  assert.equal(nav.isNew(), false);
});

test('index.html: модуль подключён в <head> раньше любых скриптов с данными и есть в кэше офлайн', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const sw = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
  const head = html.slice(0, html.indexOf('</head>'));
  assert.match(head, /<script src="js\/boot\.js\?v=[^"]+"><\/script>\s*<script src="js\/navigation-rollout\.js\?v=[^"]+"><\/script>/);
  assert.ok(html.indexOf('js/navigation-rollout.js') < html.indexOf('js/core.js'));
  assert.match(sw, /'\.\/js\/navigation-rollout\.js\?v=/);
});
