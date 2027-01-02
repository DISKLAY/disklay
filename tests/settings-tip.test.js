/* Красная точка у кнопки настроек и разовая подсказка «Настройте Medzo под себя».
   Флаг живёт только в этом браузере: после первого открытия настроек ни точки,
   ни подсказки больше нет. */
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../js/study-snapshot.js');
const { bootApp } = require('./helpers/app-dom.cjs');

const KEY = 'medzo-settings-tip-v1';
const HINT_WAIT = 1500; // подсказка появляется через 1,2 с на главной
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const dot = (app) => app.$('.topbar-settings .settings-dot');
const label = (app) => app.$('.topbar-settings').getAttribute('aria-label');

test('новичок: точка у настроек и подсказка; «Позже» — подсказка больше не появляется, точка остаётся', async () => {
  let app = await bootApp({ seenSettingsHint: false });
  try {
    assert.ok(dot(app), 'красная точка у кнопки настроек');
    assert.equal(dot(app).getAttribute('aria-hidden'), 'true');
    assert.match(label(app), /^Открыть настройки \(новое: настройте Medzo под себя\)$/);

    await app.waitFor(() => app.$('.settings-hint'), { message: 'подсказка' });
    assert.match(app.text('.settings-hint'), /Настройте Medzo под себя/);
    assert.equal(app.$('[data-settings-hint="open"]').textContent, 'Открыть настройки');
    assert.equal(app.$('[data-settings-hint="open"]').getAttribute('href'), '#/settings');
    assert.notEqual(app.window.document.activeElement.closest('.settings-hint'), app.$('.settings-hint'), 'фокус не перехватывается');
    assert.equal(app.window.localStorage.getItem(KEY), 'hint');

    app.click('[data-settings-hint="later"]');
    assert.equal(app.$('.settings-hint'), null);
    assert.ok(dot(app), 'точка остаётся до первого открытия настроек');

    app = await app.reloaded();
    await pause(HINT_WAIT);
    assert.equal(app.$('.settings-hint'), null, 'подсказка разовая');
    assert.ok(dot(app));
    assert.deepEqual(app.errors, []);
  } finally {
    app.close();
  }
});

test('после открытия настроек точка и подсказка больше не появляются', async () => {
  let app = await bootApp({ seenSettingsHint: false });
  try {
    await app.go('#/settings');
    assert.equal(dot(app), null);
    assert.equal(label(app), 'Открыть настройки');
    assert.equal(app.window.localStorage.getItem(KEY), 'opened');

    await app.go('#/');
    await pause(HINT_WAIT);
    assert.equal(app.$('.settings-hint'), null);
    assert.equal(dot(app), null);

    app = await app.reloaded();
    await pause(HINT_WAIT);
    assert.equal(app.$('.settings-hint'), null);
    assert.equal(dot(app), null);
    assert.deepEqual(app.errors, []);
  } finally {
    app.close();
  }
});

test('кнопка «Открыть настройки» в подсказке ведёт в настройки и убирает точку', async () => {
  const app = await bootApp({ hash: '#/histology', seenSettingsHint: false });
  try {
    await app.waitFor(() => app.$('.settings-hint'), { message: 'подсказка на главной гистологии' });
    app.click('[data-settings-hint="open"]');
    await app.waitFor(() => app.window.location.hash === '#/settings' && app.$('#app .view') && !dot(app), { message: 'переход в настройки' });
    assert.equal(app.$('.settings-hint'), null);
    assert.equal(dot(app), null);
    assert.equal(app.window.localStorage.getItem(KEY), 'opened');
  } finally {
    app.close();
  }
});

test('в новой навигации точка у «Настроек» в меню профиля и убирается после открытия настроек', async () => {
  const app = await bootApp({ navigation: 'new', seenSettingsHint: false });
  try {
    const menuLink = () => app.$('#topbarProfileMenu a[href="#/settings"]');
    const menuDot = () => menuLink() && menuLink().querySelector('.settings-dot');
    assert.ok(menuDot(), 'красная точка у «Настроек» в меню профиля');
    assert.match(menuLink().getAttribute('aria-label'), /новое: настройте Medzo под себя/);
    // Мобильный путь: аватар открывает профиль, а не desktop-выпадающее меню.
    await app.go('#/profile');
    const profileSettings = () => app.$('#app [data-hub-card][href="#/settings"]');
    assert.ok(profileSettings(), 'в профиле есть карточка настроек');
    assert.ok(profileSettings().querySelector('.settings-dot'), 'точка дублируется на доступной мобильной карточке');
    await app.go('#/settings');
    assert.equal(menuDot(), null, 'после открытия настроек точка убрана');
    assert.equal(profileSettings(), null, 'карточка профиля размонтирована на странице настроек');
    assert.deepEqual(app.errors, []);
  } finally {
    app.close();
  }
});

test('подсказки нет во время экскурсии и сразу после неё; точка видна', async () => {
  const app = await bootApp({ seenTour: false, seenSettingsHint: false });
  try {
    await app.waitFor(() => app.$('dialog.tour[open]'), { message: 'экскурсия' });
    await pause(HINT_WAIT);
    assert.equal(app.$('.settings-hint'), null, 'не поверх экскурсии');
    assert.ok(dot(app));

    app.click('[data-tour-skip]');
    await app.go('#/tests');
    await app.go('#/');
    await pause(HINT_WAIT);
    assert.equal(app.$('.settings-hint'), null, 'не в тот же заход, что и экскурсия');
    assert.equal(app.window.localStorage.getItem(KEY), null, 'показ подсказки не израсходован');
  } finally {
    app.close();
  }
});

test('подсказки нет поверх другого окна и вне главной', async () => {
  const app = await bootApp({ seenSettingsHint: false });
  try {
    const answer = app.window.AT.ui.confirmDialog({ title: 'Другое окно' });
    await pause(HINT_WAIT);
    assert.equal(app.$('.settings-hint'), null, 'не поверх окна');
    app.click('.modal [data-modal="cancel"]');
    assert.equal(await answer, false);
    await app.settle(80);

    await app.go('#/tests');
    await pause(HINT_WAIT);
    assert.equal(app.$('.settings-hint'), null, 'только на главной');
    assert.equal(app.window.localStorage.getItem(KEY), null);

    await app.go('#/');
    await app.waitFor(() => app.$('.settings-hint'), { message: 'подсказка на главной' });
    await app.go('#/tests');
    assert.equal(app.$('.settings-hint'), null, 'уходит при переходе с главной');
  } finally {
    app.close();
  }
});

test('флаг настроек не входит в облачную копию', () => {
  const data = { [KEY]: 'opened' };
  const store = { getItem: (k) => (Object.hasOwn(data, k) ? data[k] : null), setItem: (k, v) => { data[k] = String(v); }, removeItem: (k) => { delete data[k]; } };
  assert.equal(Object.hasOwn(S.capture(store).records, KEY), false);
  S.apply(store, { schema: 2, records: {} });
  assert.equal(data[KEY], 'opened');
});


test('новые отзывы администратора доступны из мобильного профиля и отмечены на обоих переходах', async () => {
  const app = await bootApp({ navigation: 'new' });
  try {
    // Имитируем уже подтверждённые права администратора без сетевых вызовов.
    app.window.MedzoStudySync.isDev = () => true;
    app.window.dispatchEvent(new app.window.Event('medzo-admin-access'));
    await app.go('#/profile');
    const inboxCard = () => app.$('#app [data-hub-card="admin-feedback"]');
    assert.ok(inboxCard(), 'администратор видит входящие отзывы в профиле');
    assert.equal(inboxCard().getAttribute('href'), '#/admin?section=feedback');

    app.window.dispatchEvent(new app.window.CustomEvent('medzo-feedback-unread', { detail: { unread: true } }));
    assert.ok(app.$('#topbarProfileUnread') && !app.$('#topbarProfileUnread').hidden, 'точка остаётся на аватаре');
    assert.ok(inboxCard().querySelector('.settings-dot'), 'точка ведёт к карточке входящих отзывов на мобильном');
    const menuInbox = app.$('#topbarProfileMenu [data-profile-admin-feedback]');
    assert.ok(menuInbox.querySelector('.settings-dot'), 'точка есть и у desktop-пункта меню');

    await app.go('#/admin?section=feedback');
    app.window.dispatchEvent(new app.window.CustomEvent('medzo-feedback-unread', { detail: { unread: false } }));
    assert.equal(app.$('#topbarProfileUnread').hidden, true, 'точка аватара снимается при отсутствии новых сообщений');
    assert.deepEqual(app.errors, []);
  } finally {
    app.close();
  }
});
