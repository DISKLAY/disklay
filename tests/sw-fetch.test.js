/* Поведение service worker: sw.js выполняется в vm с имитацией Cache Storage.
   PDF не подменяется на index.html, кэш ограничен, установка атомарна,
   обновление ждёт подтверждения пользователя. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const bump = require('../scripts/bump-version.cjs');

const root = path.join(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
const ORIGIN = 'https://disklay.github.io';
const SCOPE = ORIGIN + '/disklay/';

function makeCaches() {
  const stores = new Map();
  const key = (r) => (typeof r === 'string' ? new URL(r, SCOPE).href : r.url);
  const open = async (name) => {
    if (!stores.has(name)) {
      const map = new Map();
      stores.set(name, {
        map,
        async put(r, response) { map.delete(key(r)); map.set(key(r), response); },
        async match(r) { const x = map.get(key(r)); return x ? x.clone() : undefined; },
        async keys() { return [...map.keys()].map((u) => new Request(u)); },
        async delete(r) { return map.delete(key(r)); },
        async addAll(requests) {
          const responses = [];
          for (const r of requests) {
            const response = await globalFetch(r);
            if (!response.ok) throw new TypeError('addAll failed: ' + r.url);
            responses.push([r, response]);
          }
          for (const [r, response] of responses) map.set(key(r), response);
        }
      });
    }
    return stores.get(name);
  };
  let globalFetch = null;
  return {
    stores,
    setFetch(f) { globalFetch = f; },
    api: {
      open,
      keys: async () => [...stores.keys()],
      delete: async (name) => stores.delete(name),
      async match(r) { for (const s of stores.values()) { const x = await s.match(r); if (x) return x; } return undefined; }
    }
  };
}

function load({ fetchImpl, active = null } = {}) {
  const listeners = {};
  const caches = makeCaches();
  const calls = [];
  const fetch = async (r) => { calls.push(typeof r === 'string' ? r : r.url); return fetchImpl(typeof r === 'string' ? new Request(new URL(r, SCOPE)) : r); };
  caches.setFetch(fetch);
  let skipped = 0, claimed = 0;
  const self = {
    location: new URL(SCOPE + 'sw.js'),
    registration: { active },
    addEventListener: (type, fn) => { listeners[type] = fn; },
    skipWaiting: async () => { skipped++; },
    clients: { claim: async () => { claimed++; } }
  };
  const context = vm.createContext({ self, caches: caches.api, fetch, Request: class extends Request { constructor(u, o) { super(new URL(String(u instanceof Request ? u.url : u), SCOPE), o); } }, Response, URL, console, setTimeout: (fn, ms, arg) => setTimeout(fn, ms / 100, arg), clearTimeout });
  vm.runInContext(source, context);
  const run = async (type, event) => {
    let responded = null; const waits = [];
    const e = { ...event, waitUntil: (p) => waits.push(p), respondWith: (p) => { responded = p; } };
    listeners[type](e);
    const response = responded ? await responded : undefined;
    await Promise.all(waits);
    return response;
  };
  return { run, caches, calls, listeners, get skipped() { return skipped; }, get claimed() { return claimed; } };
}

const html = (body = '<html>app</html>') => new Response(body, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } });
const okFetch = async (request) => {
  const url = new URL(request.url);
  if (url.pathname.endsWith('.pdf')) return new Response('%PDF', { status: 200, headers: { 'content-type': 'application/pdf' } });
  if (url.pathname.endsWith('/') || url.pathname.endsWith('.html')) return html();
  return new Response('/* ' + url.pathname + ' */', { status: 200, headers: { 'content-type': 'text/javascript' } });
};
const navigate = (url) => {
  const request = new Request(url);
  Object.defineProperty(request, 'mode', { value: 'navigate' });
  return { request };
};

test('навигация к PDF не перехватывается и не попадает в кэш как index.html', async () => {
  const sw = load({ fetchImpl: okFetch });
  const response = await sw.run('fetch', navigate(SCOPE + 'assets/oral/ticket-1.pdf'));
  assert.equal(response, undefined, 'браузер сам загрузит PDF');
  const shell = await sw.caches.api.match(SCOPE + 'index.html');
  assert.equal(shell, undefined);
});

test('HTML-навигация кэширует оболочку, а не-HTML ответ в неё не записывается', async () => {
  const sw = load({ fetchImpl: okFetch });
  await sw.run('fetch', navigate(SCOPE));
  assert.equal(await (await sw.caches.api.match(SCOPE + 'index.html')).text(), '<html>app</html>');
  const json = load({ fetchImpl: async () => new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } }) });
  await json.run('fetch', navigate(SCOPE + 'page'));
  assert.equal(await json.caches.api.match(SCOPE + 'index.html'), undefined);
});

test('без сети HTML-навигация получает оболочку из кэша', async () => {
  let online = true;
  const sw = load({ fetchImpl: async (r) => { if (!online) throw new TypeError('offline'); return okFetch(r); } });
  await sw.run('fetch', navigate(SCOPE));
  online = false;
  const response = await sw.run('fetch', navigate(SCOPE + '#/profile'));
  assert.equal(await response.text(), '<html>app</html>');
});

test('медленная сеть: через таймаут PWA получает сохранённую оболочку, свежая докачивается в кэш', async () => {
  let release = null;
  const sw = load({ fetchImpl: okFetch });
  await sw.run('fetch', navigate(SCOPE));
  const slow = load({ fetchImpl: (r) => new Promise((resolve) => { release = () => resolve(new Response('<html>new</html>', { status: 200, headers: { 'content-type': 'text/html' } })); }) });
  await (await slow.caches.api.open('medzo-pwa-x')).put(SCOPE + 'index.html', new Response('<html>app</html>', { status: 200, headers: { 'content-type': 'text/html' } }));
  let responded = null; const waits = [];
  slow.listeners.fetch({ request: navigate(SCOPE + '?source=pwa').request, waitUntil: (p) => waits.push(p), respondWith: (p) => { responded = p; } });
  const response = await responded;
  assert.equal(await response.text(), '<html>app</html>', 'не ждём сеть дольше таймаута');
  release();
  await Promise.all(waits);
  const fresh = [...slow.caches.stores.values()].map((c) => c.map.get(SCOPE + 'index.html')).filter(Boolean).pop();
  assert.equal(await fresh.clone().text(), '<html>new</html>', 'метка ?source=pwa не мешает обновить оболочку');
});

test('установка атомарна: один битый файл — версия не ставится', async () => {
  const broken = load({ fetchImpl: async (r) => (r.url.includes('core.js') ? new Response('', { status: 404 }) : okFetch(r)) });
  await assert.rejects(() => broken.run('install', {}));
  const ok = load({ fetchImpl: okFetch });
  await ok.run('install', {});
  assert.equal(ok.skipped, 1, 'первая установка активируется сразу');
  const cache = [...ok.caches.stores.values()][0];
  assert.ok(cache.map.size > 50);
});

test('обновление ждёт SKIP_WAITING от страницы', async () => {
  const sw = load({ fetchImpl: okFetch, active: {} });
  await sw.run('install', {});
  assert.equal(sw.skipped, 0);
  sw.listeners.message({ data: { type: 'other' } });
  assert.equal(sw.skipped, 0);
  sw.listeners.message({ data: { type: 'SKIP_WAITING' } });
  assert.equal(sw.skipped, 1);
});

test('активация удаляет кэши прежних версий', async () => {
  const sw = load({ fetchImpl: okFetch });
  await sw.caches.api.open('medzo-pwa-old');
  await sw.caches.api.open('medzo-runtime-old');
  await sw.run('install', {});
  await sw.run('activate', {});
  const names = await sw.caches.api.keys();
  assert.deepEqual(names.filter((n) => n.includes('old')), []);
  assert.equal(sw.claimed, 1);
});

test('кэш статики ограничен, Range-запросы идут мимо', async () => {
  const sw = load({ fetchImpl: okFetch });
  for (let i = 0; i < 140; i++) await sw.run('fetch', { request: new Request(SCOPE + 'assets/img-' + i + '.js') });
  const runtime = [...sw.caches.stores].find(([name]) => name.startsWith('medzo-runtime-'))[1];
  assert.equal(runtime.map.size, 120);
  assert.ok(!runtime.map.has(SCOPE + 'assets/img-0.js'), 'самые старые записи вытеснены');
  const ranged = await sw.run('fetch', { request: new Request(SCOPE + 'assets/doc.pdf', { headers: { range: 'bytes=0-10' } }) });
  assert.equal(ranged, undefined);
  const crossOrigin = await sw.run('fetch', { request: new Request('https://pgkimwwxoxizlmncdevq.supabase.co/functions/v1/x') });
  assert.equal(crossOrigin, undefined);
});

test('скрипт версии: VERSION совпадает с ?v=, следующая метка растёт в пределах дня', () => {
  assert.deepEqual(bump.check(), []);
  const day = new Date('2026-12-03T10:00:00Z');
  assert.equal(bump.next('20261202-ui6', day), '20261203-1');
  assert.equal(bump.next('20261203-1', day), '20261203-2');
  assert.equal(bump.next('20261203-ui9', day), '20261203-10');
});

/* Обычное обновление страницы без смены VERSION: свежая копия из runtime-кэша
   (фоновое обновление) важнее старой из предзагрузки. Cache Storage проверяет
   кэши в порядке создания, поэтому кэш предзагрузки здесь создаётся первым. */
const VERSION = source.match(/const VERSION = '([^']+)';/)[1];
const GAME = SCOPE + 'js/game.js?v=' + VERSION;
const js = (body) => new Response(body, { status: 200, headers: { 'content-type': 'text/javascript' } });
async function seeded(fetchImpl, { precache, runtime } = {}) {
  const sw = load({ fetchImpl });
  const pre = await sw.caches.api.open('medzo-pwa-' + VERSION);
  if (precache) await pre.put(GAME, js(precache));
  const run = await sw.caches.api.open('medzo-runtime-' + VERSION);
  if (runtime) await run.put(GAME, js(runtime));
  return sw;
}
const offline = async () => { throw new TypeError('offline'); };

test('в предзагрузке старая копия, в runtime свежая с тем же адресом — отдаётся свежая', async () => {
  const sw = await seeded(offline, { precache: 'old game', runtime: 'fresh game' });
  assert.equal(await (await sw.caches.api.match(GAME)).text(), 'old game', 'caches.match нашёл бы старую копию первой');
  const response = await sw.run('fetch', { request: new Request(GAME) });
  assert.equal(await response.text(), 'fresh game');
});

test('в runtime копии нет — отдаётся предзагруженная, свежая уходит в runtime', async () => {
  const sw = await seeded(async () => js('network game'), { precache: 'old game' });
  const response = await sw.run('fetch', { request: new Request(GAME) });
  assert.equal(await response.text(), 'old game', 'ответ из кэша сразу, без ожидания сети');
  const runtime = sw.caches.stores.get('medzo-runtime-' + VERSION);
  assert.equal(await (await runtime.match(GAME)).text(), 'network game', 'фоновое обновление записало свежую копию');
  const empty = await seeded(offline, {});
  const missing = await empty.run('fetch', { request: new Request(SCOPE + 'js/absent.js?v=' + VERSION) });
  assert.equal(missing.status, 503, 'офлайн и нет в кэше — 503');
});

test('после фонового обновления запрос возвращает новое содержимое без смены VERSION', async () => {
  let body = 'game v2';
  const sw = await seeded(async () => js(body), { precache: 'game v1' });
  assert.equal(await (await sw.run('fetch', { request: new Request(GAME) })).text(), 'game v1');
  assert.equal(await (await sw.run('fetch', { request: new Request(GAME) })).text(), 'game v2', 'второе обычное обновление уже новое');
  body = 'game v3';
  assert.equal(await (await sw.run('fetch', { request: new Request(GAME) })).text(), 'game v2');
  assert.equal(await (await sw.run('fetch', { request: new Request(GAME) })).text(), 'game v3');
  assert.equal(source.match(/const VERSION = '([^']+)';/)[1], VERSION);
});
