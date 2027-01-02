/* Новое оформление «Шахматы»: красная точка у «Награды», на кнопке навигации и на карточке,
   пока раздел «Награды» не открыли; купившим или открывшим промокодом точки нет. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { bootApp } = require('./helpers/app-dom.cjs');

const KEY = 'medzo-new-appearance-v1';
const SHARED = 'anatomy-colloquium-rewards-shared-v1';
const AFTER_PROMO = new Date(2027, 0, 20).getTime(); // без новогоднего подарка
const sidebarDots = (app) => app.document.querySelectorAll('[data-sidebar-route="rewards"] .gift-dot').length;

test('кто не видел «Шахматы» — точка до первого визита в «Награды», на карточке — при этом визите', async () => {
  let app = await bootApp({ now: AFTER_PROMO, seenNewAppearance: false });
  try {
    assert.ok(sidebarDots(app) > 0, 'точка у «Награды»');
    assert.ok(app.$('#courseToggle .gift-dot'), 'точка на кнопке навигации (телефон)');
    assert.match(app.$('[data-sidebar-route="rewards"]').getAttribute('aria-label'), /новое: оформление «Шахматы»/);

    await app.go('#/rewards');
    const cards = [...app.document.querySelectorAll('.appearance-card--gift')];
    assert.equal(cards.length, 1, 'точка только на одной карточке');
    assert.match(cards[0].textContent, /Новое: Шахматы/);
    assert.ok(cards[0].querySelector('.gift-dot'));
    assert.equal(app.window.localStorage.getItem(KEY), 'chess');
    assert.equal(sidebarDots(app), 0, 'после визита точек в навигации нет');
    assert.equal(app.$('#courseToggle .gift-dot'), null);

    app = await app.reloaded();
    await app.go('#/rewards');
    assert.equal(app.$('.appearance-card--gift'), null, 'на следующий визит и на карточке точки нет');
    assert.deepEqual(app.errors, []);
  } finally {
    app.close();
  }
});

test('у кого «Шахматы» уже есть — точки нет; видевшим — тоже', async () => {
  let app = await bootApp({ now: AFTER_PROMO, seenNewAppearance: false, storage: { [SHARED]: { appearances: { chess: true }, walletSpent: 1500 } } });
  try {
    assert.equal(sidebarDots(app), 0);
    await app.go('#/rewards');
    assert.equal(app.$('.appearance-card--gift'), null);
  } finally {
    app.close();
  }
  app = await bootApp({ now: AFTER_PROMO });
  try {
    assert.equal(sidebarDots(app), 0, 'по умолчанию в тестах точку уже видели');
  } finally {
    app.close();
  }
});

test('в новой навигации точка у «Моего прогресса», а не на кнопке боковой панели', async () => {
  let app = await bootApp({ now: AFTER_PROMO, seenNewAppearance: false, navigation: 'new' });
  try {
    assert.ok(app.$('[data-primary-route="progress"] .gift-dot'), 'точка у «Мой прогресс» в шапке');
    assert.ok(app.$('[data-mobile-nav="progress"] .gift-dot'), 'точка у «Прогресса» в нижней панели');
    assert.match(app.$('[data-primary-route="progress"]').getAttribute('aria-label'), /новое: оформление «Шахматы»/);
    assert.equal(app.$('#courseToggle .gift-dot'), null, 'на кнопке выбора предмета точки нет');
    assert.equal(sidebarDots(app), 0, 'в скрытой легаси-навигации точек нет');

    await app.go('#/rewards');
    assert.equal(app.$('[data-primary-route="progress"] .gift-dot'), null, 'после визита в «Награды» точка убрана');
    assert.equal(app.$('[data-mobile-nav="progress"] .gift-dot'), null);
    assert.deepEqual(app.errors, []);
  } finally {
    app.close();
  }
});

test('браузерный аудит помечает новинку увиденной', () => {
  const audit = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'audit-browser.cjs'), 'utf8');
  assert.match(audit, /localStorage\.setItem\('medzo-new-appearance-v1', 'chess'\)/);
});
