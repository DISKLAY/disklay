/* Behavioural tests for signed-in screens: the real app in jsdom with a mocked
   Supabase function (tests/helpers/app-dom.cjs). No real account is used. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { bootApp } = require('./helpers/app-dom.cjs');

const session = () => ({ session: 'mock', userId: '123', expiresAt: Math.floor(Date.now() / 1000) + 3600 });

function studySync(state = {}) {
  let cloud = { revision: 0, snapshot: { schema: 1, records: {} } };
  state.member = state.member || null;
  return {
    state,
    'medzo-study-sync': (body) => {
      if (body.action === 'get') return cloud;
      if (body.action === 'put') { cloud = { revision: body.revision + 1, snapshot: body.snapshot }; return { revision: cloud.revision }; }
      if (body.action === 'leaderboard-get') return { leaders: state.leaders || [], member: state.member };
      if (body.action === 'leaderboard-join') { state.member = { name: body.name, showPhoto: body.showPhoto }; return { ok: true }; }
      if (body.action === 'leaderboard-leave') { state.member = null; return { ok: true }; }
      if (body.action === 'photo-get') return { photo: null };
      return { ok: true };
    },
    'medzo-oral-sync': memoryCloud({ schema: 1, tickets: {}, cards: {} }),
    'medzo-myology-sync': memoryCloud({ schema: 1, skills: {}, questions: {} })
  };
}

function memoryCloud(empty) {
  let cloud = { revision: 0, snapshot: empty };
  return (body) => {
    if (body.action === 'put') { cloud = { revision: cloud.revision + 1, snapshot: body.snapshot }; return { revision: cloud.revision }; }
    return cloud;
  };
}

test('рейтинг на «Статистике» показывает участников, хотя рядом смонтирована панель разработчика', async () => {
  // Регрессия: у study-sync был один слот слушателя, mountDev() перезаписывал
  // слушатель рейтинга, и список так и оставался пустым.
  const functions = studySync({ leaders: [{ display_name: '<img src=x onerror=alert(1)>', score: 1234 }, { display_name: 'Аня', score: 99 }] });
  const app = await bootApp({ hash: '#/stats', storage: { 'medzo-study-sync-session-v1': session() }, functions });
  try {
    await app.waitFor(() => app.$$('[data-leaderboard-list] li').length === 2, { message: 'строки рейтинга' });
    const rows = app.$$('[data-leaderboard-list] li');
    assert.match(rows[0].textContent, /<img src=x/, 'имя выводится текстом');
    assert.equal(app.$$('[data-leaderboard-list] li img').length, 0, 'HTML из имени не исполняется');
    assert.match(rows[0].textContent.replace(/\s/g, ''), /1234/);
    assert.equal(app.$('[data-leaderboard-signed-out]').hidden, true);
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('участие в рейтинге: сохранить имя, увидеть подтверждение, выйти из рейтинга', async () => {
  const functions = studySync();
  const app = await bootApp({ hash: '#/stats', storage: { 'medzo-study-sync-session-v1': session() }, functions });
  try {
    await app.waitFor(() => app.calls.some((c) => c.action === 'leaderboard-get'));
    const form = app.$('[data-leaderboard-form]');
    form.elements['leaderboard-name'].value = 'Борис';
    form.elements['leaderboard-name'].dispatchEvent(new app.window.Event('input', { bubbles: true }));
    form.elements['leaderboard-photo'].checked = true;
    form.dispatchEvent(new app.window.Event('submit', { bubbles: true, cancelable: true }));
    await app.waitFor(() => /Настройки рейтинга сохранены/.test(app.text('[data-leaderboard-status]')), { message: 'подтверждение' });
    assert.deepEqual(functions.state.member, { name: 'Борис', showPhoto: true });
    assert.equal(app.$('[data-leaderboard-save]').textContent, 'Сохранить');
    assert.equal(app.$('[data-leaderboard-leave]').hidden, false);
    app.click('[data-leaderboard-leave]');
    await app.waitFor(() => /больше не участвуете/.test(app.text('[data-leaderboard-status]')), { message: 'выход из рейтинга' });
    assert.equal(functions.state.member, null);
    assert.equal(app.$('[data-leaderboard-leave]').hidden, true);
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('без входа рейтинг предлагает войти и не обращается к серверу', async () => {
  const functions = studySync();
  const app = await bootApp({ hash: '#/stats', functions });
  try {
    await app.settle();
    assert.equal(app.$('[data-leaderboard-signed-out]').hidden, false);
    assert.equal(app.$('[data-leaderboard-signed-in]').hidden, true);
    assert.equal(app.calls.filter((c) => /^leaderboard/.test(c.action || '')).length, 0);
  } finally { app.close(); }
});

test('профиль после входа показывает аккаунт и кнопку выхода; выход очищает сессию', async () => {
  const functions = studySync();
  const app = await bootApp({ hash: '#/profile', storage: { 'medzo-study-sync-session-v1': session() }, functions });
  try {
    await app.waitFor(() => app.$('[data-sync="logout"]'), { message: 'кнопка выхода' });
    assert.match(app.text('[data-sync-account]'), /Telegram подключён/);
    await app.waitFor(() => !app.$('[data-sync="logout"]').disabled, { message: 'синхронизация закончилась' });
    app.click('[data-sync="logout"]');
    await app.waitFor(() => app.$('[data-sync="login"]'), { message: 'кнопка входа' });
    assert.equal(app.window.localStorage.getItem('medzo-study-sync-session-v1'), null);
    assert.ok(app.calls.some((c) => c.action === 'logout'));
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('приглашение в рейтинг на главной исчезает, когда человек уже участвует', async () => {
  // Участник, вступивший на другом устройстве: на этом устройстве ещё нет отметки.
  const functions = studySync({ member: { name: 'Аня', showPhoto: false } });
  const storage = { 'medzo-study-sync-session-v1': session() };
  let app = await bootApp({ hash: '#/', storage, functions });
  try {
    await app.waitFor(() => app.$('[data-rating-invite]') && app.$('[data-rating-invite]').hidden, { message: 'приглашение скрыто после ответа сервера' });
    assert.equal(app.window.localStorage.getItem('medzo-leaderboard-member'), '123');
    await app.settle(100);
    const asked = app.calls.filter((c) => c.action === 'leaderboard-get').length;
    await app.go('#/tests');
    await app.go('#/');
    assert.equal(app.$('[data-rating-invite]').hidden, true, 'сразу скрыто, без мигания');
    assert.equal(app.calls.filter((c) => c.action === 'leaderboard-get').length, asked, 'повторный показ главной не спрашивает сервер');
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }

  // Вышел из рейтинга — приглашение возвращается.
  functions.state.member = null;
  app = await bootApp({ hash: '#/', storage: { ...storage, 'medzo-leaderboard-member': '123' }, functions });
  try {
    await app.waitFor(() => app.calls.some((c) => c.action === 'leaderboard-get'), { message: 'проверка участия' });
    await app.waitFor(() => app.$('[data-rating-invite]') && !app.$('[data-rating-invite]').hidden, { message: 'приглашение снова видно' });
    assert.equal(app.window.localStorage.getItem('medzo-leaderboard-member'), null);
  } finally { app.close(); }
});

test('гостю приглашение в рейтинг показывается без запросов к серверу', async () => {
  const functions = studySync({ member: { name: 'Аня', showPhoto: false } });
  const app = await bootApp({ hash: '#/', storage: { 'medzo-leaderboard-member': '123' }, functions });
  try {
    await app.waitFor(() => app.$('[data-rating-invite]'));
    await app.settle();
    assert.equal(app.$('[data-rating-invite]').hidden, false);
    assert.equal(app.calls.filter((c) => /^leaderboard/.test(c.action || '')).length, 0);
  } finally { app.close(); }
});
