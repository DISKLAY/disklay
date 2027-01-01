/* «Мой прогресс» (js/views-hubs.js) и фильтр «Только избранные» в тестах:
   фильтр сочетается с режимами, пересчитывает количество, пустой результат
   объясняется, звёздочку можно снять прямо в тренировке. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { bootApp } = require('./helpers/app-dom.cjs');

const cards = (app) => app.$$('[data-hub-card]').map((a) => a.dataset.hubCard);
const favorites = { q1: true, q2: true, q3: true, q4: true, q5: true };
const storage = () => ({ 'anatomy-colloquium-selected': '1', 'anatomy-colloquium-v1': JSON.stringify({ favorites }) });
const available = (app) => app.text('[data-available]');

test('«Мой прогресс» анатомии: на сегодня, умная очередь с ошибками, статистика, награды, избранные — без страницы ошибок и портфеля', async () => {
  const app = await bootApp({ hash: '#/progress', navigation: 'new', storage: storage() });
  try {
    assert.deepEqual(cards(app), ['due', 'smart', 'favorites', 'stats', 'rewards']);
    assert.match(app.text('[data-hub-card="smart"]'), /ошиб/i, 'объяснено, что очередь учитывает ошибки');
    assert.match(app.text('[data-hub-card="favorites"]'), /5 вопросов в избранном/);
    assert.equal(app.$('[data-hub-card="favorites"]').getAttribute('href'), '#/train?topic=all&scope=all&favorites=1');
    assert.ok(!app.$$('a[data-hub-card]').some((a) => /portfolio|mistakes|section=errors/.test(a.getAttribute('href'))));
    assert.equal(app.$('[data-primary-route][aria-current="page"]').dataset.primaryRoute, 'progress');
    assert.equal(app.$('[data-mobile-nav][aria-current="page"]').dataset.mobileNav, 'progress');
    for (const href of app.$$('a[data-hub-card]').map((a) => a.getAttribute('href'))) {
      await app.go(href);
      await app.waitFor(() => !/Загружаем/.test(app.text('#app')), { message: href });
      assert.ok(!/Такой страницы нет/.test(app.text('#app')), href);
    }
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('карточка «Избранные» включает фильтр; тренировка — только по отмеченным; звёздочку можно снять в тренировке', async () => {
  const app = await bootApp({ hash: '#/progress', navigation: 'new', storage: storage() });
  try {
    app.click('[data-hub-card="favorites"]');
    await app.waitFor(() => app.$('[data-favorites-only]'), { message: 'настройка тестов' });
    assert.equal(app.$('[data-favorites-only]').checked, true);
    assert.equal(app.$('[data-scope="all"]').classList.contains('is-active'), true);
    assert.match(available(app), /Доступно по текущему фильтру: 5/);
    assert.equal(app.$('[data-scope="favorites"]'), null, 'отдельного режима «Избранные» нет');
    app.click('[data-action="start-train"]');
    await app.waitFor(() => app.window.location.hash === '#/run', { message: 'тренировка' });
    const session = app.window.AT.currentSession();
    assert.equal(session.ids.length, 5);
    assert.ok(session.ids.every((id) => favorites[id]));
    assert.match(session.label, /^Избранное · /);
    // Снять звёздочку прямо во время тренировки.
    const star = await app.waitFor(() => app.$('[data-action="toggle-favorite"]'), { message: 'звёздочка' });
    const qid = star.dataset.qid;
    assert.equal(star.getAttribute('aria-pressed'), 'true');
    app.click(star);
    assert.equal(app.window.AT.annotations.isFavorite(qid), false);
    assert.equal(star.getAttribute('aria-pressed'), 'false');
    assert.equal(app.window.AT.currentSession().ids.length, 5, 'тренировка продолжается');
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('фильтр с каждым режимом: количество пересчитывается, пустой результат объяснён, кнопка старта выключена', async () => {
  const app = await bootApp({ hash: '#/train?topic=all&scope=smart', navigation: 'new', storage: storage() });
  try {
    const total = Number(available(app).match(/\d+/)[0]);
    assert.ok(total > 5);
    app.click('[data-favorites-only]');
    await app.settle();
    assert.equal(app.$('[data-favorites-only]').checked, true);
    assert.match(available(app), /Доступно по текущему фильтру: 5/);
    assert.match(app.text('.favorites-filter'), /5 избранных в выбранных темах/);
    app.click('[data-scope="unseen"]');
    await app.settle();
    assert.match(available(app), /: 5$/, '«Новые» среди избранных — все пять ещё не открывались');
    app.click('[data-scope="due"]');
    await app.settle();
    assert.match(available(app), /Среди избранных нет вопросов для режима «На сегодня»/);
    assert.equal(app.$('[data-action="start-train"]').disabled, true);
    app.click('[data-favorites-only]');
    await app.settle();
    assert.equal(app.$('[data-favorites-only]').checked, false, 'фильтр выключается');
    assert.ok(!/Среди избранных/.test(app.text('#app')));
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('без избранного в выбранных темах — понятное сообщение', async () => {
  const app = await bootApp({ hash: '#/train?topic=all&scope=all&favorites=1', navigation: 'new' });
  try {
    assert.match(available(app), /В выбранных темах нет избранных вопросов/);
    assert.equal(app.$('[data-action="start-train"]').disabled, true);
  } finally { app.close(); }
});

test('ссылки задают фильтр явно: «На сегодня» после «Избранных» — по всем вопросам; старая ?scope=favorites работает', async () => {
  const app = await bootApp({ hash: '#/train?topic=all&scope=all&favorites=1', navigation: 'new', storage: storage() });
  try {
    assert.equal(app.$('[data-favorites-only]').checked, true);
    await app.go('#/train?scope=due');
    assert.equal(app.$('[data-favorites-only]').checked, false);
    await app.go('#/train?scope=favorites');
    assert.equal(app.$('[data-favorites-only]').checked, true, 'старая ссылка — избранные');
    assert.equal(app.$('[data-scope="all"]').classList.contains('is-active'), true, 'вперемешку, как прежний режим');
    assert.match(available(app), /: 5$/);
    await app.go('#/portfolio');
    assert.equal(app.$('a[href="#/train?scope=all&favorites=1"]').textContent, 'Тренировать избранное по темам');
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('«Мой прогресс» гистологии — её статистика и ошибки, данные анатомии не смешиваются', async () => {
  const app = await bootApp({ hash: '#/progress?subject=histology', navigation: 'new', storage: storage() });
  try {
    assert.deepEqual(cards(app), ['histo-stats', 'histo-errors', 'rewards']);
    assert.equal(app.document.body.dataset.subject, 'histology');
    assert.equal(app.$('[data-primary-route="progress"]').getAttribute('href'), '#/progress?subject=histology');
    app.click('[data-hub-card="histo-errors"]');
    await app.waitFor(() => app.$('.histo-view'), { message: 'ошибки гистологии' });
    assert.equal(app.window.location.hash, '#/histology?section=errors');
    assert.equal(app.$('[data-primary-route][aria-current="page"]').dataset.primaryRoute, 'progress');
    assert.equal(app.$('[data-histo-sidebar="errors"]').getAttribute('aria-current'), 'page');
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});
