/* medzo-study-sync: правки гистологии, статистика разработчика, вход через
   Login Widget, удаление облачных данных и коды ошибок. */
const test = require('node:test');
const assert = require('node:assert/strict');
global.crypto = require('node:crypto').webcrypto;
const Sync = require('../supabase/functions/medzo-study-sync/index.js');

const bot = '12345678:example-test-token', DEV = '777', USER = '123';
const now = () => Math.floor(Date.now() / 1000);

async function initData(user) {
  const fields = { auth_date: String(now()), query_id: 'q', user: JSON.stringify({ id: Number(user), first_name: 'T' }) };
  const lines = Object.entries(fields).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => k + '=' + v).join('\n');
  const sig = await Sync.hmac(await Sync.hmac('WebAppData', bot), lines);
  return new URLSearchParams({ ...fields, hash: Buffer.from(sig).toString('hex') }).toString();
}
async function widget(fields) {
  const check = Object.entries(fields).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => k + '=' + v).join('\n');
  const secret = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(bot)));
  return { ...fields, hash: Buffer.from(await Sync.hmac(secret, check)).toString('hex') };
}

function harness(extraEnv = {}) {
  const sessions = new Map(), overrides = new Map(), activity = new Set(), calls = [];
  let activityDown = false, activityUsersDown = false;
  let deleted = [];
  const fetchFn = async (url, opts = {}) => {
    calls.push({ url, opts });
    const u = new URL(url), q = u.searchParams;
    if (u.pathname.endsWith('/medzo_study_sessions')) {
      if (opts.method === 'POST') { const row = JSON.parse(opts.body); sessions.set(row.session_hash, row); return Response.json([row]); }
      const hash = q.get('session_hash')?.slice(3), row = sessions.get(hash);
      if (opts.method === 'DELETE') { if (hash) sessions.delete(hash); return Response.json([]); }
      return Response.json(row && row.user_id === q.get('user_id')?.slice(3) ? [row] : []);
    }
    if (u.pathname.endsWith('/medzo_histology_overrides')) {
      if (opts.method === 'POST') { const row = JSON.parse(opts.body); overrides.set(row.slide_id, row); return Response.json([row]); }
      if (opts.method === 'DELETE') { overrides.delete(q.get('slide_id').slice(3)); return Response.json([]); }
    }
    if (u.pathname.endsWith('/rpc/medzo_dev_overview')) return Response.json({ total_users: 2 });
    if (u.pathname.endsWith('/rpc/medzo_study_sync_put')) { const b = JSON.parse(opts.body); return Response.json(b.p_expected === 99 ? { conflict: true, revision: 1 } : { conflict: false, revision: b.p_expected + 1 }); }
    if (u.pathname.endsWith('/medzo_activity_days')) {
      if (activityDown) return new Response('{"message":"relation does not exist"}', { status: 404 });
      const row = JSON.parse(opts.body), k = row.user_id + '|' + row.day;
      assert.equal(q.get('on_conflict'), 'user_id,day');
      assert.match(opts.headers.Prefer, /resolution=ignore-duplicates/);
      if (activity.has(k)) return Response.json([]);
      activity.add(k); return Response.json([row]);
    }
    if (u.pathname.endsWith('/rpc/medzo_dev_activity_users')) {
      if (activityUsersDown) return new Response('{"message":"function does not exist"}', { status: 404 });
      assert.deepEqual(JSON.parse(opts.body), { p_days: 30 });
      return Response.json([{ account_ref: 'u_0123456789', days: ['2026-12-12', '2026-12-13', 'bad'] }, { account_ref: '4101', days: ['2026-12-13'] }]);
    }
    if (u.pathname.endsWith('/rpc/medzo_dev_activity_days')) {
      assert.deepEqual(JSON.parse(opts.body), { p_days: 30 });
      return Response.json([{ day: '2026-12-12', active: '3' }, { day: '2026-12-13', active: 0 }, { day: 'bad', active: 1 }]);
    }
    if (u.pathname.endsWith('/rpc/medzo_leaderboard_top')) return Response.json([{ display_name: 'A', score: 10, photo: null }]);
    if (u.pathname.endsWith('/rpc/medzo_dev_all_ratings')) return Response.json([{ account_ref: 'u_abc', score: 10 }]);
    if (u.pathname.endsWith('/rpc/medzo_delete_account_data')) {
      const id = JSON.parse(opts.body).p_user_id; deleted.push(id);
      for (const [hash, row] of sessions) if (row.user_id === id) sessions.delete(hash);
      return Response.json(true);
    }
    if (u.pathname.endsWith('/rpc/medzo_histology_get_overrides')) return Response.json(Object.fromEntries([...overrides].map(([k, v]) => [k, v.points])));
    throw new Error('unexpected ' + url);
  };
  const values = { TELEGRAM_BOT_TOKEN: bot, SUPABASE_SERVICE_ROLE_KEY: 's', SUPABASE_URL: 'https://db.test', MEDZO_DEV_IDS: DEV, ...extraEnv };
  const handler = Sync.createHandler({ get: (k) => values[k] }, fetchFn);
  const call = (body, token, raw) => handler(new Request('https://edge.test', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) },
    body: raw !== undefined ? raw : JSON.stringify(body)
  }));
  const login = async (user) => (await (await call({ action: 'login', initData: await initData(user) })).json()).session;
  return { call, login, overrides, sessions, calls, activity, set activityDown(v) { activityDown = v; }, set activityUsersDown(v) { activityUsersDown = v; }, get deleted() { return deleted; } };
}

const point = (over = {}) => ({ id: 'p1', name: 'Ядро', aliases: ['nucleus'], x: 10, y: 20, ...over });

test('правки меток гистологии доступны только разработчику и строго валидируются', async () => {
  const h = harness(), dev = await h.login(DEV), user = await h.login(USER);
  assert.equal((await h.call({ action: 'histology-put', slideId: 's1', points: [point()] })).status, 401);
  assert.equal((await h.call({ action: 'histology-put', slideId: 's1', points: [point()] }, user)).status, 403);
  assert.equal((await h.call({ action: 'histology-delete', slideId: 's1' }, user)).status, 403);
  assert.equal(h.overrides.size, 0);
  const bad = [
    [point({ x: 101 })], [point({ y: Number.NaN })], [point({ aliases: Array(21).fill('a') })],
    [point({ aliases: ['x'.repeat(121)] })], [point({ extent: [[0, 0], [0, 200]] })], [point(), point()],
    [point({ extra: 1 })], Array(51).fill(0).map((_, i) => point({ id: 'p' + i })), 'nope'
  ];
  for (const points of bad) assert.equal((await h.call({ action: 'histology-put', slideId: 's1', points }, dev)).status, 400, JSON.stringify(points).slice(0, 80));
  assert.equal((await h.call({ action: 'histology-put', slideId: '../x', points: [point()] }, dev)).status, 400);
  assert.equal((await h.call({ action: 'histology-put', slideId: 's1', points: [point({ extent: [[1, 2], [3, 4]] })] }, dev)).status, 200);
  assert.equal(h.overrides.get('s1').updated_by, DEV);
  const publicView = await (await h.call({ action: 'histology-get' })).json();
  assert.equal(publicView.overrides.s1[0].name, 'Ядро');
  assert.equal((await h.call({ action: 'histology-delete', slideId: 'bad slide' }, dev)).status, 400);
  assert.equal((await h.call({ action: 'histology-delete', slideId: 's1' }, dev)).status, 200);
  assert.equal(h.overrides.size, 0);
});

test('статистика разработчика: 403 для остальных, без секрета MEDZO_DEV_IDS — ни для кого', async () => {
  const h = harness(), dev = await h.login(DEV), user = await h.login(USER);
  assert.equal((await h.call({ action: 'dev-stats' }, user)).status, 403);
  const response = await h.call({ action: 'dev-stats' }, dev);
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.overview.total_users, 2);
  assert.equal(data.allRatings[0].account_ref, 'u_abc');
  const closed = harness({ MEDZO_DEV_IDS: undefined });
  assert.equal((await closed.call({ action: 'dev-stats' }, await closed.login(DEV))).status, 403);
});

test('ряд активности за 30 дней — только разработчику', async () => {
  const h = harness(), dev = await h.login(DEV), user = await h.login(USER);
  assert.equal((await h.call({ action: 'dev-activity' })).status, 401);
  assert.equal((await h.call({ action: 'dev-activity' }, user)).status, 403);
  const response = await h.call({ action: 'dev-activity' }, dev);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    days: [{ day: '2026-12-12', active: 3 }, { day: '2026-12-13', active: 0 }],
    users: [{ account_ref: 'u_0123456789', days: ['2026-12-12', '2026-12-13'] }],
    timezone: 'Europe/Moscow',
  }, 'дни людей — только под обезличенным account_ref');
  h.activityUsersDown = true;
  const old = await (await h.call({ action: 'dev-activity' }, dev)).json();
  assert.equal(old.users, null, 'до миграции medzo_activity_users — users: null');
  assert.equal(old.days.length, 2, 'ряд при этом работает');
  const closed = harness({ MEDZO_DEV_IDS: undefined });
  assert.equal((await closed.call({ action: 'dev-activity' }, await closed.login(DEV))).status, 403);
});

test('синхронизация отмечает день активности не чаще раза в день; без таблицы синхронизация работает', async () => {
  const h = harness(), first = await h.login('4101'), conflict = await h.login('4102');
  const put = (token, revision) => h.call({ action: 'put', revision, snapshot: { schema: 1, records: {} } }, token);
  const writes = () => h.calls.filter((c) => c.url.includes('/medzo_activity_days')).length;
  const day = new Date(Date.now() + 3 * 3600000).toISOString().slice(0, 10);
  assert.equal((await put(first, 0)).status, 200);
  assert.deepEqual([...h.activity], ['4101|' + day], 'день по Москве');
  assert.equal((await put(first, 1)).status, 200);
  assert.equal((await put(first, 2)).status, 200);
  assert.equal(writes(), 1, 'повторные синхронизации за день не обращаются к таблице');
  assert.equal((await put(conflict, 99)).status, 409);
  assert.equal(writes(), 1, 'конфликт ревизий не отмечает день');

  const down = harness(), token = await down.login('4103');
  down.activityDown = true;
  assert.equal((await down.call({ action: 'put', revision: 0, snapshot: { schema: 1, records: {} } }, token)).status, 200, 'до миграции синхронизация не ломается');
  down.activityDown = false;
  assert.equal((await down.call({ action: 'put', revision: 1, snapshot: { schema: 1, records: {} } }, token)).status, 200);
  assert.deepEqual([...down.activity], ['4103|' + day], 'после миграции день отмечается');
});

test('вход через Login Widget проверяет подпись, свежесть и набор полей', async () => {
  const h = harness();
  const good = await widget({ id: 42, first_name: 'Аня', auth_date: now() });
  const ok = await h.call({ action: 'login', widgetData: good });
  assert.equal(ok.status, 200);
  assert.equal((await ok.json()).userId, '42');
  assert.equal((await h.call({ action: 'login', widgetData: { ...good, id: 43 } })).status, 401);
  assert.equal((await h.call({ action: 'login', widgetData: await widget({ id: 42, auth_date: now() - 90000 }) })).status, 401);
  assert.equal((await h.call({ action: 'login', widgetData: await widget({ id: 42, auth_date: now(), admin: 'true' }) })).status, 401);
  assert.equal((await h.call({ action: 'login', widgetData: { ...good, first_name: { nested: true } } })).status, 401);
});

test('удаление облачных данных требует живой сессии и отзывает все сессии аккаунта', async () => {
  const h = harness(), first = await h.login(USER), second = await h.login(USER), other = await h.login('999');
  assert.equal((await h.call({ action: 'account-delete' })).status, 401);
  assert.equal((await h.call({ action: 'account-delete' }, first)).status, 200);
  assert.deepEqual(h.deleted, [USER]);
  assert.equal((await h.call({ action: 'get' }, second)).status, 401);
  assert.equal((await h.call({ action: 'account-delete' }, first)).status, 401);
  assert.equal(h.sessions.size, 1, 'сессия другого пользователя не тронута');
  assert.ok(other);
});

test('коды ответов: битый JSON — 400, нет действия — 400, сбой Telegram JWKS — 502', async () => {
  const h = harness();
  assert.equal((await h.call(null, null, '{broken')).status, 400);
  assert.equal((await h.call(null, null, '[1,2]')).status, 400);
  assert.equal((await h.call({ action: 'unknown' }, await h.login(USER))).status, 400);
  // Подписанный nonce есть, но Telegram недоступен: это не ошибка входа пользователя.
  const values = { TELEGRAM_BOT_TOKEN: bot, SUPABASE_SERVICE_ROLE_KEY: 's', SUPABASE_URL: 'https://db.test' };
  const offline = Sync.createHandler({ get: (k) => values[k] }, async (url) => {
    if (String(url).includes('jwks')) throw new Error('network down');
    return Response.json([]);
  });
  const send = (body) => offline(new Request('https://edge.test', { method: 'POST', body: JSON.stringify(body) }));
  const { nonce } = await (await send({ action: 'challenge' })).json();
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const idToken = b64({ alg: 'RS256', kid: 'k' + Math.random() }) + '.' + b64({ iss: 'https://oauth.telegram.org', aud: '12345678', iat: now(), exp: now() + 60, nonce, sub: 's', id: 1 }) + '.c2ln';
  const response = await send({ action: 'login', nonce, idToken });
  assert.equal(response.status, 502);
  assert.equal((await response.json()).error, 'upstream_failed');
});
