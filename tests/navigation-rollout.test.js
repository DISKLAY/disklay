/* Когортный rollout новой навигации: старые установки — opt-in, новые — new by default. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync(require.resolve('../js/navigation-rollout.js'), 'utf8');
function makeStore(initial) {
  const values = new Map(Object.entries(initial || {}));
  return {
    get length() { return values.size; },
    key(index) { return Array.from(values.keys())[index] || null; },
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, String(value)); },
    removeItem(key) { values.delete(key); }
  };
}
function boot({ local = {}, session = {}, controller = false } = {}) {
  const localStorage = makeStore(local), sessionStorage = makeStore(session);
  const nav = { innerHTML: '', querySelector() { return null; } };
  const doc = {
    readyState: 'loading',
    documentElement: { dataset: {} },
    getElementById(id) { return id === 'mainNav' ? nav : null; },
    querySelectorAll() { return []; },
    addEventListener() {}
  };
  const window = {
    localStorage, sessionStorage, document: doc,
    navigator: { serviceWorker: { controller: controller ? {} : null } },
    addEventListener() {}
  };
  vm.runInNewContext(source, { window, Date, JSON, Number, Math });
  return { api: window.MedzoNavigationRollout, localStorage, sessionStorage, nav, doc };
}

test('существующая установка с прогрессом остаётся на старой навигации', () => {
  const app = boot({ local: { 'anatomy-colloquium-v1': '{"progress":{}}' } });
  assert.equal(app.api.isNew(), false);
  assert.equal(app.api.state().cohort, 'returning');
  assert.equal(app.localStorage.getItem('medzo-navigation-rollout-v1') !== null, true);
});

test('чистая установка получает новую навигацию по умолчанию', () => {
  const app = boot();
  assert.equal(app.api.isNew(), true);
  assert.equal(app.api.state().cohort, 'new');
  assert.equal(app.api.state().introSeen, false);
});

test('старый service worker определяет существующую установку даже без прогресса', () => {
  const app = boot({ controller: true });
  assert.equal(app.api.isNew(), false);
});

test('переход на новую навигацию сохраняется и переживает повторный запуск', () => {
  const app = boot({ local: { 'anatomy-colloquium-v1': '{}' } });
  app.api.switchToNew();
  assert.equal(app.api.isNew(), true);
  const next = boot({ local: {
    'anatomy-colloquium-v1': '{}',
    'medzo-navigation-rollout-v1': app.localStorage.getItem('medzo-navigation-rollout-v1')
  } });
  assert.equal(next.api.isNew(), true);
  assert.ok(next.api.state().switchedAt > 0);
});

test('повторная загрузка в той же вкладке не увеличивает число сеансов', () => {
  const app = boot({ session: { 'medzo-navigation-rollout-session-v1': '1' } });
  assert.equal(app.api.state().launches, 0);
});
