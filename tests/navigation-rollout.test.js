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
function boot(local = {}, { now = 1_000_000, broken = false, session = {}, feedback = null } = {}) {
  const store = makeStore(local, { broken });
  const sessionStore = makeStore(session);
  const attrs = {};
  const events = [];
  const window = {
    localStorage: store,
    sessionStorage: sessionStore,
    MedzoFeedback: feedback,
    document: { documentElement: { setAttribute: (k, v) => { attrs[k] = v; }, classList: { contains: () => false } }, readyState: 'complete', querySelectorAll: () => [], getElementById: () => null, addEventListener() {} },
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init && init.detail; } },
    dispatchEvent: (e) => events.push(e),
  };
  vm.runInNewContext(source, { window, Date: { now: () => now }, JSON, Number, String, Object, Array, Math });
  return { nav: window.MedzoNav, store, sessionStore, attrs, events, saved: () => JSON.parse(store.getItem(KEY)) };
}

test('первая установка (пустое хранилище) — сразу новая навигация, без предложения, со знакомством', () => {
  const { nav, attrs, saved } = boot();
  assert.equal(nav.isNew(), true);
  assert.equal(attrs['data-navigation'], 'new');
  assert.equal(saved().schema, 1);
  assert.equal(saved().cohort, 'new');
  assert.equal(nav.prompt('dashboard').kind, 'notice');
  assert.match(nav.prompt('dashboard').text, /особенно ценны отзывы тех, кто пользовался прежней версией/);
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
  assert.equal(next.nav.state().cohort, 'new');
  assert.notEqual(next.nav.prompt('dashboard')?.kind, 'offer');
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

const DAY = 86400000;
const HOUR = 3600000;
/** Несколько запусков подряд с интервалом `gap`, начиная с `start`. */
function launches(dump, times) {
  let app = null;
  for (const now of times) { app = boot(dump, { now }); dump = app.store.dump(); }
  return app;
}

test('знакомство новой установки: «Понятно» — и больше не показывается; само гаснет после нескольких запусков', () => {
  const first = boot({}, { now: 1000 });
  first.nav.act('notice', 'ok');
  assert.equal(first.nav.prompt('dashboard'), null);
  assert.equal(boot(first.store.dump(), { now: 2 * DAY }).nav.prompt('dashboard'), null, 'после перезапуска не возвращается');
  const ignored = launches({}, [1000, 1000 + HOUR, 1000 + 2 * HOUR, 1000 + 3 * HOUR]);
  assert.equal(ignored.nav.state().notice, 'seen', 'не висит вечно, если его не закрыли');
});

test('знакомство: «Написать отзыв» открывает существующую форму и закрывает знакомство', () => {
  const opened = [];
  const app = boot({}, { feedback: { open: (o) => opened.push(o) } });
  app.nav.act('notice', 'feedback');
  assert.equal(opened.length, 1);
  assert.equal(opened[0].kind, 'idea');
  assert.equal(app.nav.state().notice, 'seen');
});

test('просьба об отзыве отложена: не раньше недели И трёх запусков с новой навигацией', () => {
  const t0 = 1_000_000;
  const seen = (dump) => { const s = JSON.parse(dump[KEY]); s.notice = 'seen'; return { ...dump, [KEY]: JSON.stringify(s) }; };
  const base = seen(boot({}, { now: t0 }).store.dump());
  // Неделя прошла, но запуск один.
  assert.equal(boot(base, { now: t0 + 8 * DAY }).nav.prompt('dashboard')?.kind, undefined);
  // Три запуска, но за один день.
  const quick = launches(base, [t0 + HOUR, t0 + 2 * HOUR]);
  assert.equal(quick.nav.state().visits.count, 3);
  assert.equal(quick.nav.prompt('dashboard'), null);
  // Перезагрузки подряд (синхронизация, смена базы) запусками не считаются.
  assert.equal(launches(base, [t0 + 60000, t0 + 120000, t0 + 8 * DAY]).nav.state().visits.count, 2);
  // И неделя, и три запуска — просьба на спокойном экране, но не посреди работы.
  const due = launches(base, [t0 + 2 * DAY, t0 + 8 * DAY]);
  assert.equal(due.nav.prompt('dashboard').kind, 'feedback');
  assert.equal(due.nav.prompt('tests'), null);
  assert.equal(due.nav.prompt('run'), null);
});

test('просьба об отзыве: «Позже» — неделя тишины, не больше трёх показов, «Не предлагать» — навсегда, отзыв засчитывается только по отправке', () => {
  const t0 = 1_000_000;
  const state = (over) => ({ [KEY]: JSON.stringify({ schema: 1, mode: 'new', cohort: 'new', createdAt: t0, changedAt: 0, offer: 'none', notice: 'seen', restore: 'none', feedback: { status: 'waiting', shown: 0, snoozeUntil: 0 }, visits: { count: 5, lastAt: t0 }, newSince: t0, ...over }) });
  const later = boot(state(), { now: t0 + 10 * DAY });
  later.nav.act('feedback', 'later');
  assert.equal(later.nav.prompt('dashboard'), null);
  assert.equal(boot(later.store.dump(), { now: t0 + 12 * DAY }).nav.prompt('dashboard'), null, 'неделя тишины');
  assert.equal(boot(later.store.dump(), { now: t0 + 18 * DAY }).nav.prompt('dashboard').kind, 'feedback', 'через неделю — снова');
  const never = boot(state(), { now: t0 + 10 * DAY });
  never.nav.act('feedback', 'never');
  assert.equal(boot(never.store.dump(), { now: t0 + 400 * DAY }).nav.prompt('dashboard'), null);
  const tired = boot(state({ feedback: { status: 'snoozed', shown: 3, snoozeUntil: 0 } }), { now: t0 + 30 * DAY });
  tired.nav.act('feedback', 'later');
  assert.equal(tired.nav.state().feedback.status, 'dismissed', 'после третьего показа не настаиваем');
  // «Написать отзыв»: открыть форму — ещё не отзыв; отправка именно из неё — отзыв.
  let onSent = null;
  const write = boot(state(), { now: t0 + 10 * DAY, feedback: { open: (o) => { onSent = o.onSent; } } });
  write.nav.act('feedback', 'write');
  assert.equal(write.nav.state().feedback.status, 'snoozed', 'закрытая без отправки форма — как «Позже»');
  onSent();
  assert.equal(write.nav.state().feedback.status, 'done');
  assert.equal(boot(write.store.dump(), { now: t0 + 100 * DAY }).nav.prompt('dashboard'), null);
});

test('просьба об отзыве — только пользователям новой навигации; для перешедших неделя считается с момента перехода', () => {
  const t0 = 1_000_000;
  const legacy = launches({ 'anatomy-colloquium-v1': '{}' }, [t0, t0 + 2 * DAY, t0 + 5 * DAY, t0 + 9 * DAY]);
  legacy.nav.act('offer', 'decline');
  assert.equal(legacy.nav.prompt('dashboard'), null);
  const tried = boot({ 'anatomy-colloquium-v1': '{}' }, { now: t0 });
  tried.nav.act('offer', 'try');
  assert.equal(tried.nav.state().notice, 'none', 'сам выбрал — знакомство не нужно');
  assert.equal(launches(tried.store.dump(), [t0 + 2 * DAY, t0 + 4 * DAY]).nav.prompt('dashboard'), null, 'ещё нет недели');
  assert.equal(launches(tried.store.dump(), [t0 + 2 * DAY, t0 + 8 * DAY]).nav.prompt('dashboard').kind, 'feedback');
});

test('другое устройство / очищенные данные: после загрузки прогресса из облака — «Вернуть прежнюю навигацию», без автопереключения', () => {
  const first = boot({}, { now: 1000 });
  first.nav.markCloudData();
  assert.equal(first.sessionStore.getItem('medzo-navigation-cloud-data'), '1');
  const after = boot(first.store.dump(), { now: 2000, session: first.sessionStore.dump() });
  assert.equal(after.nav.isNew(), true, 'сами не переключаем');
  const p = after.nav.prompt('dashboard');
  assert.equal(p.kind, 'restore');
  assert.deepEqual(JSON.parse(JSON.stringify(p.actions.map((a) => a.label))), ['Оставить новую', 'Вернуть прежнюю навигацию']);
  assert.equal(after.sessionStore.getItem('medzo-navigation-cloud-data'), null, 'флаг одноразовый');
  after.nav.act('restore', 'legacy');
  assert.equal(after.nav.isNew(), false);
  assert.equal(after.events.at(-1).detail.source, 'restore');
  const next = boot(after.store.dump(), { now: 3000 });
  assert.equal(next.nav.isNew(), false, 'выбор сохраняется');
  assert.equal(next.nav.prompt('dashboard'), null);
  // «Оставить новую» — больше не спрашиваем, даже после следующей загрузки.
  const keep = boot(first.store.dump(), { now: 2000, session: { 'medzo-navigation-cloud-data': '1' } });
  keep.nav.act('restore', 'keep');
  assert.equal(keep.nav.isNew(), true);
  assert.equal(boot(keep.store.dump(), { now: 3000, session: { 'medzo-navigation-cloud-data': '1' } }).nav.prompt('dashboard'), null);
  // Существующая установка (прежняя навигация) такого вопроса не получает.
  const old = boot({ 'anatomy-colloquium-v1': '{}' }, { session: { 'medzo-navigation-cloud-data': '1' } });
  assert.equal(old.nav.prompt('dashboard').kind, 'offer');
});

test('index.html: модуль подключён в <head> раньше любых скриптов с данными и есть в кэше офлайн', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const sw = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
  const head = html.slice(0, html.indexOf('</head>'));
  assert.match(head, /<script src="js\/boot\.js\?v=[^"]+"><\/script>\s*<script src="js\/navigation-rollout\.js\?v=[^"]+"><\/script>/);
  assert.ok(html.indexOf('js/navigation-rollout.js') < html.indexOf('js/core.js'));
  assert.match(sw, /'\.\/js\/navigation-rollout\.js\?v=/);
});
