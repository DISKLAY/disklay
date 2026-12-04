/* Клиент js/study-sync.js: режим разработчика по флагу сервера, удаление
   облачных данных и различение кодов ответа. */
const test = require('node:test'), assert = require('node:assert/strict'), vm = require('node:vm'), fs = require('node:fs');
const code = fs.readFileSync(require.resolve('../js/study-sync.js'), 'utf8'), key = 'medzo-study-sync-session-v1';
function storage() { const values = new Map(); return { values, getItem: (k) => (values.has(k) ? values.get(k) : null), setItem: (k, v) => values.set(k, String(v)), removeItem: (k) => values.delete(k) }; }
const token = (id = '123', extra = {}) => ({ session: 'token-' + id, userId: id, expiresAt: Math.floor(Date.now() / 1000) + 3600, ...extra });
const tick = () => new Promise((resolve) => setImmediate(resolve));

function open(local, { respond = () => ({ status: 200, body: { ok: true } }), confirm = true } = {}) {
  const calls = [], handlers = {};
  const actions = { innerHTML: '', querySelectorAll: () => [] }, status = { textContent: '' }, account = { hidden: true, textContent: '' };
  const view = { isConnected: true, querySelectorAll: () => [] };
  const node = { isConnected: true, querySelector: (s) => (s.includes('status') ? status : s.includes('account') ? account : actions), closest: () => view, addEventListener: (name, fn) => { handlers[name] = fn; } };
  const win = {
    MedzoStudySnapshot: {}, MedzoSyncEngine: { META: 'medzo-study-sync-meta-v1', makeEngine: () => ({ inspect: async () => ({ state: 'equal' }) }) },
    AT: { onCleanup: () => {}, ui: { confirmDialog: async () => confirm } }, addEventListener: () => {}
  };
  const doc = { hidden: false, documentElement: { classList: { add() {} } }, head: { appendChild() {} }, createElement: () => ({}) };
  const ctx = {
    window: win, document: doc, localStorage: local, sessionStorage: storage(), Date, JSON, Promise,
    setInterval: () => {}, setTimeout: () => 1, clearTimeout: () => {},
    fetch: async (url, options) => {
      const body = JSON.parse(options.body); calls.push(body.action);
      const { status: code, body: reply } = respond(body);
      return { ok: code >= 200 && code < 300, status: code, json: async () => reply };
    }
  };
  vm.runInNewContext(code, ctx);
  win.MedzoStudySync.mount(node);
  return { calls, status, account, actions, api: win.MedzoStudySync, click: (action) => handlers.click({ target: { closest: () => ({ dataset: { sync: action } }) } }) };
}

test('режим разработчика включается только флагом dev от сервера, без списка ID в клиенте', () => {
  assert.doesNotMatch(code, /window\.MEDZO_DEV_IDS|7381851473/);
  const plain = storage(); plain.setItem(key, JSON.stringify(token('7381851473')));
  assert.equal(open(plain).api.isDev(), false);
  const dev = storage(); dev.setItem(key, JSON.stringify(token('42', { dev: true })));
  assert.equal(open(dev).api.isDev(), true);
  const forged = storage(); forged.setItem(key, JSON.stringify(token('42', { dev: 'true' })));
  assert.equal(open(forged).api.isDev(), false);
});

test('кнопка удаления видна после входа; удаление вызывает account-delete, выходит и чистит метаданные', async () => {
  const local = storage();
  local.setItem(key, JSON.stringify(token('123')));
  local.setItem('medzo-study-sync-meta-v1', JSON.stringify({ userId: '123', revision: 5 }));
  local.setItem('medzo-oral-sync-meta-v1', JSON.stringify({ userId: '999', revision: 1 }));
  local.setItem('medzo-sync-bootstrap-v1-123', '{"hash":"x"}');
  local.setItem('anatomy-colloquium-v1', '{"progress":{}}');
  const page = open(local);
  assert.match(page.actions.innerHTML, /data-sync="account-delete"/);
  page.click('account-delete'); await tick(); await tick(); await tick();
  assert.ok(page.calls.includes('account-delete'));
  assert.equal(local.getItem(key), null, 'сессия удалена');
  assert.equal(local.getItem('medzo-study-sync-meta-v1'), null);
  assert.equal(local.getItem('medzo-sync-bootstrap-v1-123'), null);
  assert.ok(local.getItem('medzo-oral-sync-meta-v1'), 'метаданные другого аккаунта не тронуты');
  assert.ok(local.getItem('anatomy-colloquium-v1'), 'учебные данные на устройстве остаются');
  assert.match(page.status.textContent, /удалены/);
  assert.equal(page.account.hidden, true);
});

test('без подтверждения и при ошибке сервера данные и вход сохраняются', async () => {
  const cancelled = storage(); cancelled.setItem(key, JSON.stringify(token()));
  const a = open(cancelled, { confirm: false });
  a.click('account-delete'); await tick(); await tick();
  assert.ok(!a.calls.includes('account-delete'));
  assert.ok(cancelled.getItem(key));

  const failing = storage(); failing.setItem(key, JSON.stringify(token()));
  const b = open(failing, { respond: (body) => (body.action === 'account-delete' ? { status: 503, body: { error: 'unavailable' } } : { status: 200, body: {} }) });
  b.click('account-delete'); await tick(); await tick(); await tick();
  assert.ok(failing.getItem(key), 'сессия жива');
  assert.match(b.status.textContent, /Не удалось удалить/);
});

test('коды ответа различаются: 400 — данные отклонены, 502/503 — сервис недоступен, 401 — повторный вход', () => {
  const mapping = code.slice(code.indexOf('function failure('), code.indexOf('const retryable'));
  const failure = new Function(mapping + '; return failure;')();
  const cases = { 400: 'invalid', 403: 'forbidden', 409: 'changed', 413: 'too_large', 429: 'rate_limited', 502: 'unavailable', 503: 'unavailable', 500: 'server' };
  for (const [status, expected] of Object.entries(cases)) assert.equal(failure({ status: Number(status) }, true).message, expected, status);
  assert.equal(failure({ status: 401 }, true).message, 'auth');
  assert.equal(failure({ status: 401 }, false).message, 'rejected', 'неудачный вход — не «нет сети»');
});
