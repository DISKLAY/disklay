/* Слияние прогресса по вопросам (js/study-merge.js) и его применение движком
   синхронизации (engine.merge): два устройства отвечали независимо — после
   синхронизации на обоих есть все ответы, кошелёк не удваивается. */
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../js/study-snapshot.js');
const E = require('../js/study-sync-engine.js');
const J = require('../js/study-merge.js');
const server = require('../supabase/functions/medzo-study-sync/index.js');

const KEY = 'anatomy-colloquium-v1';
const SHARED = 'anatomy-colloquium-rewards-shared-v1';
const plain = (x) => JSON.parse(JSON.stringify(x));
function store(initial = {}) {
  const data = {};
  for (const [k, v] of Object.entries(initial)) data[k] = JSON.stringify(v);
  return { data, getItem: (k) => (Object.hasOwn(data, k) ? data[k] : null), setItem: (k, v) => { data[k] = String(v); }, removeItem: (k) => { delete data[k]; } };
}
function cloud() {
  let x = { revision: 0, snapshot: { schema: 1, records: {} } };
  const puts = [];
  return {
    puts,
    request: async (b) => {
      if (b.action === 'get') return structuredClone(x);
      if (b.revision !== x.revision) throw Error('changed');
      puts.push(structuredClone(b.snapshot));
      x = { revision: x.revision + 1, snapshot: structuredClone(b.snapshot) };
      return { revision: x.revision };
    },
    get: () => x,
  };
}
const p = (lastAt, attempts, streak = 1, extra = {}) => ({ attempts, correct: streak, wrong: attempts - streak, streak, last: streak ? 'correct' : 'wrong', lastAt, srs: { interval: streak, due: lastAt + 86400000 }, ...extra });

test('по каждому вопросу остаётся более свежий ответ; новые вопросы с обеих сторон сохраняются', () => {
  const local = { schema: 2, records: { [KEY]: { progress: { q1: p(200, 3), q2: p(100, 1, 0), q3: p(50, 2) } } } };
  const remote = { schema: 2, records: { [KEY]: { progress: { q1: p(150, 5), q2: p(300, 2, 1), q4: p(80, 1) } } } };
  const { snapshot, summary } = J.merge(local, remote);
  const progress = snapshot.records[KEY].progress;
  assert.equal(progress.q1.lastAt, 200, 'устройство ответило позже');
  assert.equal(progress.q2.lastAt, 300, 'облако ответило позже');
  assert.equal(progress.q2.srs.interval, 1, 'интервал повторения — вместе с ответом');
  assert.ok(progress.q3 && progress.q4, 'вопросы только с одной стороны не теряются');
  assert.equal(summary.fromCloud, 2, 'q2 и q4 пришли из облака');
  assert.ok(S.validate(snapshot));
  assert.ok(server.validSnapshot(snapshot), 'сервер примет слитую версию');
});

test('без времени ответа (гистология) побеждает запись с бо́льшим числом попыток', () => {
  const local = { schema: 2, records: { 'histology-prototype-v1': { stats: { s1: { attempts: 4, correct: 3, last: true }, s2: { attempts: 1, correct: 0, last: false } }, favorites: { s1: true } } } };
  const remote = { schema: 2, records: { 'histology-prototype-v1': { stats: { s1: { attempts: 2, correct: 2, last: true }, s2: { attempts: 6, correct: 5, last: true } }, favorites: { s9: true } } } };
  const out = J.merge(local, remote).snapshot.records['histology-prototype-v1'];
  assert.equal(out.stats.s1.attempts, 4);
  assert.equal(out.stats.s2.attempts, 6);
  assert.deepEqual(Object.keys(out.favorites).sort(), ['s1', 's9']);
});

test('закладки, комментарии и история объединяются; ключ ответов — по более поздней правке', () => {
  const local = { schema: 2, records: { [KEY]: {
    favorites: { q1: true }, comments: { q1: 'моё', q2: 'общее-у' }, seen: { a: 1 },
    sessions: [{ id: 's3', date: 300 }, { id: 's1', date: 100 }],
    key: { 1: [1] }, keyMeta: { updatedAt: '2026-12-01T00:00:00Z', source: 'device' },
  } } };
  const remote = { schema: 2, records: { [KEY]: {
    favorites: { q5: true }, comments: { q2: 'общее-о', q7: 'облако' }, seen: { b: 1 },
    sessions: [{ id: 's2', date: 200 }, { id: 's1', date: 100 }],
    key: { 1: [2] }, keyMeta: { updatedAt: '2026-12-05T00:00:00Z', source: 'cloud' },
  } } };
  const r = J.merge(local, remote).snapshot.records[KEY];
  assert.deepEqual(Object.keys(r.favorites).sort(), ['q1', 'q5']);
  assert.deepEqual(r.comments, { q1: 'моё', q2: 'общее-у', q7: 'облако' }, 'при расхождении — вариант устройства');
  assert.deepEqual(r.sessions.map((s) => s.id), ['s3', 's2', 's1'], 'без дублей, новые сверху');
  assert.deepEqual(r.key, { 1: [2] });
  assert.equal(r.keyMeta.source, 'cloud');
  const many = J.mergeSessions(Array.from({ length: 50 }, (_, i) => ({ id: 'a' + i, date: i })), Array.from({ length: 50 }, (_, i) => ({ id: 'b' + i, date: 100 + i })));
  assert.equal(many.length, 60, 'история ограничена 60 записями');
  assert.equal(many[0].id, 'b49');
});

test('кошелёк целиком с одной стороны (где выше рейтинг), достижения объединяются', () => {
  const local = { schema: 2, records: {
    [KEY]: { progress: { q1: p(10, 1) }, game: { coins: 900, rating: 100, verified: 3, cosmeticSpentApplied: 0 } },
    'anatomy-colloquium-v1-2': { game: { coins: 50, rating: 20 } },
    [SHARED]: { achievements: { a1: 5, a2: 9 }, appearances: { ocean: 1 }, walletSpent: 100, appearance: 'ocean' },
  } };
  const remote = { schema: 2, records: {
    [KEY]: { progress: { q2: p(20, 1) }, game: { coins: 400, rating: 300, verified: 9, cosmeticSpentApplied: 0 } },
    [SHARED]: { achievements: { a1: 3, a3: 7 }, appearances: { forest: 1 }, walletSpent: 250, appearance: 'forest' },
  } };
  const { snapshot, summary } = J.merge(local, remote);
  assert.equal(summary.wallet, 'remote', 'общий рейтинг облака 300 > 120');
  assert.equal(snapshot.records[KEY].game.coins, 400, 'монеты не складываются и не берутся по максимуму');
  assert.equal(snapshot.records['anatomy-colloquium-v1-2']?.game, undefined, 'кошелёк второй стороны не смешивается');
  assert.equal(snapshot.records[SHARED].walletSpent, 250);
  assert.deepEqual(snapshot.records[SHARED].appearances, { forest: 1 });
  assert.deepEqual(snapshot.records[SHARED].achievements, { a1: 3, a2: 9, a3: 7 }, 'объединение, раннее время открытия');
  assert.equal(snapshot.records[SHARED].appearance, 'forest', 'оформление устройства не куплено в выбранном кошельке');
  assert.ok(snapshot.records[KEY].progress.q1 && snapshot.records[KEY].progress.q2);
  assert.ok(S.validate(snapshot));
  // Старый облачный формат (schema 1) не знает наград — кошелёк остаётся с устройства.
  const old = J.merge(local, { schema: 1, records: { [KEY]: { progress: { q3: p(30, 1) } } } });
  assert.equal(old.summary.wallet, 'local');
  assert.equal(old.snapshot.records[KEY].game.coins, 900);
  assert.equal(old.snapshot.records[SHARED].walletSpent, 100);
});

test('слияние идемпотентно: повторное слияние с результатом ничего не меняет', () => {
  const local = { schema: 2, records: { [KEY]: { progress: { q1: p(200, 3) }, favorites: { q1: true } } } };
  const remote = { schema: 2, records: { [KEY]: { progress: { q2: p(300, 2) }, sessions: [{ id: 'x', date: 1 }] } } };
  const once = J.merge(local, remote).snapshot;
  assert.equal(E.canonical(J.merge(once, remote).snapshot), E.canonical(once));
  assert.equal(E.canonical(J.merge(once, once).snapshot), E.canonical(once));
});

test('два устройства отвечали независимо — после синхронизации у обоих все ответы', async () => {
  const remote = cloud();
  const a = store({ [KEY]: { progress: { q1: p(100, 1) }, settings: { theme: 'dark' } } });
  const b = store({ [KEY]: { settings: { theme: 'light' }, session: { id: 'live' } } });
  const ea = E.makeEngine({ store: a, snapshot: S, request: remote.request, userId: '42' });
  const eb = E.makeEngine({ store: b, snapshot: S, request: remote.request, userId: '42' });
  await ea.push(await ea.inspect());
  let plan = await eb.inspect();
  await eb.pull(plan);
  // Дальше оба отвечают офлайн; A успевает отправить первым.
  a.setItem(KEY, JSON.stringify({ ...JSON.parse(a.getItem(KEY)), progress: { q1: p(100, 1), q2: p(500, 2) } }));
  b.setItem(KEY, JSON.stringify({ ...JSON.parse(b.getItem(KEY)), progress: { q1: p(400, 3), q3: p(450, 1) } }));
  await ea.push(await ea.inspect());
  plan = await eb.inspect();
  assert.equal(plan.state, 'conflict');
  assert.equal(plan.hasBaseline, true);
  const result = await eb.merge(plan, J.merge);
  assert.equal(result.applied, true, 'устройству B добавлен ответ q2 — нужна перезагрузка');
  assert.ok(b.getItem(result.backup.backupKey), 'резервная копия до слияния');
  const merged = JSON.parse(b.getItem(KEY));
  assert.deepEqual(Object.keys(merged.progress).sort(), ['q1', 'q2', 'q3']);
  assert.equal(merged.progress.q1.lastAt, 400);
  assert.equal(merged.settings.theme, 'light', 'настройки устройства не синхронизируются и не трогаются');
  assert.deepEqual(merged.session, { id: 'live' }, 'текущая сессия остаётся');
  assert.equal(remote.get().revision, 3);
  assert.equal((await eb.inspect()).state, 'equal');
  // A подтягивает слитую версию обычной загрузкой.
  plan = await ea.inspect();
  assert.equal(plan.state, 'remote-changed');
  await ea.pull(plan);
  assert.deepEqual(Object.keys(JSON.parse(a.getItem(KEY)).progress).sort(), ['q1', 'q2', 'q3']);
  assert.equal((await ea.inspect()).state, 'equal');
});

test('если в облаке нет ничего нового для устройства, данные устройства не переписываются', async () => {
  const remote = cloud();
  const a = store({ [KEY]: { progress: { q1: p(100, 1) } } });
  const ea = E.makeEngine({ store: a, snapshot: S, request: remote.request, userId: '42' });
  await ea.push(await ea.inspect());
  // Облако «изменилось» (например, переупорядочено) только в пользу устройства.
  await remote.request({ action: 'put', revision: 1, snapshot: { schema: 2, records: { [KEY]: { progress: { q1: p(50, 1) } } } } });
  a.setItem(KEY, JSON.stringify({ progress: { q1: p(100, 1), q2: p(200, 1) } }));
  const before = a.getItem(KEY);
  const plan = await ea.inspect();
  assert.equal(plan.state, 'conflict');
  const result = await ea.merge(plan, J.merge);
  assert.equal(result.applied, false, 'перезагрузка не нужна');
  assert.equal(a.getItem(KEY), before);
  assert.equal(remote.get().snapshot.records[KEY].progress.q1.lastAt, 100);
  assert.equal((await ea.inspect()).state, 'equal');
});

test('устройство изменилось во время отправки — облако обновлено, устройство не тронуто, следующая проверка сольёт снова', async () => {
  const remote = cloud();
  const a = store({ [KEY]: { progress: { q1: p(100, 1) } } });
  const ea = E.makeEngine({ store: a, snapshot: S, request: remote.request, userId: '42' });
  await ea.push(await ea.inspect());
  await remote.request({ action: 'put', revision: 1, snapshot: { schema: 2, records: { [KEY]: { progress: { q1: p(100, 1), q9: p(300, 1) } } } } });
  a.setItem(KEY, JSON.stringify({ progress: { q1: p(100, 1), q2: p(200, 1) } }));
  const plan = await ea.inspect();
  const slow = { ...remote, request: async (b) => { const r = await remote.request(b); if (b.action === 'put') a.setItem(KEY, JSON.stringify({ progress: { q1: p(100, 1), q2: p(200, 1), q3: p(400, 1) } })); return r; } };
  const eSlow = E.makeEngine({ store: a, snapshot: S, request: slow.request, userId: '42' });
  await assert.rejects(() => eSlow.merge(plan, J.merge), /changed/);
  assert.ok(JSON.parse(a.getItem(KEY)).progress.q3, 'новый ответ на устройстве цел');
  const again = await ea.inspect();
  assert.equal(again.state, 'conflict');
  await ea.merge(again, J.merge);
  assert.deepEqual(Object.keys(JSON.parse(a.getItem(KEY)).progress).sort(), ['q1', 'q2', 'q3', 'q9']);
  assert.deepEqual(Object.keys(remote.get().snapshot.records[KEY].progress).sort(), ['q1', 'q2', 'q3', 'q9']);
});

test('устаревший план и чужая вкладка: слияние отменяется без изменений', async () => {
  const remote = cloud();
  const a = store({ [KEY]: { progress: { q1: p(100, 1) } } });
  const ea = E.makeEngine({ store: a, snapshot: S, request: remote.request, userId: '42' });
  await ea.push(await ea.inspect());
  await remote.request({ action: 'put', revision: 1, snapshot: { schema: 2, records: { [KEY]: { progress: { q9: p(300, 1) } } } } });
  a.setItem(KEY, JSON.stringify({ progress: { q2: p(200, 1) } }));
  const plan = await ea.inspect();
  await assert.rejects(() => ea.merge(plan, J.merge, () => false), /changed/);
  assert.equal(remote.get().revision, 2, 'в облако ничего не ушло');
  a.setItem(KEY, JSON.stringify({ progress: { q2: p(200, 1), q3: p(250, 1) } }));
  await assert.rejects(() => ea.merge(plan, J.merge), /changed/);
  await assert.rejects(() => ea.merge(plan, () => ({ snapshot: { schema: 3 } })), /changed|invalid_merge/);
  const fresh = await ea.inspect();
  await assert.rejects(() => ea.merge(fresh, () => ({ snapshot: { schema: 3 } })), /invalid_merge/);
});

test('интеграция: модуль подключён до study-sync, в кэше SW, авто-слияние и кнопка в профиле', () => {
  const fs = require('node:fs'), path = require('node:path'), root = path.join(__dirname, '..');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  const sync = fs.readFileSync(path.join(root, 'js', 'study-sync.js'), 'utf8');
  assert.ok(html.indexOf('js/study-merge.js?v=') > html.indexOf('js/study-sync-engine.js?v='));
  assert.ok(html.indexOf('js/study-merge.js?v=') < html.indexOf('js/study-sync.js?v='));
  assert.match(sw, /'\.\/js\/study-merge\.js\?v=/);
  assert.match(sync, /result\.state==='conflict' && result\.hasBaseline && J/);
  assert.match(sync, /data-sync="merge"/);
  assert.match(sync, /if\(a==='merge'\)chooseMerge\(\)/);
});
