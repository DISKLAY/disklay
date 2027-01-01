/* Edge Function medzo-feedback: проверка ввода, лимиты, уведомление в Telegram,
   права разработчика. База и Telegram подменены. */
const test = require('node:test');
const assert = require('node:assert/strict');
global.crypto = require('node:crypto').webcrypto;
const Feedback = require('../supabase/functions/medzo-feedback/index.js');
const Sync = require('../supabase/functions/medzo-study-sync/index.js');

const SITE = 'https://disklay.github.io';
const BOT = '12345678:example-test-token';
const SECRET = 's'.repeat(40);
const baseEnv = { TELEGRAM_BOT_TOKEN: BOT, SUPABASE_SERVICE_ROLE_KEY: 'service', SUPABASE_URL: 'https://db.test', MEDZO_SESSION_SECRET: SECRET, MEDZO_STATS_ADMIN_TELEGRAM_ID: '999', MEDZO_DEV_IDS: '777' };
const env = (extra = {}) => { const values = { ...baseEnv, ...extra }; return { get: (k) => values[k] }; };

/** Подменённые база и Telegram; запоминают все запросы. */
function backend({ submitResult = 41, telegramOk = true, rows = [], liveSessions = true } = {}) {
  const calls = [];
  const fetchFn = async (url, options = {}) => {
    const body = options.body ? JSON.parse(options.body) : null;
    calls.push({ url, method: options.method || 'GET', body, headers: options.headers || {} });
    const json = (value, status = 200) => new Response(JSON.stringify(value), { status });
    if (url.startsWith('https://api.telegram.org/')) return telegramOk ? json({ ok: true, result: {} }) : json({ ok: false }, 403);
    if (url.includes('/rpc/medzo_feedback_submit')) return json(submitResult);
    if (url.includes('medzo_study_sessions')) return json(liveSessions ? [{ expires_at: new Date(Date.now() + 86400000).toISOString() }] : []);
    if (url.includes('medzo_feedback?select=id&status=eq.new&read_at=is.null')) return json(rows.filter(row => row.status === 'new' && !row.read_at).slice(0, 1));
    if (url.includes('medzo_feedback?select=')) return json(rows);
    if (url.includes('medzo_feedback?id=in.') && options.method === 'PATCH') {
      const ids = (url.match(/id=in\.\(([^)]+)\)/) || [,''])[1].split(',').map(Number);
      const updated = rows.filter(row => ids.includes(row.id) && row.status === 'new' && !row.read_at);
      updated.forEach(row => { row.read_at = body.read_at; });
      return json(updated);
    }
    if (url.includes('medzo_feedback?id=eq.') && options.method === 'PATCH') {
      if (body.status !== undefined && rows.length) Object.assign(rows[0], body);
      return json(body.status === undefined ? [{}] : rows.length ? [rows[0]] : []);
    }
    return json({ message: 'unexpected' }, 500);
  };
  return { calls, fetchFn };
}
const request = (body, { origin = SITE, auth } = {}) => new Request('https://edge.test/medzo-feedback', {
  method: 'POST',
  headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.7', ...(origin ? { origin } : {}), ...(auth ? { authorization: auth } : {}) },
  body: typeof body === 'string' ? body : JSON.stringify(body),
});
async function session(id) {
  const purpose = id.startsWith('p_') ? Sync.SESSION_PURPOSE.password : Sync.SESSION_PURPOSE.telegram;
  const keys = await Sync.sessionKeys(env(), purpose);
  return 'Bearer ' + await Sync.signObject({ kind: 'session', id, sid: 'b'.repeat(43), exp: Math.floor(Date.now() / 1000) + 3600 }, keys.sign);
}
const good = { action: 'submit', kind: 'question', message: 'В ключе ответ Б, а в учебнике В', context: { route: '#/run', base: '1', questionId: 'c1-q12', questionNum: '12', questionText: 'Какая кость <b>?', version: '20261205-1', phone: true } };

test('анонимное сообщение пишется в базу с хэшем клиента и уходит админу в Telegram', async () => {
  const b = backend();
  const res = await Feedback.createHandler(env(), b.fetchFn)(request(good));
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true, id: 41, notified: true });
  const rpc = b.calls.find((c) => c.url.endsWith('/rpc/medzo_feedback_submit'));
  assert.equal(rpc.body.p_kind, 'question');
  assert.equal(rpc.body.p_user_id, null);
  assert.match(rpc.body.p_client, /^[0-9a-f]{32}$/);
  assert.ok(!JSON.stringify(rpc.body).includes('203.0.113.7'), 'IP не хранится');
  assert.equal(rpc.headers.Authorization, 'Bearer service');
  const tg = b.calls.find((c) => c.url.startsWith('https://api.telegram.org/'));
  assert.equal(tg.url, `https://api.telegram.org/bot${BOT}/sendMessage`);
  assert.equal(tg.body.chat_id, '999');
  assert.equal(tg.body.parse_mode, undefined, 'без разметки — HTML из сообщения не исполняется');
  assert.match(tg.body.text, /Ошибка в вопросе · № 12, база 1 · #41/);
  assert.match(tg.body.text, /Вопрос: Какая кость <b>\?/);
  assert.match(tg.body.text, /Отправитель: без входа · версия 20261205-1/);
  assert.match(tg.body.text, /\(телефон\)/);
  const patch = b.calls.find((c) => c.method === 'PATCH');
  assert.match(patch.url, /medzo_feedback\?id=eq\.41$/);
  assert.ok(patch.body.notified_at);
});

test('вошедший пользователь привязывается к сообщению; Telegram ID в уведомление не попадает', async () => {
  const b = backend();
  const res = await Feedback.createHandler(env(), b.fetchFn)(request(good, { auth: await session('5550001') }));
  assert.equal(res.status, 200);
  assert.equal(b.calls.find((c) => c.url.endsWith('/rpc/medzo_feedback_submit')).body.p_user_id, '5550001');
  const text = b.calls.find((c) => c.url.startsWith('https://api.telegram.org/')).body.text;
  assert.match(text, /вход через Telegram/);
  assert.ok(!text.includes('5550001'));
  const pid = 'p_12345678-1234-4234-8234-123456789abc';
  const b2 = backend();
  await Feedback.createHandler(env(), b2.fetchFn)(request(good, { auth: await session(pid) }));
  assert.equal(b2.calls.find((c) => c.url.endsWith('/rpc/medzo_feedback_submit')).body.p_user_id, pid);
});

test('поддельная или отозванная сессия не мешает отправке — сообщение анонимное', async () => {
  for (const [auth, live] of [['Bearer garbage.token', true], [null, true], ['revoked', false]]) {
    const b = backend({ liveSessions: live });
    const header = auth === 'revoked' ? await session('5550002') : auth || undefined;
    const res = await Feedback.createHandler(env(), b.fetchFn)(request(good, { auth: header }));
    assert.equal(res.status, 200);
    assert.equal(b.calls.find((c) => c.url.endsWith('/rpc/medzo_feedback_submit')).body.p_user_id, null);
  }
});

test('лимит базы → 429, Telegram не вызывается', async () => {
  const b = backend({ submitResult: null });
  const res = await Feedback.createHandler(env(), b.fetchFn)(request(good));
  assert.equal(res.status, 429);
  assert.equal(b.calls.some((c) => c.url.startsWith('https://api.telegram.org/')), false);
});

test('сбой Telegram или нет чата админа — сообщение всё равно сохранено', async () => {
  const failing = backend({ telegramOk: false });
  const res = await Feedback.createHandler(env(), failing.fetchFn)(request(good));
  assert.deepEqual(await res.json(), { ok: true, id: 41, notified: false });
  assert.equal(failing.calls.some((c) => c.method === 'PATCH'), false);
  const silent = backend();
  const res2 = await Feedback.createHandler(env({ MEDZO_STATS_ADMIN_TELEGRAM_ID: '' }), silent.fetchFn)(request(good));
  assert.deepEqual(await res2.json(), { ok: true, id: 41, notified: false });
  assert.equal(silent.calls.some((c) => c.url.startsWith('https://api.telegram.org/')), false);
  // Отдельный чат для обратной связи важнее чата статистики.
  const chat = backend();
  await Feedback.createHandler(env({ MEDZO_FEEDBACK_CHAT_ID: '-1001234' }), chat.fetchFn)(request(good));
  assert.equal(chat.calls.find((c) => c.url.startsWith('https://api.telegram.org/')).body.chat_id, '-1001234');
});

test('неверный ввод отклоняется до базы', async () => {
  const bad = [
    { ...good, kind: 'spam' },
    { ...good, message: 'ок' },
    { ...good, message: 'я'.repeat(2001) },
    { ...good, message: 'текст\u0000с нулём' },
    { ...good, context: { ...good.context, extra: 'x' } },
    { ...good, context: { route: 'javascript:alert(1)' } },
    { ...good, context: { base: '../etc' } },
    { ...good, context: [] },
    { ...good, context: { questionText: 'x'.repeat(301) } },
  ];
  for (const body of bad) {
    const b = backend();
    const res = await Feedback.createHandler(env(), b.fetchFn)(request(body));
    assert.equal(res.status, 400, JSON.stringify(body).slice(0, 80));
    assert.equal(b.calls.length, 0);
  }
  const b = backend();
  const handler = Feedback.createHandler(env(), b.fetchFn);
  assert.equal((await handler(request('{"action":'))).status, 400);
  assert.equal((await handler(request({ action: 'nope' }))).status, 400);
  assert.equal((await handler(request('x'.repeat(9000)))).status, 413);
  assert.equal((await handler(request(good, { origin: 'https://evil.example' }))).status, 403);
  assert.equal(b.calls.length, 0);
});

test('текст сообщения нормализуется: пробелы по краям, переводы строк', () => {
  assert.equal(Feedback.cleanMessage('  Строка 1\r\nСтрока 2  '), 'Строка 1\nСтрока 2');
  assert.equal(Feedback.cleanMessage(42), null);
  assert.deepEqual(Feedback.cleanContext(undefined), {});
});

test('list и resolve доступны только разработчику и не раскрывают Telegram ID', async () => {
  const rows = [{ id: 3, created_at: '2026-12-05T10:00:00Z', kind: 'bug', message: 'Не грузится', context: {}, user_id: '5550001', status: 'new', notified_at: null, resolved_at: null, read_at: null },
    { id: 2, created_at: '2026-12-05T09:00:00Z', kind: 'idea', message: 'Идея', context: {}, user_id: null, status: 'new', notified_at: null, resolved_at: null, read_at: '2026-12-05T09:30:00Z' }];
  const b = backend({ rows });
  const handler = Feedback.createHandler(env(), b.fetchFn);
  assert.equal((await handler(request({ action: 'list' }))).status, 401);
  assert.equal((await handler(request({ action: 'list' }, { auth: await session('5550001') }))).status, 403);
  const dev = await session('777');
  const list = await handler(request({ action: 'list' }, { auth: dev }));
  assert.equal(list.status, 200);
  const { items } = await list.json();
  assert.deepEqual(items.map((i) => [i.id, i.account]), [[3, 'telegram'], [2, null]]);
  assert.ok(!JSON.stringify(items).includes('5550001'));
  assert.match(b.calls.find((c) => c.url.includes('medzo_feedback?select=')).url, /&status=eq\.new&order=created_at\.desc&limit=100$/);
  await handler(request({ action: 'list', status: 'all' }, { auth: dev }));
  assert.ok(!b.calls.filter((c) => c.url.includes('medzo_feedback?select=')).pop().url.includes('status=eq'));
  assert.equal((await handler(request({ action: 'list', status: 'drop' }, { auth: dev }))).status, 400);

  const unread = await handler(request({ action: 'unread' }, { auth: dev }));
  assert.deepEqual(await unread.json(), { unread: true });
  assert.match(b.calls.find(c => c.url.includes('read_at=is.null') && c.method !== 'PATCH').url, /status=eq\.new&read_at=is\.null/);
  const marked = await handler(request({ action: 'mark-read', ids: [3] }, { auth: dev }));
  assert.deepEqual(await marked.json(), { ok: true, count: 1 });
  assert.ok(rows[0].read_at);
  assert.deepEqual(await (await handler(request({ action: 'unread' }, { auth: dev }))).json(), { unread: false });
  assert.equal((await handler(request({ action: 'mark-read', ids: ['3'] }, { auth: dev }))).status, 400);
  assert.equal((await handler(request({ action: 'unread' }))).status, 401);

  const done = await handler(request({ action: 'resolve', id: 3, status: 'done' }, { auth: dev }));
  assert.equal(done.status, 200);
  const patch = b.calls.filter((c) => c.method === 'PATCH').pop();
  assert.match(patch.url, /medzo_feedback\?id=eq\.3$/);
  assert.equal(patch.body.status, 'done');
  assert.equal(patch.body.resolved_by, '777');
  assert.ok(patch.body.read_at, 'решение сообщения также помечает его прочитанным');
  assert.equal((await handler(request({ action: 'resolve', id: '3 or 1=1', status: 'done' }, { auth: dev }))).status, 400);
  assert.equal((await handler(request({ action: 'resolve', id: 3, status: 'deleted' }, { auth: dev }))).status, 400);
  const empty = Feedback.createHandler(env(), backend({ rows: [] }).fetchFn);
  assert.equal((await empty(request({ action: 'resolve', id: 99, status: 'done' }, { auth: dev }))).status, 404);
});

test('без ключа базы функция честно отвечает 503', async () => {
  const res = await Feedback.createHandler(env({ SUPABASE_SERVICE_ROLE_KEY: '' }), backend().fetchFn)(request(good));
  assert.equal(res.status, 503);
});
