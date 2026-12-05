/* Общий код Edge Functions: сборка актуальна, функции запускаются как ES-модули,
   права разработчика без секрета не выдаются, ключ сессий можно сменить. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
global.crypto = require('node:crypto').webcrypto;
const build = require('../scripts/build-functions.cjs');
const Sync = require('../supabase/functions/medzo-study-sync/index.js');

const root = path.join(__dirname, '..');
const env = (values) => ({ get: (k) => values[k] });
const BOT = '12345678:example-test-token';

test('встроенный общий блок и bundle.js совпадают с результатом сборки', () => {
  for (const [file, content] of build.plan()) {
    assert.equal(fs.readFileSync(file, 'utf8'), content, `${path.relative(root, file)} устарел: npm run build:functions`);
  }
});

test('каждая функция загружается как ES-модуль в окружении Deno и отклоняет чужой origin', async () => {
  const dirs = ['medzo-study-sync', 'medzo-oral-sync', 'medzo-myology-sync', 'medzo-promo', 'medzo-credentials', 'medzo-feedback'];
  for (const name of dirs) {
    const file = name === 'medzo-credentials' ? 'bundle.js' : 'index.js';
    const source = fs.readFileSync(path.join(root, 'supabase/functions', name, file), 'utf8');
    let handler = null;
    global.Deno = { serve: (h) => { handler = h; }, env: env({ TELEGRAM_BOT_TOKEN: BOT, SUPABASE_SERVICE_ROLE_KEY: 'k', SUPABASE_URL: 'https://db.test' }) };
    try {
      await import('data:text/javascript,' + encodeURIComponent(source + '\n//' + Math.random()));
    } finally { delete global.Deno; }
    assert.equal(typeof handler, 'function', `${name}: Deno.serve не вызван`);
    const response = await handler(new Request('https://edge.test', { method: 'POST', headers: { origin: 'https://evil.example' }, body: '{}' }));
    assert.equal(response.status, 403, name);
  }
});

test('режим разработчика закрыт, если MEDZO_DEV_IDS не задан', () => {
  assert.equal(Sync.isDev('7381851473', env({})), false);
  assert.equal(Sync.isDev('7381851473', env({ MEDZO_DEV_IDS: '1, 7381851473' })), true);
  assert.equal(Sync.isDev('2', env({ MEDZO_DEV_IDS: '1' })), false);
});

test('ошибки делятся на 400 / 401 / 502 / 503 / 500', async () => {
  const reply = (status, body) => ({ status, body });
  assert.equal(Sync.errorResponse(new SyntaxError('x'), reply).status, 400);
  assert.equal(Sync.errorResponse(new Error('signature'), reply).status, 401);
  assert.equal(Sync.errorResponse(new Error('upstream'), reply).status, 502);
  assert.equal(Sync.errorResponse(new Error('database'), reply).status, 503);
  const original = console.error; console.error = () => {};
  try { assert.equal(Sync.errorResponse(new TypeError('bug'), reply).status, 500); } finally { console.error = original; }
  assert.deepEqual(Sync.errorResponse(new Sync.HttpError(413, 'too_large'), reply), { status: 413, body: { error: 'too_large' } });
});

test('отдельный секрет сессий: новые подписи им, старые принимаются до MEDZO_SESSION_LEGACY=off', async () => {
  const now = Math.floor(Date.now() / 1000), sid = 'a'.repeat(43);
  const legacyEnv = env({ TELEGRAM_BOT_TOKEN: BOT });
  const rotated = { TELEGRAM_BOT_TOKEN: BOT, MEDZO_SESSION_SECRET: 's'.repeat(40) };
  const legacy = await Sync.sessionKeys(legacyEnv, Sync.SESSION_PURPOSE.telegram);
  const current = await Sync.sessionKeys(env(rotated), Sync.SESSION_PURPOSE.telegram);
  assert.notDeepEqual(Buffer.from(legacy.sign), Buffer.from(current.sign));
  const oldToken = await Sync.signObject({ kind: 'session', id: '123', sid, exp: now + 100 }, legacy.sign);
  const newToken = await Sync.signObject({ kind: 'session', id: '123', sid, exp: now + 100 }, current.sign);
  const options = { types: ['telegram'] };
  assert.equal((await Sync.verifySession(oldToken, env(rotated), now, options)).id, '123');
  assert.equal((await Sync.verifySession(newToken, env(rotated), now, options)).id, '123');
  await assert.rejects(() => Sync.verifySession(oldToken, env({ ...rotated, MEDZO_SESSION_LEGACY: 'off' }), now, options), /request_failed/);
  await assert.rejects(() => Sync.verifySession(newToken, legacyEnv, now, options), /request_failed/);
  // Короткий секрет игнорируется: остаётся прежний ключ.
  const short = await Sync.sessionKeys(env({ TELEGRAM_BOT_TOKEN: BOT, MEDZO_SESSION_SECRET: 'short' }), Sync.SESSION_PURPOSE.telegram);
  assert.deepEqual(Buffer.from(short.sign), Buffer.from(legacy.sign));
});

test('verifySession не принимает чужой тип аккаунта, мусор и сессии без sid там, где они запрещены', async () => {
  const now = Math.floor(Date.now() / 1000), e = env({ TELEGRAM_BOT_TOKEN: BOT });
  const pw = await Sync.sessionKeys(e, Sync.SESSION_PURPOSE.password), tg = await Sync.sessionKeys(e, Sync.SESSION_PURPOSE.telegram);
  const id = 'p_12345678-1234-4234-8234-123456789abc';
  const token = await Sync.signObject({ kind: 'session', id, sid: 'b'.repeat(43), exp: now + 100 }, pw.sign);
  assert.equal((await Sync.verifySession(token, e, now, { types: ['password'] })).id, id);
  await assert.rejects(() => Sync.verifySession(token, e, now, { types: ['telegram'] }));
  for (const junk of ['', 'a.b', '!!!.???', 'x'.repeat(5000), null]) await assert.rejects(() => Sync.verifySession(junk, e, now, { types: ['telegram'] }));
  const noSid = await Sync.signObject({ kind: 'session', id: '5', exp: now + 100 }, tg.sign);
  await assert.rejects(() => Sync.verifySession(noSid, e, now, { types: ['telegram'] }));
  assert.equal((await Sync.verifySession(noSid, e, now, { types: ['telegram'], legacyWithoutSid: true })).sid, null);
});

test('ключ клиента для лимитов — хэш первого адреса из x-forwarded-for', async () => {
  const a = await Sync.clientKey(new Request('https://e.test', { headers: { 'x-forwarded-for': '203.0.113.5, 10.0.0.1' } }));
  const b = await Sync.clientKey(new Request('https://e.test', { headers: { 'x-forwarded-for': '203.0.113.5' } }));
  const c = await Sync.clientKey(new Request('https://e.test', { headers: { 'x-forwarded-for': '198.51.100.7' } }));
  assert.match(a, /^[0-9a-f]{32}$/); assert.equal(a, b); assert.notEqual(a, c);
  assert.ok(!a.includes('203'));
});
