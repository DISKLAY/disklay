/* Новогодняя акция: оформление «Новый год» бесплатно всем до конца 15 января 2027.
   Подарок сообщается всплывающим окном после входа и точкой у «Награды», пока
   раздел не открыли; подарок не теряется при синхронизации. */
const test = require('node:test');
const assert = require('node:assert/strict');
const J = require('../js/study-merge.js');
const { bootApp } = require('./helpers/app-dom.cjs');

const GIFT = 'medzo-newyear-gift-v1';
const SHARED = 'anatomy-colloquium-rewards-shared-v1';
const PROMO = new Date(2026, 11, 20, 12).getTime();
const LAST_MINUTE = new Date(2027, 0, 15, 23, 59).getTime();
const AFTER = new Date(2027, 0, 16).getTime();
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const shared = (app) => JSON.parse(app.window.localStorage.getItem(SHARED) || '{}');
const sidebarDots = (app) => app.document.querySelectorAll('[data-sidebar-route="rewards"] .gift-dot').length;
const modal = (app) => app.$('.modal .modal__card');

test('во время акции подарок выдаётся бесплатно, окно «Применить» включает оформление', async () => {
  const app = await bootApp({ now: PROMO, seenGift: false });
  try {
    assert.equal(shared(app).appearances.newyear, true);
    assert.equal(shared(app).walletSpent || 0, 0, 'кошелёк не списан');
    assert.equal(app.window.AT.game.walletBalance(), 0);
    assert.ok(sidebarDots(app) > 0, 'точка у «Награды»');
    assert.ok(app.$('#courseToggle .gift-dot'), 'точка на кнопке навигации (телефон)');
    assert.match(app.$('[data-sidebar-route="rewards"]').getAttribute('aria-label'), /подарок «Новый год»/);

    await app.waitFor(() => modal(app), { message: 'окно подарка' });
    assert.match(app.text('.modal__card'), /Подарок: оформление «Новый год»/);
    assert.match(app.text('.modal__card'), /бесплатно.*до 15 января/s);
    assert.equal(app.window.localStorage.getItem(GIFT), 'shown');
    app.click('.modal [data-modal="ok"]');
    await app.waitFor(() => app.document.documentElement.getAttribute('data-accent') === 'newyear', { message: 'оформление применено' });
    assert.equal(shared(app).appearance, 'newyear');
    assert.ok(sidebarDots(app) > 0, 'точка до первого визита в «Награды»');

    await app.go('#/rewards');
    const card = app.$('.appearance-card--gift');
    assert.ok(card && card.querySelector('.gift-dot'), 'точка на карточке при первом визите');
    assert.match(card.textContent, /Новый год/);
    assert.equal(app.window.localStorage.getItem(GIFT), 'seen');
    assert.equal(sidebarDots(app), 0, 'после визита точек нет');
    assert.equal(app.$('#courseToggle .gift-dot'), null);
    assert.deepEqual(app.errors, []);
  } finally {
    app.close();
  }
});

test('«Позже»: окно разовое, оформление не меняется, подпись «Подарок» на карточке', async () => {
  let app = await bootApp({ now: LAST_MINUTE, seenGift: false });
  try {
    await app.waitFor(() => modal(app), { message: 'окно подарка' });
    app.click('.modal [data-modal="cancel"]');
    await pause(250);
    assert.equal(shared(app).appearance || 'default', 'default');
    assert.equal(app.document.documentElement.getAttribute('data-accent'), 'default');

    app = await app.reloaded();
    await pause(900);
    assert.equal(modal(app), null, 'окно больше не показывается');
    assert.ok(sidebarDots(app) > 0);

    await app.go('#/rewards');
    assert.match(app.$('.appearance-card--gift').textContent, /Подарок · навсегда/);
    assert.match(app.$('.appearance-card--gift [data-action="select-appearance"]').textContent, /Применить/);
    assert.deepEqual(app.errors, []);
  } finally {
    app.close();
  }
});

test('у кого оформление уже куплено — ни окна, ни точки; после акции подарка нет', async () => {
  let app = await bootApp({ now: PROMO, seenGift: false, storage: { [SHARED]: { appearances: { newyear: true }, walletSpent: 1500 } } });
  try {
    await pause(900);
    assert.equal(modal(app), null);
    assert.equal(sidebarDots(app), 0);
    assert.equal(app.window.localStorage.getItem(GIFT), null);
    assert.equal(shared(app).walletSpent, 1500);
  } finally {
    app.close();
  }
  app = await bootApp({ now: AFTER, seenGift: false });
  try {
    await pause(900);
    assert.equal(modal(app), null);
    assert.equal(sidebarDots(app), 0);
    assert.notEqual(shared(app).appearances?.newyear, true, 'после 15 января не выдаётся');
    assert.equal(app.window.AT.game.newYearGiftActive(), false);
    assert.deepEqual(app.errors, []);
  } finally {
    app.close();
  }
});

test('синхронизация не теряет подарок, даже если кошелёк берётся из облака', () => {
  const local = { schema: 2, records: {
    'anatomy-colloquium-v1': { game: { coins: 10, rating: 5 } },
    [SHARED]: { appearances: { newyear: true }, walletSpent: 0, appearance: 'newyear' },
  } };
  const remote = { schema: 2, records: {
    'anatomy-colloquium-v1': { game: { coins: 900, rating: 300 } },
    [SHARED]: { appearances: { ocean: true }, walletSpent: 500, appearance: 'ocean' },
  } };
  const { snapshot, summary } = J.merge(local, remote);
  assert.equal(summary.wallet, 'remote');
  assert.deepEqual(snapshot.records[SHARED].appearances, { ocean: true, newyear: true });
  assert.equal(snapshot.records[SHARED].walletSpent, 500, 'списания не меняются');
  assert.equal(snapshot.records[SHARED].appearance, 'newyear', 'выбранное на устройстве оформление остаётся');
});
