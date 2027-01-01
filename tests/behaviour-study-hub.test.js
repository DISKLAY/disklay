/* Раздел «Учёба» (js/views-hubs.js): по выбранной базе — только её форматы,
   все карточки ведут на существующие экраны; гистология — свои разделы. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { bootApp } = require('./helpers/app-dom.cjs');

const cards = (app) => app.$$('[data-hub-card]').map((a) => a.dataset.hubCard);
const hrefs = (app) => app.$$('a[data-hub-card]').map((a) => a.getAttribute('href'));

test('формат карточек совпадает с материалами каждой базы', async () => {
  const expected = {
    '1': ['tests', 'exam', 'skills', 'tickets-1', 'notes-1'],
    '2': ['tests', 'exam', 'skills', 'tickets-2', 'notes-2'],
    '3': ['tests', 'skills', 'notes-3'],
    '4': ['tests', 'skills', 'notes-4'],
    'credit-1': ['tests', 'exam', 'skills', 'tickets-1', 'tickets-2', 'notes-1', 'notes-2'],
    'credit-2': ['tests', 'skills', 'notes-3', 'notes-4'],
    '5': ['tests'],
  };
  for (const [base, list] of Object.entries(expected)) {
    const app = await bootApp({ hash: '#/study', navigation: 'new', storage: { 'anatomy-colloquium-selected': base } });
    try {
      const m = app.window.AT.baseMaterials();
      // Экзамен — только если он есть у базы; набор сверяем с AT.baseMaterials, а не с памятью теста.
      const want = list.filter((id) => id !== 'exam' || m.exam);
      if (m.exam && !want.includes('exam')) want.splice(1, 0, 'exam');
      assert.deepEqual(cards(app), want, 'база ' + base);
      assert.equal(m.ticketSets.length, want.filter((id) => id.startsWith('tickets-')).length, base + ': все наборы билетов');
      assert.match(app.text('.hub-base'), new RegExp(app.window.AT.colloquium.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
      assert.equal(app.$('.hub-base a').getAttribute('href'), '#/tests?next=study', 'смена базы — в «Базах» с возвратом в Учёбу');
      if (m.exam && app.window.AT.colloquium.kind === 'credit') assert.match(app.text('[data-hub-card="exam"]'), /Пробный зачёт/);
      assert.ok(app.$('.hub-section__note a[href="#/theory"]'), 'вся теория доступна');
      assert.deepEqual(app.errors, []);
    } finally { app.close(); }
  }
});

test('все ссылки «Учёбы» открывают существующие экраны, база не меняется', async () => {
  const app = await bootApp({ hash: '#/study', navigation: 'new', storage: { 'anatomy-colloquium-selected': 'credit-1' } });
  try {
    const list = hrefs(app).concat(app.$('.hub-base a').getAttribute('href'));
    assert.ok(list.length >= 7);
    for (const href of list) {
      await app.go(href);
      await app.waitFor(() => !/Загружаем/.test(app.text('#app')), { message: href });
      assert.ok(!/Такой страницы нет|Нет в выбранной базе/.test(app.text('#app')), href);
      assert.equal(app.$('[data-primary-route][aria-current="page"]').dataset.primaryRoute, 'study', href + ': подсвечена «Учёба»');
    }
    assert.equal(app.window.AT.colloquium.id, 'credit-1');
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('новичок без выбранной базы: «Выбрать базу» и тесты ведут сначала в «Базы»', async () => {
  const app = await bootApp({ hash: '#/study', navigation: 'new' });
  try {
    assert.match(app.text('.hub-base'), /База ещё не выбрана/);
    assert.equal(app.$('.hub-base a').getAttribute('href'), '#/tests?next=study');
    assert.equal(app.$('[data-hub-card="tests"]').getAttribute('href'), '#/tests?next=study');
  } finally { app.close(); }
});

test('выбор базы из «Учёбы» возвращает в хаб, а не запускает тесты', async () => {
  const app = await bootApp({ hash: '#/tests?next=study', navigation: 'new', storage: { 'anatomy-colloquium-selected': '1' } });
  try {
    assert.match(app.text('.banner--onboarding'), /вернётесь в раздел «Учёба»/);
    app.click('[data-test-base="1"]');
    await app.waitFor(() => app.window.location.hash === '#/study', { message: 'возврат в Учёбу' });
    assert.ok(app.$('[data-hub-card="tests"]'), 'открыт хаб, а не настройка теста');
    assert.equal(app.$('[data-primary-route][aria-current="page"]').dataset.primaryRoute, 'study');
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('предмет выбирается в боковом меню: гистология — свои разделы, анатомия не смешивается', async () => {
  const app = await bootApp({ hash: '#/study', navigation: 'new' });
  try {
    assert.equal(app.$('.hub-subjects'), null, 'переключателя предмета на странице нет');
    assert.equal(app.$('[data-subject-link="anatomy"]').getAttribute('aria-current'), 'page');
    app.click('[data-subject-link="histology"]');
    await app.waitFor(() => app.$('.histo-home'), { message: 'главная гистологии' });
    assert.equal(app.window.location.hash, '#/histology');
    assert.equal(app.$('[data-subject-link="histology"]').getAttribute('aria-current'), 'page');
    assert.equal(app.$('[data-primary-route="study"]').getAttribute('href'), '#/study?subject=histology');
    app.click('[data-primary-route="study"]');
    await app.waitFor(() => cards(app).includes('histo-atlas'), { message: 'Учёба гистологии' });
    assert.deepEqual(cards(app), ['histo-setup', 'histo-atlas', 'histo-structures', 'histo-theory']);
    assert.equal(app.document.body.dataset.subject, 'histology');
    assert.equal(app.$('#contextBase').hidden, true, 'база анатомии не показывается в гистологии');
    app.click('[data-hub-card="histo-atlas"]');
    await app.waitFor(() => app.$('.histo-atlas'), { message: 'атлас' });
    assert.equal(app.window.location.hash, '#/histology?section=atlas');
    assert.equal(app.$('.histology-back-nav a').getAttribute('href'), '#/study?subject=histology');
    assert.equal(app.$('[data-mobile-nav="study"]').getAttribute('aria-current'), 'page');
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('«Учёба» открывается по прямой ссылке и в прежней навигации', async () => {
  const app = await bootApp({ hash: '#/study' });
  try {
    assert.ok(cards(app).includes('tests'));
    assert.deepEqual(app.$$('[data-mobile-nav]').filter((a) => !a.hidden).map((a) => a.dataset.mobileNav), ['home', 'tests', 'theory', 'stats']);
  } finally { app.close(); }
});

test('главная гистологии в новой навигации — как главная анатомии; «Препараты» — компактная настройка', async () => {
  const app = await bootApp({ hash: '#/histology', navigation: 'new' });
  try {
    await app.waitFor(() => app.$('.histo-home'), { message: 'главная гистологии' });
    assert.match(app.text('.histo-home__hero h1'), /Гистология/);
    assert.ok(app.$('.histo-home .hero__aside'), 'кольцо освоения');
    assert.equal(app.$$('.histo-home .stat-grid .stat-card').length, 4);
    assert.deepEqual(app.$$('.histo-home .dashboard-shortcuts a').map((a) => [a.dataset.shortcut, a.getAttribute('href')]),
      [['study', '#/study?subject=histology'], ['progress', '#/progress?subject=histology'], ['community', '#/community']]);
    assert.equal(app.$('[data-histo="home-resume"]'), null, 'без незаконченного теста — без «Продолжить»');
    assert.equal(app.$('.histo-hero'), null, 'большой шапки стартового экрана нет');
    assert.equal(app.$('[data-primary-route][aria-current="page"]').dataset.primaryRoute, 'dashboard');
    assert.equal(app.$('[data-subject-link="histology"]').getAttribute('aria-current'), 'page');

    await app.go('#/histology?section=setup');
    await app.waitFor(() => app.$('.histo-view--compact'), { message: 'компактные «Препараты»' });
    assert.match(app.text('.histo-compact-head h1'), /Препараты/);
    assert.equal(app.$('.histo-hero'), null, 'без большой шапки');
    assert.equal(app.$('.histo-view--compact .stat-grid, .histo-view--compact .histo-stats'), null, 'числа — на главной гистологии');
    assert.ok(app.$('[data-histo="start"]'), 'настройка и запуск на месте');
    assert.equal(app.$('[data-primary-route][aria-current="page"]').dataset.primaryRoute, 'study');
    // Незаконченный тест продолжается прямо с главной.
    app.click('[data-histo="start"]');
    await app.waitFor(() => app.$('.histo-run-top'), { message: 'тест начат' });
    await app.go('#/histology');
    await app.waitFor(() => app.$('[data-histo="home-resume"]'), { message: '«Продолжить тест» на главной' });
    app.click('[data-histo="home-resume"]');
    await app.waitFor(() => app.window.location.hash === '#/histology?section=setup' && app.$('.histo-run-top'), { message: 'возврат в тест' });
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('прежняя навигация: корень гистологии — прежний стартовый экран, без главной и компактного вида', async () => {
  const app = await bootApp({ hash: '#/histology' });
  try {
    await app.waitFor(() => app.$('.histo-view'), { message: 'гистология' });
    assert.ok(app.$('.histo-hero'), 'прежняя шапка');
    assert.equal(app.$('.histo-home'), null);
    assert.equal(app.$('.histo-view--compact'), null);
  } finally { app.close(); }
});

test('разделы новой навигации в шапке — со значками; подпись отдельным элементом', async () => {
  const app = await bootApp({ hash: '#/', navigation: 'new' });
  try {
    const links = app.$$('#primaryNav [data-primary-route]');
    assert.equal(links.length, 4);
    for (const a of links) {
      assert.ok(a.querySelector('svg'), a.dataset.primaryRoute + ': значок');
      assert.ok(a.querySelector('.primary-nav__label'), a.dataset.primaryRoute + ': подпись');
    }
    assert.deepEqual(links.map((a) => a.querySelector('.primary-nav__label').textContent), ['Главная', 'Учёба', 'Мой прогресс', 'Сообщество']);
    assert.equal(app.$('#topbarProfile').getAttribute('href'), '#/profile');
  } finally { app.close(); }
});
