/* «Сообщить об ошибке» в настоящем приложении (jsdom): окно, контекст,
   изоляция клавиш тренировки, отложенная отправка без сети. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { bootApp } = require('./helpers/app-dom.cjs');

const accepted = () => ({ ok: true, id: 7, notified: true });
function type(app, text) {
  const area = app.$('.feedback-form textarea');
  area.value = text;
  area.dispatchEvent(new app.window.Event('input', { bubbles: true }));
}
const submit = (app) => app.$('.feedback-form').dispatchEvent(new app.window.Event('submit', { bubbles: true, cancelable: true }));

test('флажок у вопроса отправляет жалобу с номером, базой и экраном', async () => {
  const app = await bootApp({ hash: '#/train', functions: { 'medzo-feedback': accepted } });
  try {
    app.click('[data-action="start-train"]');
    await app.waitFor(() => app.$('.runner .report-button'), { message: 'кнопка у вопроса' });
    const AT = app.window.AT, session = AT.currentSession();
    const q = AT.dataset.questions.find((x) => x.id === session.ids[0]);
    app.click('.runner .report-button');
    await app.waitFor(() => app.$('.feedback-form'));
    assert.match(app.text('.feedback-form'), new RegExp('№ ' + q.num));
    assert.equal(app.$('.feedback-form [data-kind].is-active').dataset.kind, 'question');
    assert.match(app.text('.feedback-form'), /анонимное/, 'без входа — предупреждение об анонимности');

    // Цифры и Enter внутри окна не трогают тренировку под ним.
    const before = JSON.stringify(AT.currentSession().answers || AT.currentSession().entries || {});
    for (const key of ['1', '2', 'Enter']) app.$('.feedback-form').dispatchEvent(new app.window.KeyboardEvent('keydown', { key, bubbles: true }));
    assert.equal(JSON.stringify(AT.currentSession().answers || AT.currentSession().entries || {}), before);
    assert.equal(app.$$('[data-action="toggle-option"][aria-pressed="true"]').length, 0);

    submit(app);
    assert.match(app.text('[data-feedback-status]'), /пару слов/, 'пустое не отправляется');
    assert.equal(app.calls.filter((c) => c.fn === 'medzo-feedback').length, 0);

    type(app, '  В ключе ответ 2, а в атласе — 3  ');
    submit(app);
    await app.waitFor(() => app.calls.some((c) => c.fn === 'medzo-feedback'));
    const call = app.calls.find((c) => c.fn === 'medzo-feedback');
    assert.equal(call.action, 'submit');
    assert.equal(call.body.kind, 'question');
    assert.equal(call.body.message, 'В ключе ответ 2, а в атласе — 3');
    assert.equal(call.body.context.route, '#/run');
    assert.equal(call.body.context.base, AT.colloquium.id);
    assert.equal(call.body.context.questionId, q.id);
    assert.equal(call.body.context.questionNum, String(q.num));
    assert.ok(call.body.context.questionText.length <= 300);
    assert.match(call.body.context.version, /^\d{8}-\d+$/);
    assert.equal(call.headers.Authorization, undefined, 'без входа сессия не отправляется');
    await app.waitFor(() => /Спасибо/.test(app.text('#toast')), { message: 'тост «Спасибо»' });
    await app.waitFor(() => !app.$('.feedback-modal'), { message: 'окно закрылось' });
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('настройки: общая форма без вида «ошибка в вопросе»; вошедший отправляет сессию', async () => {
  const session = { userId: '5550001', session: 'signed.token', expiresAt: Math.floor(Date.now() / 1000) + 3600 };
  const app = await bootApp({ hash: '#/settings', storage: { 'medzo-study-sync-session-v1': JSON.stringify(session) }, functions: {
    'medzo-feedback': accepted,
    'medzo-study-sync': (body) => (body.action === 'get' ? { revision: 0, snapshot: { schema: 1, records: {} } } : body.action === 'leaderboard-get' ? { leaders: [], member: null } : { ok: true }),
    'medzo-oral-sync': () => ({ revision: 0, snapshot: { schema: 1, tickets: {}, cards: {} } }),
    'medzo-myology-sync': () => ({ revision: 0, snapshot: { schema: 1, skills: {}, questions: {} } }),
  } });
  try {
    app.click('#feedbackSection [data-feedback="general"]');
    await app.waitFor(() => app.$('.feedback-form'));
    assert.deepEqual(app.$$('.feedback-form [data-kind]').map((b) => b.dataset.kind), ['bug', 'idea']);
    assert.match(app.text('.feedback-form'), /связано с вашим аккаунтом/);
    app.click('.feedback-form [data-kind="idea"]');
    assert.equal(app.$('.feedback-form [data-kind="idea"]').getAttribute('aria-checked'), 'true');
    type(app, 'Добавьте повтор ошибок по расписанию');
    submit(app);
    await app.waitFor(() => app.calls.some((c) => c.fn === 'medzo-feedback'));
    const call = app.calls.find((c) => c.fn === 'medzo-feedback');
    assert.equal(call.body.kind, 'idea');
    assert.equal(call.body.context.route, '#/settings');
    assert.equal(call.body.context.questionId, undefined);
    assert.equal(call.headers.Authorization, 'Bearer signed.token');
    await app.waitFor(() => !app.$('.feedback-modal'), { message: 'окно закрылось после отправки' });
    // Escape закрывает окно.
    app.click('#feedbackSection [data-feedback="general"]');
    await app.waitFor(() => app.$('.feedback-form'));
    app.$('.feedback-form').dispatchEvent(new app.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await app.waitFor(() => !app.$('.feedback-modal'), { message: 'Escape закрывает' });
  } finally { app.close(); }
});

test('лимит сервера показывается в окне, текст не теряется', async () => {
  const app = await bootApp({ hash: '#/settings', functions: { 'medzo-feedback': () => ({ __status: 429, body: { error: 'rate_limited' } }) } });
  try {
    app.click('#feedbackSection [data-feedback="general"]');
    await app.waitFor(() => app.$('.feedback-form'));
    type(app, 'Третье сообщение подряд');
    submit(app);
    await app.waitFor(() => /Слишком много/.test(app.text('[data-feedback-status]')));
    assert.equal(app.$('.feedback-form textarea').value, 'Третье сообщение подряд');
  } finally { app.close(); }
});

test('без сети сообщение откладывается и уходит после появления связи', async () => {
  let online = false;
  const functions = { 'medzo-feedback': () => { if (!online) throw new TypeError('offline'); return accepted(); } };
  const app = await bootApp({ hash: '#/settings', functions });
  try {
    app.click('#feedbackSection [data-feedback="general"]');
    await app.waitFor(() => app.$('.feedback-form'));
    type(app, 'Не открывается гистология');
    submit(app);
    await app.waitFor(() => /сохранено/.test(app.text('#toast')), { message: 'тост об отложенной отправке' });
    const box = JSON.parse(app.window.localStorage.getItem('medzo-feedback-outbox-v1'));
    assert.equal(box.length, 1);
    assert.equal(box[0].message, 'Не открывается гистология');
    online = true;
    app.window.dispatchEvent(new app.window.Event('online'));
    await app.waitFor(() => !app.window.localStorage.getItem('medzo-feedback-outbox-v1'), { message: 'очередь отправлена' });
    const sent = app.calls.filter((c) => c.fn === 'medzo-feedback');
    assert.equal(sent.length, 2);
    assert.equal(sent[1].body.message, 'Не открывается гистология');
  } finally { app.close(); }
});

test('админ-панель → «Обратная связь»: входящие сообщения, фильтр и смена статуса; текст не исполняется', async () => {
  const session = { userId: '777', session: 'dev.token', expiresAt: Math.floor(Date.now() / 1000) + 3600, dev: true };
  const items = [
    { id: 2, created_at: '2026-12-05T10:00:00Z', kind: 'question', message: '<img src=x onerror=alert(1)> неверный ключ', context: { questionNum: '12', base: '1', route: '#/run' }, status: 'new', account: 'telegram', notified_at: '2026-12-05T10:00:01Z' },
    { id: 1, created_at: '2026-12-05T09:00:00Z', kind: 'idea', message: 'Тёмная тема для атласа', context: {}, status: 'new', account: null, notified_at: null },
  ];
  const app = await bootApp({ hash: '#/admin?section=feedback', storage: { 'medzo-study-sync-session-v1': JSON.stringify(session) }, functions: {
    'medzo-feedback': (body) => (body.action === 'list' ? { items: body.status === 'new' ? items : [] } : { ok: true }),
    'medzo-study-sync': (body) => (body.action === 'get' ? { revision: 0, snapshot: { schema: 1, records: {} } } : body.action === 'dev-stats' ? { overview: {}, leaders: [], allRatings: [] } : body.action === 'leaderboard-get' ? { leaders: [], member: null } : { ok: true }),
    'medzo-oral-sync': () => ({ revision: 0, snapshot: { schema: 1, tickets: {}, cards: {} } }),
    'medzo-myology-sync': () => ({ revision: 0, snapshot: { schema: 1, skills: {}, questions: {} } }),
  } });
  try {
    await app.waitFor(() => app.$$('.feedback-inbox__item').length === 2, { message: 'два сообщения' });
    assert.equal(app.$('#topbarProfileUnread').hidden, false, 'новые сообщения продолжают отмечаться точкой, пока не обработаны');
    const first = app.$('.feedback-inbox__item');
    assert.match(first.textContent, /№ 12 · база 1/);
    assert.match(first.textContent, /вход через Telegram/);
    assert.equal(first.querySelector('img'), null, 'HTML из сообщения показан как текст');
    assert.match(first.querySelector('.feedback-inbox__message').textContent, /<img src=x/);
    assert.match(app.$$('.feedback-inbox__item')[1].textContent, /без входа · без уведомления/);
    const call = app.calls.find((c) => c.fn === 'medzo-feedback' && c.action === 'list');
    assert.equal(call.headers.Authorization, 'Bearer dev.token');

    app.click('[data-inbox-resolve="2"][data-next="done"]');
    await app.waitFor(() => app.$$('.feedback-inbox__item').length === 1, { message: 'исправленное ушло из «Новых»' });
    assert.deepEqual(app.calls.filter((c) => c.action === 'resolve').map((c) => c.body), [{ action: 'resolve', id: 2, status: 'done' }]);

    app.click('[data-inbox-status="done"]');
    await app.waitFor(() => /Сообщений нет/.test(app.text('[data-inbox-note]')));
    assert.equal(app.calls.filter((c) => c.action === 'list').pop().body.status, 'done');
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('красная точка показывает новые отзывы и исчезает после их обработки', async () => {
  const session = JSON.stringify({ userId: '777', session: 'dev.token', expiresAt: Math.floor(Date.now() / 1000) + 3600, dev: true });
  let itemStatus = 'new';
  const app = await bootApp({
    hash: '#/profile',
    storage: { 'medzo-study-sync-session-v1': session },
    functions: {
      'medzo-study-sync': (body) => body.action === 'get'
        ? { revision: 0, snapshot: { schema: 1, records: {} } }
        : body.action === 'leaderboard-get' ? { leaders: [], member: null }
          : body.action === 'dev-stats' ? { overview: {}, leaders: [], allRatings: [] } : { ok: true },
      'medzo-oral-sync': () => ({ revision: 0, snapshot: { schema: 1, tickets: {}, cards: {} } }),
      'medzo-myology-sync': () => ({ revision: 0, snapshot: { schema: 1, skills: {}, questions: {} } }),
      'medzo-feedback': (body) => {
        if (body.action === 'list') {
          const item = { id: 8, status: itemStatus, kind: 'idea', message: 'Предложение', context: {}, created_at: new Date().toISOString() };
          return { items: body.status === 'all' || body.status === itemStatus ? [item] : [] };
        }
        if (body.action === 'resolve') { itemStatus = body.status; return { ok: true }; }
        return { ok: true };
      },
    },
  });
  try {
    await app.waitFor(() => !app.$('#topbarProfileUnread').hidden, { message: 'список новых отзывов при открытии приложения показывает индикатор' });
    await app.go('#/admin?section=feedback');
    await app.waitFor(() => app.$$('.feedback-inbox__item').length === 1 && !app.$('#topbarProfileUnread').hidden, { message: 'сам просмотр списка не скрывает новые сообщения' });
    assert.ok(app.calls.some(c => c.fn === 'medzo-feedback' && c.action === 'list'));
    assert.equal(app.calls.some(c => c.fn === 'medzo-feedback' && ['unread', 'mark-read'].includes(c.action)), false, 'нет отдельных запросов статуса прочтения');
    app.click('[data-inbox-resolve="8"][data-next="done"]');
    await app.waitFor(() => app.$('#topbarProfileUnread').hidden, { message: 'после обработки последнего нового сообщения точка исчезает' });
    app.click('[data-inbox-status="done"]');
    await app.waitFor(() => app.$('[data-inbox-resolve="8"][data-next="new"]'), { message: 'обработанное сообщение доступно в фильтре «Исправлено»' });
    app.click('[data-inbox-resolve="8"][data-next="new"]');
    await app.waitFor(() => !app.$('#topbarProfileUnread').hidden, { message: 'возврат сообщения в новые снова включает точку' });
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('send: повторяются из очереди только сбои сети и сервера, постоянные отказы — нет', async () => {
  const F = require('../js/feedback.js');
  const reply = (status) => async () => ({ ok: status >= 200 && status < 300, status, json: async () => ({}) });
  const payload = { kind: 'bug', message: 'Проверка' };
  assert.equal(await F.send(payload, reply(200)), 'sent');
  assert.equal(await F.send(payload, reply(429)), 'limited');
  assert.equal(await F.send(payload, reply(400)), 'invalid');
  assert.equal(await F.send(payload, reply(413)), 'invalid');
  assert.equal(await F.send(payload, reply(403)), 'forbidden');
  assert.equal(await F.send(payload, reply(503)), 'offline');
  assert.equal(await F.send(payload, async () => { throw new TypeError('network'); }), 'offline');
});
