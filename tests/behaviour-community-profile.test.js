/* «Сообщество» и «Профиль» новой навигации: только существующие разделы и
   обычная форма обратной связи; честное описание того, что видят другие. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { bootApp } = require('./helpers/app-dom.cjs');

const cards = (app) => app.$$('[data-hub-card]').map((a) => a.dataset.hubCard);

test('«Сообщество»: отзывы, рейтинг и обратная связь; добровольность и приватность описаны без лишних обещаний', async () => {
  const app = await bootApp({ hash: '#/community', navigation: 'new' });
  try {
    assert.deepEqual(cards(app), ['teachers', 'rating', 'feedback']);
    assert.equal(app.$('[data-primary-route][aria-current="page"]').dataset.primaryRoute, 'community');
    assert.equal(app.$('[data-mobile-nav][aria-current="page"]').dataset.mobileNav, 'community', 'на телефоне — свой пункт нижней панели');
    const privacy = app.text('.hub-privacy');
    assert.match(privacy, /только если вы сами решили участвовать/);
    assert.match(privacy, /видит только автор Medzo/);
    assert.doesNotMatch(app.text('#app'), /аноним/i, 'анонимность не обещается');
    // Обратная связь — та же форма, что в настройках и подвале.
    app.click('[data-hub-card="feedback"]');
    await app.waitFor(() => app.$('.feedback-modal form'), { message: 'форма обратной связи' });
    app.click('.feedback-modal [data-feedback-close]');
    await app.go('#/rating');
    assert.ok(app.$('[data-leaderboard]'), 'рейтинг на отдельной странице');
    await app.go('#/stats');
    assert.equal(app.$('[data-leaderboard]'), null, 'личная статистика не содержит общего рейтинга');
    await app.go('#/stats?rating=1');
    assert.equal(app.window.location.hash, '#/rating', 'старые ссылки рейтинга перенаправляются');
    await app.go('#/community');
    app.click('[data-hub-card="teachers"]');
    await app.waitFor(() => app.$('.tr-view'), { message: 'отзывы' });
    assert.equal(app.$('[data-primary-route][aria-current="page"]').dataset.primaryRoute, 'community');
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('«Профиль» в новой навигации: вход и синхронизация, настройки, данные, сообщество, обратная связь', async () => {
  const app = await bootApp({ hash: '#/profile', navigation: 'new' });
  try {
    assert.ok(app.$('#studySync'), 'вход и синхронизация на месте');
    assert.deepEqual(cards(app), ['settings', 'data', 'community', 'feedback']);
    assert.ok(app.$('a[href="#/settings?section=navigation"]'), 'путь к прежней навигации');
    app.click('[data-hub-card="data"]');
    await app.waitFor(() => app.$('#dataSection'), { message: 'данные в настройках' });
    assert.equal(app.window.location.hash, '#/settings?section=data');
    assert.equal(app.$('[data-primary-route][aria-current="page"]'), null, 'профиля нет среди разделов');
    assert.equal(app.$('#topbarProfile').getAttribute('aria-current'), 'page', 'подсвечен значок профиля в шапке');
    await app.go('#/profile');
    app.click('[data-hub-card="community"]');
    await app.waitFor(() => app.window.location.hash === '#/community' && cards(app).includes('rating'), { message: 'сообщество' });
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('в прежней навигации профиль не меняется', async () => {
  const app = await bootApp({ hash: '#/profile' });
  try {
    assert.ok(app.$('#studySync'));
    assert.deepEqual(cards(app), []);
  } finally { app.close(); }
});
