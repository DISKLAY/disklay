/* Две версии навигации в настоящем приложении (jsdom): кто какую видит,
   предложение для существующих установок, переключение, активные пункты и
   сохранность данных. Модуль без DOM — tests/navigation-rollout.test.js. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { bootApp } = require('./helpers/app-dom.cjs');

const KEY = 'medzo-navigation-v1';
const visible = (app, sel) => app.$$(sel).filter((el) => !el.hidden && !el.closest('[hidden]'));
const mobile = (app) => app.$$('[data-mobile-nav]').filter((a) => !a.hidden).map((a) => a.dataset.mobileNav);
const mobileActive = (app) => app.$('[data-mobile-nav][aria-current="page"]')?.dataset.mobileNav || null;
const primaryActive = (app) => app.$('[data-primary-route][aria-current="page"]')?.dataset.primaryRoute || null;
const state = (app) => JSON.parse(app.window.localStorage.getItem(KEY));
// Существующая установка: прогресс, избранное и история прежней версии.
const progress = { q1: { attempts: 2, correct: 1, wrong: 1, streak: 0, last: 'wrong', lastAt: 1700000000000 } };
const legacyData = () => ({
  'anatomy-colloquium-selected': '1',
  'anatomy-colloquium-v1': JSON.stringify({ progress, favorites: { q1: true, q2: true }, sessions: [{ id: 's1', mode: 'train', scope: 'smart', label: 'Все темы', date: 1700000000000, total: 2, correct: 1, accuracy: 50 }] }),
});
const userData = (app) => {
  const saved = JSON.parse(app.window.localStorage.getItem('anatomy-colloquium-v1'));
  return JSON.stringify({ progress: saved.progress, favorites: saved.favorites, sessions: saved.sessions, selected: app.window.localStorage.getItem('anatomy-colloquium-selected') });
};

test('существующая установка видит прежнюю навигацию и ненавязчивое предложение', async () => {
  const app = await bootApp({ navigation: 'auto', storage: legacyData() });
  try {
    assert.equal(app.document.documentElement.dataset.navigation, 'legacy');
    assert.ok(visible(app, '#anatomySidebar [data-sidebar-route="portfolio"]').length, 'прежнее меню на месте');
    assert.equal(app.$('#primarySidebar'), null, 'старая боковая реализация новой навигации удалена');
    assert.deepEqual(mobile(app), ['home', 'tests', 'theory', 'stats']);
    const prompt = app.$('#navigationPrompt');
    assert.equal(prompt.hidden, false);
    assert.match(prompt.textContent, /Попробуйте новую навигацию/);
    assert.deepEqual(app.$$('#navigationPrompt button:not(.nav-prompt__close)').map((b) => b.textContent), ['Попробовать', 'Оставить прежнюю']);
    assert.equal(app.$('[role="dialog"], dialog[open]'), null, 'не модальное окно');
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('отказ сохраняется: после перезагрузки прежняя навигация и без предложения', async () => {
  let app = await bootApp({ navigation: 'auto', storage: legacyData() });
  try {
    app.click('[data-nav-action="decline"]');
    assert.equal(app.$('#navigationPrompt').hidden, true);
    assert.equal(state(app).offer, 'declined');
    app = await app.reloaded();
    await app.settle();
    assert.equal(app.document.documentElement.dataset.navigation, 'legacy');
    assert.equal(app.$('#navigationPrompt').hidden, true);
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('«Попробовать» сразу включает новую навигацию, без перезагрузки; выбор переживает перезагрузку, данные целы', async () => {
  let app = await bootApp({ hash: '#/stats', navigation: 'auto', storage: legacyData() });
  try {
    const before = userData(app);
    app.click('[data-nav-action="try"]');
    await app.settle();
    assert.equal(app.reloadRequested, false);
    assert.equal(app.document.documentElement.dataset.navigation, 'new');
    assert.equal(app.$('#anatomySidebar').hidden, true);
    assert.deepEqual(visible(app, '#primaryNav a').map((a) => a.dataset.primaryRoute), ['dashboard', 'study', 'progress', 'community']);
    assert.deepEqual(mobile(app), ['home', 'study', 'progress', 'community'], 'внизу — те же четыре раздела, что в шапке');
    assert.equal(primaryActive(app), 'progress', 'статистика — в «Моём прогрессе»');
    assert.equal(app.$('#navigationPrompt').hidden, true);
    assert.equal(userData(app), before, 'прогресс, избранное, история и база не изменились');
    app = await app.reloaded();
    await app.settle();
    assert.equal(app.document.documentElement.dataset.navigation, 'new');
    assert.equal(userData(app), before);
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('новая установка сразу получает новую навигацию, без предложения', async () => {
  const app = await bootApp({ navigation: 'auto', seenTour: false, seenSettingsHint: false, seenGift: false, seenNewAppearance: false });
  try {
    assert.equal(app.document.documentElement.dataset.navigation, 'new');
    assert.equal(state(app).cohort, 'new');
    assert.deepEqual(mobile(app), ['home', 'study', 'progress', 'community']);
    assert.ok(!/Попробуйте новую навигацию/.test(app.text('#navigationPrompt')));
  } finally { app.close(); }
});

test('новая навигация: активный раздел на каждом экране, шапка и нижняя панель совпадают, профиль — значок в шапке', async () => {
  const app = await bootApp({ navigation: 'new' });
  try {
    const cases = [
      ['#/', 'dashboard', 'home'],
      ['#/tests', 'study', 'study'],
      ['#/train', 'study', 'study'],
      ['#/theory', 'study', 'study'],
      ['#/anatomy-tickets', 'study', 'study'],
      ['#/stats', 'progress', 'progress'],
      ['#/rating', 'community', 'community'],
      ['#/rewards', 'progress', 'progress'],
      ['#/portfolio', 'progress', 'progress'],
      ['#/teachers', 'community', 'community'],
      ['#/profile', null, null],
      ['#/settings', null, null],
    ];
    for (const [hash, primary, phone] of cases) {
      await app.go(hash);
      assert.equal(primaryActive(app), primary, hash);
      assert.equal(mobileActive(app), phone, hash);
      assert.equal(app.$$('[data-primary-route][aria-current="page"]').length, primary ? 1 : 0, hash + ': не больше одного активного пункта');
      assert.equal(app.$('#topbarProfile').getAttribute('aria-current'), primary ? null : 'page', hash + ': значок профиля');
    }
    await app.go('#/histology');
    await app.waitFor(() => app.$('.histo-home'), { message: 'главная гистологии' });
    assert.equal(primaryActive(app), 'dashboard', 'главная гистологии — «Главная»');
    assert.equal(mobileActive(app), 'home');
    assert.equal(app.$('[data-primary-route="dashboard"]').getAttribute('href'), '#/histology');
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('новая навигация: в боковом меню только предметы, под шапкой полный путь с бейджем базы, лента тренировки — одна кнопка назад', async () => {
  const app = await bootApp({ hash: '#/train', navigation: 'new' });
  try {
    assert.equal(app.$('#primaryNav').hidden, false, 'основная навигация в шапке');
    assert.equal(app.$('#primarySidebar'), null, 'второй копии навигации нет');
    const shown = (sel) => app.window.getComputedStyle(app.$(sel)).display !== 'none';
    assert.ok(shown('#courseSidebar'), 'боковое меню есть');
    assert.ok(shown('.subject-switch'), 'в нём выбор предмета');
    assert.equal(shown('#anatomySidebar'), false, 'разделов анатомии в боковом меню нет');
    assert.equal(shown('#histologySidebar'), false, 'разделов гистологии в боковом меню нет');
    assert.ok(shown('#contextSubject'), 'предмет в пути под шапкой виден');
    assert.ok(shown('#contextPage'), 'текущий раздел в пути виден');
    assert.ok(shown('#contextBase'), 'под шапкой — выбранная база');
    assert.match(app.$('#contextBase').textContent, /^Коллоквиум 1 · /);
    assert.equal(app.$('.anatomy-training-nav'), null, 'старая лента режимов удалена с экрана');
    assert.equal(app.$('.training-back-nav a').getAttribute('href'), '#/study');
    assert.match(app.text('.training-back-nav'), /Назад к учёбе/);
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('новая навигация учитывает предмет: из гистологии «Учёба» и «Прогресс» ведут в гистологию, в том числе с общих экранов', async () => {
  const app = await bootApp({ hash: '#/histology?section=atlas', navigation: 'new' });
  try {
    await app.waitFor(() => app.window.AT.views.histology && app.$('.histo-view'), { message: 'гистология' });
    const href = (key) => app.$(`[data-primary-route="${key}"]`).getAttribute('href');
    assert.equal(primaryActive(app), 'study');
    assert.equal(mobileActive(app), 'study');
    assert.match(href('study'), /histology/);
    assert.equal(href('progress'), '#/progress?subject=histology');
    assert.equal(app.window.getComputedStyle(app.$('#histologySidebar')).display, 'none', 'разделы гистологии — в «Учёбе», не в боковом меню');
    assert.equal(app.text('#contextPage'), 'Атлас', 'путь гистологии виден и без бейджа базы');
    assert.notEqual(app.window.getComputedStyle(app.$('#contextPage')).display, 'none', 'текущий раздел гистологии подсвечен в пути');
    await app.go('#/histology?section=errors');
    assert.equal(primaryActive(app), 'progress');
    await app.go('#/profile');
    assert.match(href('study'), /histology/, 'общий экран — предмет прежний');
    assert.equal(app.document.body.dataset.subject, 'histology');
    assert.equal(app.$('[data-histo-sidebar][aria-current="page"]'), null, 'на профиле раздел гистологии не отмечен');
    await app.go('#/');
    assert.doesNotMatch(href('study'), /histology/, 'главная — анатомия');
    assert.equal(app.document.body.dataset.subject, 'anatomy');
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('новая навигация: путь и подсветка на «Награды и оформление» ведут через «Мой прогресс»', async () => {
  const app = await bootApp({ hash: '#/rewards', navigation: 'new' });
  try {
    assert.equal(app.text('#contextPage'), 'Награды и оформление', 'полное название раздела в пути');
    assert.equal(app.text('#contextSubject'), 'Анатомия');
    assert.equal(primaryActive(app), 'progress', 'в шапке подсвечен «Мой прогресс»');
    assert.equal(mobileActive(app), 'progress', 'в нижней панели подсвечен «Прогресс»');
    await app.go('#/community');
    assert.equal(app.text('#contextPage'), 'Сообщество', 'путь также полон на «Сообществе»');
    assert.equal(primaryActive(app), 'community');
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('прежняя навигация не изменилась: разделы гистологии внизу, «Тренировка» и «Статистика»', async () => {
  const app = await bootApp({ hash: '#/histology?section=atlas' });
  try {
    await app.waitFor(() => app.$('.histo-view'), { message: 'гистология' });
    assert.deepEqual(mobile(app), ['setup', 'atlas', 'structures', 'theory']);
    await app.go('#/teachers');
    assert.deepEqual(mobile(app), ['home', 'tests', 'theory', 'stats']);
    assert.equal(app.document.body.dataset.subject, 'anatomy', 'в прежней навигации общие экраны — анатомия');
  } finally { app.close(); }
});

test('настройки: переключатель версии навигации, туда и обратно, без потери данных', async () => {
  const app = await bootApp({ hash: '#/settings', navigation: 'legacy', storage: legacyData() });
  try {
    const before = userData(app);
    const radio = (mode) => app.$(`[data-action="set-navigation"][data-navigation="${mode}"]`);
    assert.equal(radio('legacy').getAttribute('aria-checked'), 'true');
    app.click(radio('new'));
    await app.settle();
    assert.equal(app.document.documentElement.dataset.navigation, 'new');
    assert.equal(radio('new').getAttribute('aria-checked'), 'true');
    assert.equal(app.$('#topbarProfile').getAttribute('aria-current'), 'page', 'настройки — из профиля');
    app.click(radio('legacy'));
    await app.settle();
    assert.equal(app.document.documentElement.dataset.navigation, 'legacy');
    assert.equal(state(app).mode, 'legacy');
    assert.equal(userData(app), before);
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('ссылки на блоки настроек прокручивают к нужному блоку', async () => {
  const app = await bootApp({ hash: '#/settings?section=navigation', navigation: 'new' });
  try {
    for (const id of ['navigationSection', 'dataSection', 'feedbackSection', 'keySection', 'pwaInstallSection']) assert.ok(app.$('#' + id), id);
  } finally { app.close(); }
});

test('старые адреса и закладки работают в новой навигации', async () => {
  const app = await bootApp({ navigation: 'new' });
  try {
    const routes = ['#/tests', '#/train?scope=due', '#/exam', '#/portfolio', '#/stats?rating=1', '#/rewards', '#/settings?section=key', '#/profile',
      '#/theory?section=cards', '#/teachers', '#/anatomy-skills', '#/anatomy-tickets', '#/myology?section=questions', '#/cns-theory', '#/histology?section=structures'];
    for (const hash of routes) {
      await app.go(hash);
      await app.waitFor(() => !/Загружаем/.test(app.text('#app')), { message: hash });
      assert.ok(!/Такой страницы нет/.test(app.text('#app')), hash);
    }
    for (const [from, to] of [['#/mistakes', '#/train?scope=smart'], ['#/key', '#/settings?section=key'], ['#/dev', '#/admin'], ['#/anatomy-oral?section=tickets', '#/anatomy-tickets'], ['#/anatomy-oral?section=cards', '#/anatomy-oral?section=notes']]) {
      app.window.location.hash = from;
      await app.waitFor(() => app.window.location.hash === to, { message: from + ' → ' + to });
    }
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('внутри упражнения плашки нет', async () => {
  const app = await bootApp({ hash: '#/train', navigation: 'auto', storage: legacyData() });
  try {
    assert.equal(app.$('#navigationPrompt').hidden, false);
    app.click('[data-action="start-train"]');
    await app.waitFor(() => app.window.location.hash === '#/run', { message: 'тренировка' });
    await app.settle();
    assert.equal(app.$('#navigationPrompt').hidden, true);
  } finally { app.close(); }
});

test('«Главная» новой навигации: продолжение, повторение и последние прохождения на месте, вместо сетки режимов — входы в разделы', async () => {
  const sessions = [{ date: Date.now() - 3600000, mode: 'train', correct: 3, total: 5, accuracy: 60, label: 'Кости' }];
  const storage = { 'anatomy-colloquium-selected': '1', 'anatomy-colloquium-v1': JSON.stringify({ sessions }) };
  const app = await bootApp({ hash: '#/', navigation: 'new', storage });
  try {
    const links = app.$$('.dashboard-shortcuts a').map((a) => [a.dataset.shortcut, a.getAttribute('href')]);
    assert.deepEqual(links, [['study', '#/study'], ['progress', '#/progress'], ['community', '#/community']]);
    assert.equal(app.$('.view--dashboard .mode-grid'), null, 'сетка режимов — в «Учёбе»');
    assert.ok(app.$('.hero a[href="#/study"]'), 'главная ведёт в хаб «Учёба»');
    assert.match(app.text('.session-list'), /Кости/, 'последние прохождения остались');
    assert.equal(app.$('[data-primary-route][aria-current="page"]').dataset.primaryRoute, 'dashboard');
    assert.equal(app.$('[data-mobile-nav][aria-current="page"]').dataset.mobileNav, 'home');
    for (const [, href] of links) {
      await app.go(href);
      assert.ok(app.$$('[data-hub-card]').length >= 2, href);
    }
    await app.go('#/');
    // База показана в строке пути под шапкой; дубля в hero больше нет.
    assert.equal(app.$('.hero__base'), null);
    assert.match(app.text('#contextBase'), /Коллоквиум 1/);
    assert.equal(app.$('#contextBase').getAttribute('href'), '#/tests');
    await app.go('#/tests?next=home');
    assert.match(app.text('.banner--onboarding'), /вернётесь на главную/);
    app.click('[data-test-base="2"]');
    await app.waitFor(() => app.window.location.hash === '#/', { message: 'возврат на главную' });
    assert.equal(app.window.localStorage.getItem('anatomy-colloquium-selected'), '2', 'база сменилась (с перезагрузкой, как раньше)');
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('«Главная» прежней навигации не меняется', async () => {
  const app = await bootApp({ hash: '#/' });
  try {
    assert.equal(app.$('.dashboard-shortcuts'), null);
    assert.equal(app.$('.hero__base'), null, 'база — в строке пути, как раньше');
    assert.ok(app.$('.view--dashboard .mode-grid'));
  } finally { app.close(); }
});
