/* Частота обращений к облаку (js/study-sync.js): настоящие снимки и движок,
   поддельные часы, таймеры и сервер. Считаем вызовы функций Supabase. */
const test = require('node:test'), assert = require('node:assert/strict'), vm = require('node:vm'), fs = require('node:fs'), path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', 'js', f), 'utf8');
const files = ['study-snapshot.js', 'study-sync-engine.js', 'study-merge.js', 'oral-snapshot.js', 'myology-snapshot.js', 'study-sync.js'].map((f) => [f, read(f)]);
const SESSION = 'medzo-study-sync-session-v1', STUDY = 'anatomy-colloquium-v1', ORAL = 'anatomy-oral-1-v1';
const MIN = 60000;

function storage(seed = {}) {
  const values = new Map(Object.entries(seed));
  return { getItem: (k) => (values.has(k) ? values.get(k) : null), setItem: (k, v) => values.set(k, String(v)), removeItem: (k) => values.delete(k), values };
}
// crypto.subtle отвечает из пула потоков — ждём настоящими таймерами.
const flush = async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 1)); };

function open({ local = storage(), cloud = { study: { revision: 0, snapshot: { schema: 1, records: {} } }, oral: { revision: 0, snapshot: null }, myo: { revision: 0, snapshot: null } }, hash = '#/', session = 'tok' } = {}) {
  let now = Date.parse('2026-12-14T10:00:00Z');
  const timers = new Map(); let seq = 0;
  const FakeDate = class extends Date { constructor(...a) { super(...(a.length ? a : [now])); } static now() { return now; } };
  const events = {}, docEvents = {}, calls = [];
  const win = { AT: { onCleanup: () => {}, flushPending: () => true }, addEventListener: (n, fn) => { (events[n] = events[n] || []).push(fn); } };
  const doc = { hidden: false, addEventListener: (n, fn) => { (docEvents[n] = docEvents[n] || []).push(fn); }, getElementById: () => null, documentElement: { classList: { add() {} } } };
  const loc = { hash, reloads: 0, reload() { loc.reloads += 1; } };
  const fetch = async (url, options) => {
    const body = JSON.parse(options.body), fn = url.split('/').pop();
    // Прямой путь: REST API /rest/v1/rpc/medzo_sync_get|put, вид данных — p_kind.
    const rpc = fn.startsWith('medzo_sync_'), action = rpc ? fn.slice(11) : body.action;
    calls.push(rpc ? 'rpc:' + body.p_kind + ':' + action + (action === 'get' && body.p_known !== null ? ':known' : '') : fn + ':' + body.action);
    // Ограничения Supabase: 402 со страницей вместо JSON.
    if (cloud.down) return { ok: false, status: 503, json: async () => ({ error: 'unavailable' }) };
    if (cloud.restricted) return { ok: false, status: 402, json: async () => { throw new SyntaxError('not json'); } };
    const reply = (status, data) => ({ ok: status === 200, status, json: async () => data });
    if (rpc) {
      assert.equal(options.headers.apikey.startsWith('sb_publishable_'), true, 'публичный ключ');
      assert.equal(options.headers.Authorization, undefined, 'токен — в теле, не в заголовке');
      if (cloud.noDirect) return reply(404, { code: 'PGRST202' });
      if (cloud.directAuth) return reply(200, { error: 'auth' });
    }
    if (!rpc && body.action !== 'logout' && cloud.functionAuth) return reply(401, { error: 'request_failed' });
    const kind = rpc ? body.p_kind : fn === 'medzo-oral-sync' ? 'oral' : fn === 'medzo-myology-sync' ? 'myology' : 'study';
    const store = kind === 'oral' ? cloud.oral : kind === 'myology' ? cloud.myo : cloud.study;
    if (action === 'get') {
      if (!rpc) assert.deepEqual(Object.keys(body), ['action'], 'старым функциям — прежний запрос');
      const empty = kind === 'oral' ? { schema: 1, tickets: {}, cards: {} } : kind === 'myology' ? { schema: 1, skills: {}, questions: {} } : { schema: 1, records: {} };
      const data = rpc && body.p_known === store.revision ? { revision: store.revision, unchanged: true } : { revision: store.revision, snapshot: JSON.parse(JSON.stringify(store.snapshot || empty)) };
      if (store.afterGet) { const fn = store.afterGet; store.afterGet = null; fn(); }
      return reply(200, data);
    }
    if (action === 'put') {
      const expected = rpc ? body.p_expected : body.revision;
      if (expected !== store.revision) { calls.push((rpc ? 'rpc:' + kind : fn) + ':409'); return rpc ? reply(200, { conflict: true, revision: store.revision }) : reply(409, { conflict: true }); }
      store.revision += 1; store.snapshot = rpc ? body.p_snapshot : body.snapshot;
      return reply(200, { conflict: false, revision: store.revision });
    }
    if (body.action === 'photo-get') return reply(200, { photo: null });
    if (body.action === 'leaderboard-get') return reply(200, { leaders: [], member: null });
    return reply(200, {});
  };
  local.setItem(SESSION, JSON.stringify({ session, userId: '123', expiresAt: Math.floor(now / 1000) + 30 * 86400 }));
  const ctx = {
    window: win, document: doc, location: loc, localStorage: local, sessionStorage: storage(), Date: FakeDate, JSON, Promise, Math, Object, Array, String, Number, Error, Set, Map, Uint8Array, TextEncoder, TextDecoder, console,
    crypto: require('node:crypto').webcrypto, fetch, atob,
    setTimeout: (fn, ms) => { const id = ++seq; timers.set(id, { fn, at: now + (ms || 0) }); return id; },
    clearTimeout: (id) => timers.delete(id),
    setInterval: (fn, ms) => { const id = ++seq; const run = () => { fn(); timers.set(id, { fn: run, at: now + ms }); }; timers.set(id, { fn: run, at: now + ms }); return id; },
  };
  ctx.window.location = loc;
  vm.createContext(ctx);
  for (const [name, code] of files) vm.runInContext(code, ctx, { filename: name });
  const api = {
    calls, local, cloud, loc,
    count: (what) => calls.filter((c) => c.includes(what)).length,
    async advance(ms) {
      const end = now + ms;
      for (;;) {
        await flush();
        const due = [...timers.entries()].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        timers.delete(due[0]); now = Math.max(now, due[1].at); due[1].fn();
      }
      now = end; await flush();
    },
    fire: (name) => (events[name] || []).forEach((fn) => fn({})),
    visibility(hidden) { doc.hidden = hidden; (docEvents.visibilitychange || []).forEach((fn) => fn()); },
    go(next) { loc.hash = next; api.fire('hashchange'); },
    answer(n) { local.setItem(STUDY, JSON.stringify({ progress: { ['q' + n]: { attempts: 1, correct: 1 } } })); win.MedzoStudySync.changed(); },
    sync: () => win.MedzoStudySync,
  };
  return api;
}

test('открытая вкладка без действий: прогресс — раз в 5 минут, оценки и фото — не каждую минуту', async () => {
  const app = open();
  await app.advance(1000);
  assert.deepEqual(app.calls.sort(), ['medzo-study-sync:get', 'medzo-study-sync:photo-get', 'medzo-study-sync:put'].sort(), 'при открытии — прогресс (новый аккаунт: первая отправка) и фото; оценки без надобности не трогаем');
  app.calls.length = 0;
  await app.advance(30 * MIN);
  assert.equal(app.count('medzo-study-sync:get'), 6, 'раз в 5 минут');
  assert.equal(app.calls.length, 6, 'ни фото, ни оценок, ни рейтинга — раньше было 4 вызова в минуту, 120 за полчаса');
  // Скрытая вкладка в сеть не ходит.
  app.visibility(true); app.calls.length = 0;
  await app.advance(30 * MIN);
  assert.equal(app.calls.length, 0);
});

test('ответы подряд: отправка через 3 с, затем не чаще раза в 20 с; одна отправка — get и put', async () => {
  const app = open();
  await app.advance(25000); app.calls.length = 0;
  app.answer(0); await app.advance(2900);
  assert.equal(app.count(':put'), 0);
  await app.advance(200);
  assert.equal(app.count(':put'), 1, 'после затишья первый ответ уходит через 3 с');
  app.calls.length = 0;
  for (let i = 1; i <= 30; i++) { app.answer(i); await app.advance(2000); } // минута непрерывных ответов
  await app.advance(25000);
  const puts = app.count(':put');
  assert.ok(puts >= 3 && puts <= 4, 'отправок за минуту: ' + puts + ' (раньше — на каждую паузу в 1,5 с)');
  assert.equal(app.count('medzo-study-sync:get'), puts, 'на отправку одно чтение, без повторных проверок');
  assert.equal(app.count('leaderboard-get'), 0, 'рейтинг не на экране — не загружаем');
  assert.equal(app.cloud.study.revision, puts + 2, 'первая отправка аккаунта + ответ после затишья + серия');
  assert.match(JSON.stringify(app.cloud.study.snapshot), /q30/, 'в облаке последний ответ');
});

test('уход со вкладки отправляет несохранённое сразу; возвращение проверяет облако, если прошла минута', async () => {
  const app = open();
  await app.advance(1000); app.calls.length = 0;
  app.answer(1); await app.advance(500);
  assert.equal(app.count(':put'), 0, 'ещё ждём паузу');
  app.visibility(true); await app.advance(10);
  assert.equal(app.count(':put'), 1, 'ушли со вкладки — отправлено сразу');
  app.calls.length = 0;
  app.visibility(false); await app.advance(10);
  assert.equal(app.calls.length, 0, 'вернулись через секунду — облако только что проверяли');
  app.visibility(true); await app.advance(2 * MIN); app.visibility(false); await app.advance(10);
  assert.deepEqual(app.calls, ['medzo-study-sync:get'], 'через 2 минуты — одна проверка, фото не перезагружаем');
  app.visibility(true); await app.advance(31 * MIN); app.calls.length = 0; app.fire('focus'); await app.advance(10);
  assert.deepEqual(app.calls.sort(), ['medzo-study-sync:get', 'medzo-study-sync:photo-get'].sort(), 'через полчаса — и фото');
});

test('оценки устных билетов: при открытии раздела, в разделе — раз в 5 минут, вне раздела — нет', async () => {
  const app = open();
  await app.advance(1000);
  assert.equal(app.count('medzo-oral-sync'), 0);
  app.go('#/anatomy-oral'); await app.advance(100);
  assert.equal(app.count('medzo-oral-sync:get'), 1, 'открыли раздел — подтянули оценки');
  app.calls.length = 0;
  await app.advance(10 * MIN);
  assert.equal(app.count('medzo-oral-sync:get'), 2, 'в разделе — раз в 5 минут');
  app.go('#/tests'); app.calls.length = 0;
  await app.advance(10 * MIN);
  assert.equal(app.count('medzo-oral-sync'), 0, 'вне раздела — не проверяем');
  assert.equal(app.count('medzo-myology-sync'), 0);
});

test('неотправленные оценки при входе уходят сразу, даже если раздел не открыт', async () => {
  const local = storage({ [ORAL]: JSON.stringify({ tickets: {}, cards: { 3: 'known' } }) });
  const app = open({ local });
  await app.advance(1000);
  assert.equal(app.count('medzo-oral-sync:put'), 1);
  assert.deepEqual(app.cloud.oral.snapshot.cards, { 3: 'known' });
  assert.equal(app.count('medzo-myology-sync'), 0, 'миология пуста — не трогаем');
  // После отправки при следующем входе изменений нет — запроса нет.
  const again = open({ local, cloud: app.cloud });
  await again.advance(1000);
  assert.equal(again.count('medzo-oral-sync'), 0);
});

test('другое устройство записало между чтением и отправкой: сервер отклоняет, данные объединяются', async () => {
  const app = open();
  await app.advance(1000); app.calls.length = 0;
  app.answer(1);
  const other = { schema: 2, records: { [STUDY]: { progress: { other: { attempts: 1, correct: 1 } } } } };
  app.cloud.study.afterGet = () => { app.cloud.study.revision += 1; app.cloud.study.snapshot = other; };
  await app.advance(25000);
  assert.equal(app.count(':409'), 1, 'отправка без повторного чтения опирается на проверку ревизии сервером');
  assert.match(JSON.stringify(app.cloud.study.snapshot), /other/, 'чужие изменения не затёрты');
  assert.match(app.local.getItem(STUDY), /other/, 'и попали на это устройство');
  assert.match(app.local.getItem(STUDY), /q1/, 'свой ответ тоже сохранён');
});

test('ограничения Supabase (402): повтор через 15 минут, а не раз в минуту; ответы и фокус не долбят облако', async () => {
  const app = open();
  await app.advance(1000);
  app.cloud.restricted = true; app.calls.length = 0;
  app.answer(1); await app.advance(21000); // прошлая отправка была при входе — ждём UPLOAD_GAP
  assert.equal(app.calls.length, 1, 'одна попытка отправки упёрлась в 402');
  app.calls.length = 0;
  app.fire('online'); app.visibility(true); app.visibility(false); await app.advance(10);
  assert.equal(app.calls.length, 0, 'ни online, ни возвращение в первую минуту не повторяют запрос');
  for (let i = 2; i <= 10; i++) { app.answer(i); await app.advance(20000); } // 3 минуты ответов
  assert.equal(app.calls.length, 0, 'ответы во время ограничений не долбят облако');
  await app.advance(10 * MIN);
  assert.equal(app.calls.length, 0, 'прошло 14 минут — всё ещё ждём');
  await app.advance(2 * MIN);
  assert.deepEqual(app.calls, ['medzo-study-sync:get'], 'через 15 минут — одна повторная попытка');
  app.cloud.restricted = false; app.calls.length = 0;
  await app.advance(15 * MIN);
  assert.ok(app.count(':put') === 1, 'ограничения сняты — накопленное отправлено');
  assert.match(JSON.stringify(app.cloud.study.snapshot), /q10/);
});

test('после 402 возвращение на вкладку спустя минуту пробует сразу; успех снимает паузу', async () => {
  const app = open();
  await app.advance(1000);
  app.cloud.restricted = true; app.answer(1); await app.advance(21000);
  assert.equal(app.calls.filter((c) => c.endsWith(':get')).length, 2, 'вход и попытка с 402');
  app.cloud.restricted = false; app.calls.length = 0;
  app.visibility(true); await app.advance(2 * MIN); app.visibility(false); await app.advance(100);
  assert.equal(app.count(':put'), 1, 'вернулись через 2 минуты — сразу отправили');
  app.calls.length = 0; app.answer(2); await app.advance(25000);
  assert.equal(app.count(':put'), 1, 'дальше обычный ритм');
});

test('402 в разделе устных билетов: оценки тоже ждут 15 минут', async () => {
  const app = open({ hash: '#/anatomy-oral' });
  await app.advance(1000);
  app.cloud.restricted = true; app.calls.length = 0;
  app.local.setItem(ORAL, JSON.stringify({ tickets: {}, cards: { 5: 'known' } })); app.sync().oralChanged();
  await app.advance(5000);
  assert.equal(app.count('medzo-oral-sync'), 1);
  app.calls.length = 0;
  await app.advance(14 * MIN);
  assert.equal(app.count('medzo-oral-sync'), 0, 'никаких повторов раз в минуту');
  app.cloud.restricted = false;
  await app.advance(2 * MIN);
  assert.deepEqual(app.cloud.oral.snapshot.cards, { 5: 'known' });
});

test('обычный сбой сервера (503) по-прежнему повторяется быстро — до раза в минуту', async () => {
  const app = open();
  await app.advance(25000);
  app.cloud.down = true; app.calls.length = 0;
  app.answer(1); await app.advance(3 * MIN);
  const tries = app.count('medzo-study-sync:get');
  assert.ok(tries >= 5 && tries <= 8, 'попыток за 3 минуты: ' + tries);
  app.cloud.down = false; await app.advance(MIN);
  assert.match(JSON.stringify(app.cloud.study.snapshot), /q1/);
});

// Токен с sid, как выдают функции входа: data.signature (подпись клиенту не важна).
const live = Buffer.from(JSON.stringify({ kind: 'session', id: '123', sid: 'S'.repeat(43), exp: 2e9 })).toString('base64url') + '.c2ln';

test('прямой путь: прогресс, устные и миология — через REST API без вызовов функций; «не изменилось» без снимка', async () => {
  const app = open({ session: live });
  await app.advance(1000);
  assert.deepEqual(app.calls.sort(), ['medzo-study-sync:photo-get', 'rpc:study:get', 'rpc:study:put'].sort(), 'синхронизация — в базу, фото — функцией');
  app.calls.length = 0;
  await app.advance(10 * MIN);
  assert.deepEqual(app.calls, ['rpc:study:get:known', 'rpc:study:get:known'], 'проверки с ревизией клиента');
  app.calls.length = 0;
  app.answer(7); await app.advance(25000);
  assert.deepEqual(app.calls, ['rpc:study:get:known', 'rpc:study:put']);
  assert.match(JSON.stringify(app.cloud.study.snapshot), /q7/, 'ответ в облаке');
  app.go('#/anatomy-oral'); await app.advance(100);
  app.go('#/myology'); await app.advance(100);
  assert.equal(app.count('rpc:oral:get'), 1);
  assert.equal(app.count('rpc:myology:get'), 1);
  assert.equal(app.calls.filter((c) => c.startsWith('medzo-')).length, 0, 'ни одного вызова Edge Function');
});

test('прямой путь: другое устройство записало — приходит полный снимок и загружается; запись между чтением и отправкой — слияние', async () => {
  const app = open({ session: live });
  await app.advance(1000);
  const other = JSON.parse(JSON.stringify(app.cloud.study.snapshot));
  other.records[STUDY] = { progress: { q42: { attempts: 1, correct: 1 } } };
  app.cloud.study.snapshot = other; app.cloud.study.revision += 1;
  app.calls.length = 0;
  await app.advance(5 * MIN);
  assert.equal(app.calls[0], 'rpc:study:get:known', 'ревизия устарела — сервер отдаёт снимок');
  assert.match(app.local.getItem(STUDY), /q42/, 'версия с другого устройства загружена');
  app.cloud.study.afterGet = () => { const s = JSON.parse(JSON.stringify(app.cloud.study.snapshot)); s.records[STUDY].progress.q43 = { attempts: 1, correct: 1 }; app.cloud.study.snapshot = s; app.cloud.study.revision += 1; };
  app.calls.length = 0;
  app.local.setItem(STUDY, JSON.stringify({ progress: { q42: { attempts: 1, correct: 1 }, q44: { attempts: 1, correct: 1 } } })); app.sync().changed();
  await app.advance(5 * MIN);
  assert.equal(app.count('rpc:study:409'), 1, 'сервер отклонил устаревшую ревизию');
  const cloud = JSON.stringify(app.cloud.study.snapshot);
  assert.match(cloud, /q43/, 'ответ другого устройства сохранён');
  assert.match(cloud, /q44/, 'свой ответ сохранён');
  assert.match(app.local.getItem(STUDY), /q43/, 'слияние пришло на устройство');
  assert.equal(app.calls.filter((c) => c.startsWith('medzo-')).length, 0);
});

test('старый токен без sid — через функции; нет функций в базе (404) — через функции до перезагрузки', async () => {
  const legacy = open();
  await legacy.advance(1000);
  assert.equal(legacy.count('rpc:'), 0, 'старый токен в базу не ходит');
  const app = open({ session: live, cloud: { study: { revision: 0, snapshot: { schema: 1, records: {} } }, oral: { revision: 0, snapshot: null }, myo: { revision: 0, snapshot: null }, noDirect: true } });
  await app.advance(1000);
  assert.deepEqual(app.calls.sort(), ['medzo-study-sync:get', 'medzo-study-sync:photo-get', 'medzo-study-sync:put', 'rpc:study:get'].sort(), 'одна попытка, дальше функции');
  app.calls.length = 0;
  await app.advance(10 * MIN);
  assert.deepEqual(app.calls, ['medzo-study-sync:get', 'medzo-study-sync:get']);
  assert.ok(app.local.getItem(SESSION), 'из аккаунта не выходим');
});

test('база не узнала сессию: перепроверка функцией; отозванная сессия ничего не пишет, как раньше', async () => {
  const cloud = () => ({ study: { revision: 0, snapshot: { schema: 1, records: {} } }, oral: { revision: 0, snapshot: null }, myo: { revision: 0, snapshot: null }, directAuth: true });
  const ok = open({ session: live, cloud: cloud() });
  await ok.advance(1000);
  assert.equal(ok.count('rpc:study:get'), 1);
  assert.equal(ok.count('medzo-study-sync:get'), 1, 'функция приняла сессию — работаем через неё');
  assert.ok(ok.local.getItem(SESSION));
  ok.calls.length = 0; await ok.advance(5 * MIN);
  assert.deepEqual(ok.calls, ['medzo-study-sync:get'], 'для этой сессии в базу больше не ходим');
  const revoked = open({ session: live, cloud: { ...cloud(), functionAuth: true } });
  await revoked.advance(1000);
  assert.equal(revoked.count('medzo-study-sync:get'), 1, 'решает функция');
  assert.equal(revoked.count(':put'), 0, 'с отозванной сессией ничего не записано');
  assert.equal(revoked.cloud.study.revision, 0);
});
