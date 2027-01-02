/* Админ-панель: пункт в главном меню только у администратора, разделы,
   старый адрес #/dev и редактор структур (черновики, переключение, публикация). */
const test = require('node:test');
const assert = require('node:assert/strict');
const { bootApp } = require('./helpers/app-dom.cjs');

const session = (dev) => JSON.stringify({ userId: '777', session: 'dev.token', expiresAt: Math.floor(Date.now() / 1000) + 3600, dev });

function functions(extra = {}) {
  const puts = [];
  return {
    puts,
    handlers: {
      'medzo-study-sync': (body) => {
        if (body.action === 'get') return { revision: 0, snapshot: { schema: 1, records: {} } };
        if (body.action === 'dev-stats') return { overview: { total_users: 1234, active_24h: 56, active_7d: 300, active_30d: 900, leaderboard_total: 80, photos_total: 7 }, leaders: [{ display_name: 'Аня', score: 99, in_leaderboard: true }], allRatings: [{ display_name: '<b>Борис</b>', account_ref: 'acc-1', score: 120, in_leaderboard: false }, { display_name: 'Аня', score: 99, in_leaderboard: true }] };
        if (body.action === 'leaderboard-get') return { leaders: [], member: null };
        if (body.action === 'histology-get') return { overrides: {} };
        if (body.action === 'histology-put') { puts.push(body); return { ok: true }; }
        return { ok: true };
      },
      'medzo-oral-sync': () => ({ revision: 0, snapshot: { schema: 1, tickets: {}, cards: {} } }),
      'medzo-myology-sync': () => ({ revision: 0, snapshot: { schema: 1, skills: {}, questions: {} } }),
      'medzo-feedback': () => ({ items: [] }),
      ...extra,
    },
  };
}

test('обычный пользователь не видит «Админ-панель», прямой адрес показывает заглушку', async () => {
  const f = functions();
  const app = await bootApp({ hash: '#/', storage: { 'medzo-study-sync-session-v1': session(false) }, functions: f.handlers });
  try {
    assert.equal(app.$('[data-subject-link="admin"]').hidden, true, 'пункт меню скрыт');
    await app.go('#/admin');
    await app.waitFor(() => /Только для администраторов/.test(app.text('#app')), { message: 'заглушка' });
    assert.equal(app.$$('.admin-tabs').length, 0);
    assert.equal(f.handlers['medzo-study-sync'] && app.calls.some((c) => c.action === 'dev-stats'), false, 'статистика не запрашивается');
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('администратор: пункт в меню, разделы, вкладки и переход со старого #/dev', async () => {
  const f = functions();
  const app = await bootApp({ hash: '#/dev', storage: { 'medzo-study-sync-session-v1': session(true) }, functions: f.handlers });
  try {
    await app.waitFor(() => app.window.location.hash === '#/admin' && app.$('[data-admin-section="overview"]'), { message: 'обзор админ-панели' });
    const link = app.$('[data-subject-link="admin"]');
    assert.equal(link.hidden, false, 'пункт «Админ-панель» виден');
    assert.equal(link.getAttribute('aria-current'), 'page');
    assert.equal(app.$('[data-profile-admin-feedback]').hidden, false, 'в меню профиля есть прямой путь к входящим отзывам');
    assert.equal(app.document.body.dataset.subject, 'admin');
    assert.deepEqual(app.$$('.admin-tabs a').map((a) => a.textContent.trim()), ['Обзор', 'Пользователи', 'Сообщения', 'Структуры']);
    assert.equal(app.$$('#adminSidebarNav a').length, 4, 'разделы в боковом меню');
    await app.waitFor(() => /1\s?234/.test(app.text('[data-admin-stats]')), { message: 'цифры актива' });
    assert.equal(app.text('#contextPage'), 'Обзор');

    await app.go('#/admin?section=users');
    await app.waitFor(() => app.$$('[data-admin-rows] tr:not(.admin-day)').length === 2, { message: 'список пользователей' });
    assert.equal(app.$('[data-admin-rows] b'), null, 'имя выводится текстом');
    const search = app.$('[data-admin-search]');
    search.value = 'бор';
    search.dispatchEvent(new app.window.Event('input', { bubbles: true }));
    assert.equal(app.$$('[data-admin-rows] tr:not(.admin-day)').length, 1);
    app.click('[data-admin-tab="optin"]');
    assert.match(app.text('[data-admin-rows]'), /Ничего|Никого/);
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('пользователи: сортировка и фильтр по датам активности, группы по дням, полоса за 14 дней', async () => {
  const now = new Date(); now.setHours(13, 0, 0, 0);
  const at = (daysAgo, hour) => { const d = new Date(now); d.setDate(d.getDate() - daysAgo); d.setHours(hour, 15, 0, 0); return d.toISOString(); };
  const allRatings = [
    { account_ref: 'u_old', display_name: 'Давний', score: 500, updated_at: at(20, 9), in_leaderboard: true },
    { account_ref: 'u_y', display_name: 'Вчерашний', score: 10, updated_at: at(1, 18), in_leaderboard: false },
    { account_ref: 'u_t1', display_name: 'Утренний', score: 30, updated_at: at(0, 8), in_leaderboard: false },
    { account_ref: 'u_t2', display_name: 'Дневной', score: 20, updated_at: at(0, 12), in_leaderboard: true },
    { account_ref: 'u_w', display_name: 'Недельный', score: 40, updated_at: at(4, 10), in_leaderboard: false },
    { account_ref: 'u_none', display_name: 'Безданный', score: 1, in_leaderboard: false },
  ];
  const f = functions({
    'medzo-study-sync': (body) => {
      if (body.action === 'get') return { revision: 0, snapshot: { schema: 1, records: {} } };
      if (body.action === 'dev-stats') return { overview: {}, leaders: [], allRatings };
      if (body.action === 'leaderboard-get') return { leaders: [], member: null };
      if (body.action === 'histology-get') return { overrides: {} };
      return { ok: true };
    },
  });
  const app = await bootApp({ hash: '#/admin?section=users', storage: { 'medzo-study-sync-session-v1': session(true) }, functions: f.handlers });
  const names = () => app.$$('[data-admin-rows] tr:not(.admin-day) .admin-user > span:last-child').map((x) => x.firstChild.textContent.trim());
  const groups = () => app.$$('[data-admin-rows] .admin-day th').map((x) => x.firstChild.textContent.trim());
  try {
    await app.waitFor(() => names().length === 6, { message: 'все аккаунты' });
    // По умолчанию — сначала недавние, с группами по дням; без даты — в конце.
    assert.equal(names().join(), 'Дневной,Утренний,Вчерашний,Недельный,Давний,Безданный');
    assert.match(groups()[0], /^Сегодня, \d+ [а-я]+ · [а-я]{2}$/);
    assert.match(groups()[1], /^Вчера, /);
    assert.equal(groups().at(-1), 'Без даты');
    assert.equal(app.text('[data-admin-rows] .admin-day .admin-day__n'), '2', 'сегодня занимались двое');
    assert.match(app.text('[data-admin-rows] tr:nth-child(2) .admin-seen'), /^12:15/);

    const sort = app.$('[data-admin-sort]');
    sort.value = 'oldest'; sort.dispatchEvent(new app.window.Event('change', { bubbles: true }));
    assert.equal(names().join(), 'Давний,Недельный,Вчерашний,Утренний,Дневной,Безданный');
    sort.value = 'score'; sort.dispatchEvent(new app.window.Event('change', { bubbles: true }));
    assert.equal(names().join(), 'Давний,Недельный,Утренний,Дневной,Вчерашний,Безданный');
    assert.equal(groups().length, 0, 'по очкам — без групп');
    assert.match(app.text('[data-admin-rows] tr:nth-child(3) .admin-seen'), /^сегодня, 08:15/);
    sort.value = 'recent'; sort.dispatchEvent(new app.window.Event('change', { bubbles: true }));

    app.click('[data-admin-period="today"]');
    assert.equal(names().join(), 'Дневной,Утренний');
    assert.match(app.text('[data-admin-count]'), /Показано: 2 из 6 · сегодня/);
    app.click('[data-admin-period="yesterday"]');
    assert.equal(names().join(), 'Вчерашний');
    app.click('[data-admin-period="7"]');
    assert.equal(names().join(), 'Дневной,Утренний,Вчерашний,Недельный');
    app.click('[data-admin-period="30"]');
    assert.equal(names().length, 5, 'без даты не попадает в период');

    // Полоса активности: 14 дней, клик по дню — фильтр, повторный клик — снять.
    const bars = app.$$('[data-admin-activity-day]');
    assert.equal(bars.length, 14);
    assert.equal(bars[13].querySelector('.admin-activity__n').textContent, '2');
    assert.equal(bars[9].querySelector('.admin-activity__n').textContent, '1');
    app.click(bars[9]);
    assert.equal(names().join(), 'Недельный');
    assert.equal(app.$('[data-admin-day]').value, bars[9].dataset.adminActivityDay, 'выбранный день виден и в поле даты');
    assert.equal(app.$('[data-admin-activity-day].is-active').dataset.adminActivityDay, bars[9].dataset.adminActivityDay);
    app.click('[data-admin-activity-day].is-active');
    assert.equal(names().length, 6);

    // Конкретный день через поле даты; пустой день объясняет, почему пусто.
    const day = app.$('[data-admin-day]');
    const old = new Date(Date.parse(at(20, 9)));
    day.value = old.getFullYear() + '-' + String(old.getMonth() + 1).padStart(2, '0') + '-' + String(old.getDate()).padStart(2, '0');
    day.dispatchEvent(new app.window.Event('change', { bubbles: true }));
    assert.equal(names().join(), 'Давний');
    day.value = '2020-01-01'; day.dispatchEvent(new app.window.Event('change', { bubbles: true }));
    assert.match(app.text('[data-admin-rows]'), /В этот период никто не занимался/);

    // Выбор запоминается; во вкладке рейтинга дат нет — и панели дат тоже.
    assert.equal(JSON.parse(app.window.localStorage.getItem('medzo-admin-users-view-v1')).period, 'day:2020-01-01');
    app.click('[data-admin-tab="optin"]');
    assert.equal(app.$('[data-admin-dates]').hidden, true);
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('пользователи: дата регистрации — переключатель базы дат, фильтр и подпись «рег.»', async () => {
  const now = new Date(); now.setHours(13, 0, 0, 0);
  const at = (daysAgo, hour) => { const d = new Date(now); d.setDate(d.getDate() - daysAgo); d.setHours(hour, 15, 0, 0); return d.toISOString(); };
  const allRatings = [
    { account_ref: 'u_a', display_name: 'Ветеран', score: 50, updated_at: at(0, 9), created_at: at(25, 10), in_leaderboard: true },
    { account_ref: 'u_b', display_name: 'Новичок', score: 5, updated_at: at(2, 11), created_at: at(0, 8), in_leaderboard: false },
    { account_ref: 'u_c', display_name: 'Середняк', score: 20, updated_at: at(1, 12), created_at: at(3, 12), in_leaderboard: false },
  ];
  const f = functions({
    'medzo-study-sync': (body) => {
      if (body.action === 'get') return { revision: 0, snapshot: { schema: 1, records: {} } };
      if (body.action === 'dev-stats') return { overview: {}, leaders: [], allRatings };
      if (body.action === 'leaderboard-get') return { leaders: [], member: null };
      if (body.action === 'histology-get') return { overrides: {} };
      return { ok: true };
    },
  });
  const app = await bootApp({ hash: '#/admin?section=users', storage: { 'medzo-study-sync-session-v1': session(true) }, functions: f.handlers });
  const names = () => app.$$('[data-admin-rows] tr:not(.admin-day) .admin-user > span:last-child').map((x) => x.firstChild.textContent.trim());
  const pick = (v) => { const b = app.$('[data-admin-basis]'); b.value = v; b.dispatchEvent(new app.window.Event('change', { bubbles: true })); };
  try {
    await app.waitFor(() => names().length === 3, { message: 'все аккаунты' });
    assert.equal(names().join(), 'Ветеран,Середняк,Новичок', 'по умолчанию — по последней активности');
    assert.match(app.text('[data-admin-rows]'), /рег\. /, 'дата регистрации видна подписью');
    assert.doesNotMatch(app.text('#app'), /не хранится/);

    pick('joined');
    assert.equal(names().join(), 'Новичок,Середняк,Ветеран', 'сначала недавно зарегистрированные');
    assert.equal(app.text('[data-admin-th="seen"]'), 'Регистрация');
    app.click('[data-admin-period="today"]');
    assert.equal(names().join(), 'Новичок');
    app.click('[data-admin-period="7"]');
    assert.equal(names().join(), 'Новичок,Середняк');
    assert.equal(app.$$('[data-admin-activity-day]')[13].querySelector('.admin-activity__n').textContent, '1');
    app.click('[data-admin-period="yesterday"]');
    assert.match(app.text('[data-admin-rows]'), /никто не зарегистрировался/);
    assert.equal(JSON.parse(app.window.localStorage.getItem('medzo-admin-users-view-v1')).basis, 'joined');
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('пользователи: без created_at с сервера режим регистрации не ломает список', async () => {
  const f = functions({
    'medzo-study-sync': (body) => {
      if (body.action === 'get') return { revision: 0, snapshot: { schema: 1, records: {} } };
      if (body.action === 'dev-stats') return { overview: {}, leaders: [], allRatings: [{ account_ref: 'u_x', display_name: 'Старый', score: 1, updated_at: new Date().toISOString(), in_leaderboard: false }] };
      if (body.action === 'leaderboard-get') return { leaders: [], member: null };
      if (body.action === 'histology-get') return { overrides: {} };
      return { ok: true };
    },
  });
  const app = await bootApp({ hash: '#/admin?section=users', storage: { 'medzo-study-sync-session-v1': session(true), 'medzo-admin-users-view-v1': JSON.stringify({ sort: 'recent', period: 'all', basis: 'joined' }) }, functions: f.handlers });
  try {
    await app.waitFor(() => /Старый/.test(app.text('[data-admin-rows]')), { message: 'список' });
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('пользователи: «Дата: Активность по дням» — полоса из ряда сервера, человек под каждым своим днём; без миграции полоса и список работают', async () => {
  const key = (daysAgo) => { const d = new Date(); d.setDate(d.getDate() - daysAgo); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const series = Array.from({ length: 30 }, (_, i) => ({ day: key(29 - i), active: i === 29 ? 2 : i === 27 ? 1 : i === 20 ? 1 : 0 }));
  const now = new Date().toISOString();
  const allRatings = [
    { account_ref: 'u_aaaaaaaaaa', display_name: 'Аня', score: 30, updated_at: now, created_at: now, in_leaderboard: true },
    { account_ref: 'u_bbbbbbbbbb', display_name: 'Борис', score: 20, updated_at: now, created_at: now, in_leaderboard: false },
    { account_ref: 'u_cccccccccc', display_name: 'Вера', score: 10, updated_at: now, created_at: now, in_leaderboard: false },
  ];
  const users = [{ account_ref: 'u_aaaaaaaaaa', days: [key(9), key(2), key(0)] }, { account_ref: 'u_bbbbbbbbbb', days: [key(0)] }];
  const make = (withUsers) => functions({
    'medzo-study-sync': (body) => {
      if (body.action === 'get') return { revision: 0, snapshot: { schema: 1, records: {} } };
      if (body.action === 'dev-stats') return { overview: {}, leaders: [], allRatings };
      if (body.action === 'dev-activity') return { days: series, users: withUsers ? users : null, timezone: 'Europe/Moscow' };
      if (body.action === 'leaderboard-get') return { leaders: [], member: null };
      if (body.action === 'histology-get') return { overrides: {} };
      return { ok: true };
    },
  });
  const pick = (app, v) => { const b = app.$('[data-admin-basis]'); b.value = v; b.dispatchEvent(new app.window.Event('change', { bubbles: true })); };
  const names = (app) => app.$$('[data-admin-rows] tr:not(.admin-day) .admin-user > span:last-child').map((x) => x.firstChild.textContent.trim());
  let app = await bootApp({ hash: '#/admin?section=users', storage: { 'medzo-study-sync-session-v1': session(true) }, functions: make(true).handlers });
  try {
    await app.waitFor(() => names(app).length === 3, { message: 'список загружен' });
    assert.equal(app.$$('[data-admin-activity]').length, 1, 'одна полоса, как раньше');
    assert.deepEqual(app.$$('[data-admin-basis] option').map((o) => o.textContent), ['Последняя активность', 'Регистрация', 'Активность по дням']);
    assert.equal(app.$$('[data-admin-activity-day]')[13].querySelector('.admin-activity__n').textContent, '3', 'по последней активности сегодня все трое');

    pick(app, 'daily');
    const bars = app.$$('[data-admin-activity-day]');
    assert.equal(bars.length, 14);
    assert.equal(bars[13].querySelector('.admin-activity__n').textContent, '2', 'полоса — ряд с сервера');
    assert.equal(bars[11].querySelector('.admin-activity__n').textContent, '1');
    assert.match(app.$('[data-admin-activity]').getAttribute('aria-label'), /^Активность по дням/);
    assert.equal(app.text('[data-admin-th="seen"]'), 'Дни активности');
    assert.deepEqual(names(app), ['Аня', 'Борис', 'Аня', 'Аня', 'Вера'], 'по дням, сначала недавние; Аня — под каждым своим днём, Вера — без активности в конце');
    assert.deepEqual(app.$$('[data-admin-day-group]').map((g) => g.dataset.adminDayGroup), [key(0), key(2), key(9), 'none']);
    assert.match(app.text('[data-admin-day-group="none"]'), /Нет активности за 30 дней/);
    assert.match(app.text('[data-admin-rows]'), /3 дн\. за 30/);
    assert.match(app.text('[data-admin-rows]'), /последний — сегодня/);
    assert.match(app.text('[data-admin-count]'), /^Показано: 3 из 3$/, 'считаются люди, а не строки');

    app.click(bars[11]);
    assert.deepEqual(names(app), ['Аня'], 'клик по дню — кто занимался в этот день');
    assert.equal(app.$('[data-admin-day]').value, key(2));
    app.click('[data-admin-activity-day].is-active');
    app.click('[data-admin-period="7"]');
    assert.deepEqual(names(app), ['Аня', 'Борис', 'Аня'], 'за 7 дней — только дни в периоде');
    const sort = app.$('[data-admin-sort]'); sort.value = 'score'; sort.dispatchEvent(new app.window.Event('change', { bubbles: true }));
    assert.deepEqual(names(app), ['Аня', 'Борис'], 'по очкам — каждый один раз');
    assert.equal(JSON.parse(app.window.localStorage.getItem('medzo-admin-users-view-v1')).basis, 'daily', 'выбор запоминается');
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }

  app = await bootApp({ hash: '#/admin?section=users', storage: { 'medzo-study-sync-session-v1': session(true), 'medzo-admin-users-view-v1': JSON.stringify({ basis: 'daily', period: 'all', sort: 'recent' }) }, functions: make(false).handlers });
  try {
    await app.waitFor(() => app.$$('[data-admin-activity-day]').length === 14 && names(app).length === 3, { message: 'полоса и список без миграции' });
    assert.equal(app.$$('[data-admin-activity-day]')[13].querySelector('.admin-activity__n').textContent, '2', 'полоса работает и без списка по дням');
    pick(app, 'seen');
    assert.equal(names(app).length, 3, 'другие режимы работают');
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('расширяемость: новый раздел регистрируется одним вызовом и сразу появляется в навигации', async () => {
  const f = functions();
  const app = await bootApp({ hash: '#/admin', storage: { 'medzo-study-sync-session-v1': session(true) }, functions: f.handlers });
  try {
    await app.waitFor(() => app.$('[data-admin-section="overview"]'));
    app.window.AT.admin.register({ id: 'reports', label: 'Отчёты', icon: 'stats', order: 50, render(host) { host.innerHTML = '<p data-report>Готово</p>'; } });
    await app.go('#/admin?section=reports');
    await app.waitFor(() => app.$('[data-report]'), { message: 'новый раздел' });
    assert.ok(app.$$('.admin-tabs a').some((a) => /Отчёты/.test(a.textContent)));
    assert.ok(app.$('#adminSidebarNav [data-admin-sidebar="reports"].is-active'));
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('без информационных надписей: у разделов только заголовки, у инструментов только названия', async () => {
  const f = functions();
  const app = await bootApp({ hash: '#/admin', storage: { 'medzo-study-sync-session-v1': session(true) }, functions: f.handlers });
  try {
    await app.waitFor(() => app.$('[data-admin-section="overview"]'));
    assert.equal(app.$('.admin-head p'), null, 'нет подзаголовка в шапке');
    assert.deepEqual(app.$$('.admin-tool').map((a) => a.textContent.trim()), ['Пользователи', 'Обратная связь', 'Редактор структур']);
    for (const id of ['users', 'feedback']) {
      await app.go('#/admin?section=' + id);
      await app.waitFor(() => app.$('[data-admin-section="' + id + '"]'));
      assert.equal(app.$('.admin-head p'), null);
    }
    assert.doesNotMatch(app.text('#app'), /приходят администратору|первое сохранение прогресса/);
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('редактор структур: правки без кнопки «Применить», черновик переживает переключение и публикуется', async () => {
  const f = functions();
  const app = await bootApp({ hash: '#/admin?section=structures&group=p117&point=medulla', storage: { 'medzo-study-sync-session-v1': session(true) }, functions: f.handlers });
  const w = app.window;
  const type = (el, value) => { el.value = value; el.dispatchEvent(new w.Event('input', { bubbles: true })); };
  try {
    await app.waitFor(() => app.$('[data-se-form] [data-f="name"]'), { timeout: 20000, message: 'редактор открыт' });
    assert.match(app.text('[data-se-title]'), /тимус/i);
    const name = app.$('[data-se-form] [data-f="name"]');
    assert.equal(name.value, 'Мозговое вещество тимуса', 'открыта структура из адреса');
    assert.equal(app.$('[data-se="publish"]').disabled, true, 'без изменений публиковать нечего');

    type(name, 'Мозговое вещество дольки тимуса');
    assert.match(app.text('[data-se-points] .se-point.is-active'), /дольки/, 'список обновился сразу');
    assert.match(app.text('[data-se-markers] .is-selected'), /дольки/, 'подпись на снимке тоже');
    type(app.$('[data-se-form] [data-f="aliases"]'), 'мозговое вещество\nмедулла, Медулла; мозговое вещество');
    await app.waitFor(() => w.localStorage.getItem('medzo-admin-structure-drafts-v1'), { message: 'черновик сохранён' });
    const draft = JSON.parse(w.localStorage.getItem('medzo-admin-structure-drafts-v1')).p117;
    assert.deepEqual(Array.from(draft.points.find((p) => p.id === 'medulla').aliases), ['мозговое вещество', 'медулла']);
    assert.match(app.text('[data-se-status]'), /Черновик/);

    // Переключаемся на другую структуру и другой препарат — данные не теряются.
    app.click('[data-se-point="cortex"]');
    assert.equal(app.$('[data-se-form] [data-f="name"]').value, 'Корковое вещество тимуса');
    app.click('[data-se="next-slide"]');
    assert.doesNotMatch(app.text('[data-se-title]'), /тимус/i);
    app.click('[data-se-slide="p117"]');
    app.click('[data-se-point="medulla"]');
    assert.equal(app.$('[data-se-form] [data-f="name"]').value, 'Мозговое вещество дольки тимуса');
    assert.match(w.location.hash, /group=p117&point=medulla/);

    // Пустое название не уходит на сервер.
    type(app.$('[data-se-form] [data-f="name"]'), '  ');
    assert.equal(app.$('[data-se="publish"]').disabled, true);
    assert.match(app.text('[data-se-form] [data-err="name"]'), /Введите название/);
    type(app.$('[data-se-form] [data-f="name"]'), 'Мозговое вещество дольки тимуса');

    app.click('[data-se="publish"]');
    await app.waitFor(() => f.puts.length === 1, { message: 'публикация' });
    assert.equal(f.puts[0].slideId, 'p117');
    const sent = f.puts[0].points.find((p) => p.id === 'medulla');
    assert.equal(sent.name, 'Мозговое вещество дольки тимуса');
    await app.waitFor(() => !w.localStorage.getItem('medzo-admin-structure-drafts-v1'), { message: 'черновик удалён после публикации' });
    const H = w.HistologyPrototype;
    assert.equal(H.structureSlides.find((g) => g.slideId === 'p117').points.find((p) => p.id === 'medulla').name, 'Мозговое вещество дольки тимуса', 'тренажёр видит правку без перезагрузки');
    assert.match(app.text('[data-se-status]'), /Опубликованная версия/);
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('редактор структур: группа на общем снимке публикуется под своим ключом, добавление и удаление метки', async () => {
  const f = functions();
  const app = await bootApp({ hash: '#/admin?section=structures&group=bloodfield005', storage: { 'medzo-study-sync-session-v1': session(true) }, functions: f.handlers });
  const w = app.window;
  try {
    await app.waitFor(() => app.$('[data-se-form]') && app.$('[data-se-slide="bloodfield005"].is-active'), { timeout: 20000, message: 'поле крови открыто' });
    const before = app.$$('[data-se-points] .se-point').length;
    app.click('[data-se="add"]');
    assert.equal(app.$$('[data-se-points] .se-point').length, before + 1);
    assert.equal(app.$('[data-se-form] [data-f="name"]').value, 'Новая структура');
    w.confirm = () => true;
    app.click('[data-se="delete"]');
    assert.equal(app.$$('[data-se-points] .se-point').length, before);
    app.click('[data-se="add"]');
    app.click('[data-se="publish"]');
    await app.waitFor(() => f.puts.length === 1, { message: 'публикация' });
    assert.equal(f.puts[0].slideId, 'bloodfield005', 'ключ группы, а не общий снимок h01');
    assert.equal(f.puts[0].points.length, before + 1);
    await app.waitFor(() => /Опубликованная версия/.test(app.text('[data-se-status]')), { message: 'публикация завершена' });
    const H = w.HistologyPrototype;
    assert.equal(H.structureSlides.find((g) => g.id === 'bloodfield004').points.length < 20, true);
    assert.ok(Object.values(H.structureTasks).some((t) => t.groupId === 'bloodfield005' && t.pointId === f.puts[0].points.at(-1).id), 'задания тренажёра пересобраны');
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('опубликованные правки применяются к своей группе меток, старые локальные — нет', async () => {
  const f = functions();
  const point = { id: 'only', name: 'Сегментоядерный нейтрофил', aliases: ['нейтрофил'], x: 40, y: 40 };
  const app = await bootApp({ hash: '#/histology', storage: {
    'medzo-study-sync-session-v1': session(false),
    'histology-server-overrides-v1': JSON.stringify({ bloodfield005: [point] }),
    'histology-dev-edits-v1': JSON.stringify({ p117: [{ id: 'x', name: 'Старая правка', aliases: [], x: 1, y: 1 }] }),
  }, functions: f.handlers });
  try {
    await app.waitFor(() => app.window.HistologyPrototype, { timeout: 20000, message: 'гистология загружена' });
    const H = app.window.HistologyPrototype;
    assert.equal(H.structureSlides.find((g) => g.id === 'bloodfield005').points.map((p) => p.id).join(), 'only');
    assert.notEqual(H.structureSlides.find((g) => g.id === 'bloodfield004').points.map((p) => p.id).join(), 'only', 'соседняя группа на h01 не тронута');
    assert.ok(H.structureSlides.find((g) => g.slideId === 'p117').points.some((p) => p.id === 'medulla'), 'старые локальные правки не подменяют данные');
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});
