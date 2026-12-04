/* medzo-credentials: лимиты по клиенту, сброс после успешного входа,
   удаление аккаунта с паролем вместе с пользователем Supabase Auth. */
const test = require('node:test');
const assert = require('node:assert/strict');
global.crypto = require('node:crypto').webcrypto;
const Sync = require('../supabase/functions/medzo-study-sync/index');
const Core = require('../supabase/functions/medzo-credentials/core');
const Database = require('../supabase/functions/medzo-credentials/database');
const GoTrue = require('../supabase/functions/medzo-credentials/gotrue');
const PasswordSession = require('../supabase/functions/medzo-credentials/session');
const CredentialHandler = require('../supabase/functions/medzo-credentials/handler');
const Endpoint = require('../supabase/functions/medzo-credentials/index');

function harness({ authDeleteStatus = 200 } = {}) {
  const records = new Map(), credentials = new Map(), sessions = new Map(), events = [];
  const id = '12345678-1234-4234-8234-123456789abc';
  const env = { get: (k) => ({ TELEGRAM_BOT_TOKEN: '12345:secret', SUPABASE_SERVICE_ROLE_KEY: 'server-key', SUPABASE_URL: 'https://internal.test' })[k] };
  const ok = (x) => new Response(JSON.stringify(x), { status: 200 });
  const fetchFn = async (url, opts = {}) => {
    const u = new URL(url), p = u.pathname, q = u.searchParams, body = opts.body && JSON.parse(opts.body);
    if (p.endsWith('/medzo_password_allow')) { events.push(['allow', body]); return ok(true); }
    if (p.endsWith('/medzo_password_succeeded')) { events.push(['succeeded', body]); return ok(true); }
    if (p.endsWith('/medzo_password_reserve')) { const row = { username: body.p_username, account_id: id, internal_email: id + '@accounts.medzo.invalid', display_name: body.p_name, state: 'pending' }; records.set(row.username, row); return ok({ reservation: 'res', email: row.internal_email }); }
    if (p.endsWith('/medzo_password_complete')) { const row = [...records.values()][0]; row.provider_id = body.p_provider_id; row.state = 'active'; return ok(true); }
    if (p.endsWith('/medzo_password_accounts')) {
      const r = q.has('username') ? records.get(q.get('username').slice(3)) : [...records.values()].find((x) => x.account_id === q.get('account_id')?.slice(3));
      return ok(r && (r.state === 'active' || !q.has('state')) ? [r] : []);
    }
    if (p.endsWith('/auth/v1/admin/users')) { const pid = 'aaaaaaaa-0000-4000-8000-00000000000' + credentials.size; credentials.set(body.email, { id: pid, password: body.password }); return ok({ id: pid }); }
    if (p.includes('/auth/v1/admin/users/') && opts.method === 'DELETE') { events.push(['auth-delete', p.split('/').pop()]); return new Response('{}', { status: authDeleteStatus }); }
    if (p.endsWith('/auth/v1/token')) { const c = credentials.get(body.email); return c && c.password === body.password ? ok({ user: { id: c.id } }) : new Response('{}', { status: 400 }); }
    if (p.endsWith('/medzo_study_sessions')) {
      if (opts.method === 'POST') { sessions.set(body.session_hash, body); return ok([body]); }
      const hash = q.get('session_hash')?.slice(3), r = sessions.get(hash);
      if (opts.method === 'DELETE') { sessions.delete(hash); return ok([]); }
      return ok(r && r.user_id === q.get('user_id')?.slice(3) ? [r] : []);
    }
    if (p.endsWith('/rpc/medzo_delete_account_data')) {
      events.push(['delete-data', body.p_user_id]);
      for (const [h, r] of sessions) if (r.user_id === body.p_user_id) sessions.delete(h);
      records.clear();
      return ok(true);
    }
    throw new Error('Unexpected endpoint ' + url);
  };
  const handle = Endpoint.create({ Core, Database, GoTrue, PasswordSession, CredentialHandler, Sync }, env, fetchFn);
  const call = (data, token, ip = '203.0.113.9') => handle(new Request('https://edge.test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', origin: 'https://disklay.github.io', 'x-forwarded-for': ip, ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: JSON.stringify(data)
  }));
  return { call, events, sessions, records };
}

const creds = { username: 'student', nickname: 'Студент', password: 'Password12345' };

test('лимиты получают обезличенный ключ клиента, успешный вход сбрасывает счётчик', async () => {
  const h = harness();
  assert.equal((await h.call({ action: 'register', ...creds })).status, 200);
  assert.equal((await h.call({ action: 'login', username: 'student', password: 'wrong' }, null, '198.51.100.1')).status, 401);
  assert.equal((await h.call({ action: 'login', ...creds })).status, 200);
  const allows = h.events.filter(([k]) => k === 'allow').map(([, b]) => b);
  assert.equal(allows.length, 3);
  for (const body of allows) { assert.match(body.p_client, /^[0-9a-f]{32}$/); assert.ok(!JSON.stringify(body).includes('203.0.113')); }
  assert.notEqual(allows[1].p_client, allows[2].p_client, 'разные IP — разные ключи');
  const succeeded = h.events.filter(([k]) => k === 'succeeded');
  assert.equal(succeeded.length, 1, 'сброс только после успешного входа');
  assert.equal(succeeded[0][1].p_username, 'student');
});

test('удаление аккаунта: сначала пользователь Auth, потом данные; все сессии отозваны', async () => {
  const h = harness();
  await h.call({ action: 'register', ...creds });
  const first = (await (await h.call({ action: 'login', ...creds })).json()).session;
  const second = (await (await h.call({ action: 'login', ...creds })).json()).session;
  assert.equal((await h.call({ action: 'account-delete' })).status, 401);
  assert.equal((await h.call({ action: 'account-delete' }, first)).status, 200);
  const order = h.events.filter(([k]) => k === 'auth-delete' || k === 'delete-data').map(([k]) => k);
  assert.deepEqual(order, ['auth-delete', 'delete-data']);
  assert.equal(h.events.find(([k]) => k === 'delete-data')[1], 'p_12345678-1234-4234-8234-123456789abc');
  assert.equal((await h.call({ action: 'get' }, second)).status, 401);
  assert.equal((await h.call({ action: 'login', ...creds })).status, 401, 'войти в удалённый аккаунт нельзя');
});

test('если Supabase Auth недоступен, данные не удаляются и запрос можно повторить', async () => {
  const h = harness({ authDeleteStatus: 500 });
  await h.call({ action: 'register', ...creds });
  const token = (await (await h.call({ action: 'login', ...creds })).json()).session;
  assert.equal((await h.call({ action: 'account-delete' }, token)).status, 503);
  assert.equal(h.events.some(([k]) => k === 'delete-data'), false);
  assert.equal((await h.call({ action: 'account-get' }, token)).status, 200, 'сессия и аккаунт живы');
});
