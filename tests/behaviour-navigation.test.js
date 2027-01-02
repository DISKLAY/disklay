/* Behavioural tests: the real app in jsdom (tests/helpers/app-dom.cjs).
   They check what the user sees after navigating, not how the source looks. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { bootApp } = require('./helpers/app-dom.cjs');

const strip = (app) => app.$$('.anatomy-training-nav a').map((a) => a.textContent);
const current = (app, selector) => app.$$(selector + '[aria-current="page"]').map((a) => a.getAttribute('data-sidebar-route') || a.textContent);

test('выбор базы в «Базах» сохраняется, ведёт к тестам и меняет ленту тренировки', async () => {
  let app = await bootApp({ hash: '#/tests' });
  try {
    assert.deepEqual(strip(app), ['Базы', 'Тесты', 'Экзамен', 'Навыки', 'Билеты']);
    app.click('[data-test-base="2"]');
    // Другой банк вопросов подключается перезагрузкой страницы.
    await app.waitFor(() => app.reloadRequested, { message: 'перезагрузка' });
    assert.equal(app.window.localStorage.getItem('anatomy-colloquium-selected'), '2');
    assert.equal(app.window.location.hash, '#/train');
    app = await app.reloaded();
    await app.waitFor(() => app.$('[data-topic-picker]'), { message: 'экран тестов' });
    assert.equal(app.window.AT.colloquium.id, '2');
    // У миологии есть экзамен (формат тестирующей системы) и свои билеты.
    assert.deepEqual(strip(app), ['Базы', 'Тесты', 'Экзамен', 'Навыки', 'Билеты']);
    assert.equal(app.$$('.anatomy-training-nav a').find((a) => a.textContent === 'Билеты').getAttribute('href'), '#/myology-tickets');
    assert.deepEqual(current(app, '.anatomy-training-nav a'), ['Тесты']);
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('билеты — только тренировка: лента «Билеты», в «Теории» их нет, старые ссылки ведут в тренировку', async () => {
  const app = await bootApp({ hash: '#/tests' });
  try {
    app.click(app.$$('.anatomy-training-nav a').find((a) => a.textContent === 'Билеты'));
    await app.waitFor(() => app.$('.mt-grid'), { message: 'экран билетов' });
    assert.equal(app.window.location.hash, '#/anatomy-tickets');
    assert.deepEqual(current(app, '.anatomy-training-nav a'), ['Билеты'], 'лента на месте, «Билеты» отмечены');
    assert.deepEqual(current(app, '#anatomySidebar [data-sidebar-route]'), ['tests']);

    await app.go('#/theory?section=cards');
    assert.ok(!app.$$('.theory-card').some((a) => /Билеты/.test(a.textContent)), 'в теории нет билетов');
    assert.ok(!app.$$('.theory-tabs a').some((a) => /билеты/i.test(a.textContent)));
    // Карточек 1 коллоквиума нет и в прежней навигации: ни вкладки, ни экрана.
    assert.ok(!app.$$('.theory-tabs a').some((a) => /Карточки/.test(a.textContent)), 'вкладки «Карточки» нет');
    app.window.location.hash = '#/anatomy-oral?section=cards';
    await app.waitFor(() => app.window.location.hash === '#/anatomy-oral?section=notes', { message: 'карточки → конспект' });
    await app.waitFor(() => app.$('.oral-view'), { message: 'конспект 1 коллоквиума' });
    assert.equal(app.$('.oral-card, [data-card-rate]'), null, 'экрана карточек нет');
    // Старые адреса билетов 1 коллоквиума — в новый раздел тренировки.
    await app.go('#/anatomy-oral?section=tickets&from=theory');
    await app.waitFor(() => app.window.location.hash === '#/anatomy-tickets' && app.$('.mt-grid'), { message: 'редирект' });
    assert.deepEqual(current(app, '.anatomy-training-nav a'), ['Билеты']);
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('билеты чужой базы не открываются, а объясняют, где они есть', async () => {
  const app = await bootApp({ hash: '#/myology-tickets', storage: { 'anatomy-colloquium-selected': '1' } });
  try {
    assert.match(app.text('#app'), /Билетов 2 коллоквиума нет в базе/);
    assert.ok(app.$('#app a[href="#/tests"]'));
    await app.go('#/anatomy-tickets');
    await app.waitFor(() => app.$('.mt-grid'), { message: 'свои билеты открываются' });
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('«Теория» показывает все материалы при любой выбранной базе', async () => {
  const seen = {};
  for (const base of ['1', '2', 'credit-1', '7']) {
    const app = await bootApp({ hash: '#/theory', storage: { 'anatomy-colloquium-selected': base } });
    try {
      seen[base] = {};
      for (const tab of ['notes', 'skills']) {
        await app.go('#/theory?section=' + tab);
        seen[base][tab] = app.$$('.theory-card').map((a) => a.getAttribute('href'));
      }
      assert.deepEqual(app.errors, []);
    } finally { app.close(); }
  }
  assert.equal(seen['1'].notes.length, 4);
  assert.ok(seen['1'].notes.includes('#/splanch-theory'), 'конспект спланхнологии (3 коллоквиум)');
  assert.ok(seen['1'].notes.includes('#/cns-theory'), 'конспект ЦНС (4 коллоквиум)');
  assert.equal(seen['1'].skills.length, 4);
  for (const base of ['2', 'credit-1', '7']) assert.deepEqual(seen[base], seen['1'], 'база ' + base);
});

test('навыки тренировки зависят от базы, навыки из «Теории» открываются всегда', async () => {
  const app = await bootApp({ hash: '#/anatomy-skills', storage: { 'anatomy-colloquium-selected': '7' } });
  try {
    assert.match(app.text('#app'), /Практических навыков нет в базе/);
    assert.ok(app.$('#app a[href="#/theory?section=skills"]'), 'есть путь к навыкам в теории');
    assert.ok(!app.$$('.anatomy-training-nav a').some((a) => a.textContent === 'Навыки'), 'у базы без навыков нет вкладки');
    await app.go('#/anatomy-skills?colloquium=2&from=theory');
    await app.waitFor(() => app.$('[data-ps="start"], .ps-builder, .myo-view'), { message: 'навыки миологии' });
    assert.doesNotMatch(app.text('#app'), /нет в базе/);
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('старая ссылка #/key ведёт в настройки ключа', async () => {
  const app = await bootApp({ hash: '#/key' });
  try {
    await app.waitFor(() => app.window.location.hash === '#/settings?section=key', { message: 'редирект' });
    await app.waitFor(() => app.$('.key-item'), { message: 'ключ в настройках' });
    assert.equal(app.$$('#anatomySidebar [data-sidebar-route].is-active').length, 0);
  } finally { app.close(); }
});

test('пользовательские настройки общие для всех баз, а статистика называется статистикой', async () => {
  let app = await bootApp({ hash: '#/settings', navigation: 'new' });
  try {
    const strict = app.$('[data-setting="strict"]');
    assert.equal(strict.checked, true);
    strict.checked = false;
    strict.dispatchEvent(new app.window.Event('change', { bubbles: true }));
    assert.equal(app.window.AT.getState().settings.strict, false);
    const global = JSON.parse(app.window.localStorage.getItem('medzo-global-settings-v1'));
    assert.equal(global.strict, false, 'настройка записана в глобальное хранилище');
    const bank = JSON.parse(app.window.localStorage.getItem('anatomy-colloquium-v1'));
    assert.equal(Object.prototype.hasOwnProperty.call(bank, 'settings'), false, 'настройки не дублируются в базе');

    app.window.localStorage.setItem('anatomy-colloquium-selected', '2');
    const next = await app.reloaded();
    app = next;
    assert.equal(app.window.AT.colloquium.id, '2');
    assert.equal(app.window.AT.getState().settings.strict, false, 'выбор другой базы не сбрасывает предпочтение');
    assert.match(app.text('#app'), /Сбросить статистику/);
    await app.go('#/stats');
    assert.match(app.text('#app'), /Сбросить статистику/);
    assert.doesNotMatch(app.text('#app'), /Сбросить весь прогресс/);
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('на телефоне чтение конспекта — фокус-режим с выходом в «Теорию»', async () => {
  const app = await bootApp({ hash: '#/theory?section=notes', phone: true });
  try {
    await app.go('#/anatomy-oral?section=notes');
    await app.waitFor(() => app.$('#focusExit'), { message: 'кнопка выхода' });
    assert.ok(app.document.documentElement.classList.contains('focus-mode'));
    app.click('#focusExit');
    await app.waitFor(() => app.window.location.hash.startsWith('#/theory'), { message: 'выход в теорию' });
    await app.settle();
    assert.equal(app.document.documentElement.classList.contains('focus-mode'), false);
    assert.equal(app.$('#focusExit'), null);
  } finally { app.close(); }
});

test('нижняя панель анатомии: «Статистика» вместо «Ошибок», ошибки — в ленте тренировки', async () => {
  const app = await bootApp({ hash: '#/', phone: true });
  try {
    const items = () => app.$$('.mobile-nav a').filter((a) => !a.hidden).map((a) => [a.dataset.mobileNav, a.textContent, a.getAttribute('href')]);
    assert.deepEqual(items(), [['home', 'Главная', '#/'], ['tests', 'Тренировка', '#/tests'], ['theory', 'Теория', '#/theory'], ['stats', 'Статистика', '#/stats']]);
    app.click('[data-mobile-nav="stats"]');
    await app.waitFor(() => app.window.location.hash === '#/stats' && app.$('.mobile-nav [aria-current="page"]')?.dataset.mobileNav === 'stats', { message: '«Статистика» открыта и отмечена' });
    assert.match(app.text('#app'), /Статистика/);
    // Вкладки «Ошибки» нет: ошибки отрабатываются в «Тестах», отмечена «Тренировка».
    await app.go('#/train?scope=smart');
    assert.ok(!strip(app).includes('Ошибки'));
    assert.equal(app.$('.mobile-nav [aria-current="page"]').dataset.mobileNav, 'tests');
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('логотип и «MEDZO» из любого раздела ведут на главную анатомии', async () => {
  const session = JSON.stringify({ userId: '777', session: 'dev.token', expiresAt: Math.floor(Date.now() / 1000) + 3600, dev: true });
  const app = await bootApp({
    hash: '#/histology?section=atlas',
    storage: { 'medzo-study-sync-session-v1': session },
    functions: {
      'medzo-study-sync': (body) => (body.action === 'get' ? { revision: 0, snapshot: { schema: 1, records: {} } }
        : body.action === 'dev-stats' ? { overview: {}, leaders: [], allRatings: [] }
          : body.action === 'histology-get' ? { overrides: {} } : { ok: true }),
    },
  });
  try {
    const brand = app.$('#subjectBrand');
    for (const from of ['#/histology?section=atlas', '#/admin']) {
      if (app.window.location.hash !== from) await app.go(from);
      await app.waitFor(() => app.document.body.dataset.subject === (from === '#/admin' ? 'admin' : 'histology'), { message: 'раздел ' + from });
      assert.equal(brand.getAttribute('href'), '#/', from + ': ссылка логотипа');
      assert.equal(brand.getAttribute('aria-label'), 'Medzo — на главную');
      app.click('#subjectBrand');
      await app.waitFor(() => app.window.location.hash === '#/' && app.document.body.dataset.subject === 'anatomy', { message: 'главная после клика из ' + from });
    }
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('строка пути: бейдж выбранной базы ведёт в «Базы», в гистологии и админке его нет', async () => {
  const session = JSON.stringify({ userId: '777', session: 'dev.token', expiresAt: Math.floor(Date.now() / 1000) + 3600, dev: true });
  const app = await bootApp({
    hash: '#/',
    storage: { 'anatomy-colloquium-selected': '2', 'medzo-study-sync-session-v1': session },
    functions: {
      'medzo-study-sync': (body) => (body.action === 'get' ? { revision: 0, snapshot: { schema: 1, records: {} } }
        : body.action === 'dev-stats' ? { overview: {}, leaders: [], allRatings: [] }
          : body.action === 'histology-get' ? { overrides: {} } : { ok: true }),
    },
  });
  try {
    const badge = app.$('#contextBase');
    assert.equal(app.text('#contextSubject'), 'Анатомия');
    assert.equal(app.text('#contextPage'), 'Главная');
    assert.equal(badge.hidden, false);
    assert.equal(badge.textContent, 'Коллоквиум 2 · Миология');
    assert.equal(badge.getAttribute('href'), '#/tests');
    assert.match(badge.getAttribute('aria-label'), /Выбранная база: Коллоквиум 2 · Миология/);
    // Бейдж стоит после пути, внутри той же строки.
    assert.equal(badge.parentElement, app.$('.context-nav'));
    assert.equal(badge.previousElementSibling, app.$('#contextPage'));

    await app.go('#/stats');
    assert.equal(app.text('#contextPage'), 'Статистика');
    assert.equal(badge.hidden, false, 'на других страницах анатомии бейдж остаётся');
    app.click('#contextBase');
    await app.waitFor(() => app.window.location.hash === '#/tests' && app.$('[data-test-base]'), { message: '«Базы» после клика по бейджу' });

    await app.go('#/histology?section=atlas');
    await app.waitFor(() => app.document.body.dataset.subject === 'histology', { message: 'гистология' });
    assert.equal(badge.hidden, true, 'в гистологии бейджа нет');
    await app.go('#/admin');
    await app.waitFor(() => app.document.body.dataset.subject === 'admin', { message: 'админка' });
    assert.equal(badge.hidden, true, 'в админке бейджа нет');
    await app.go('#/');
    assert.equal(badge.hidden, false, 'вернулись в анатомию — бейдж снова виден');
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('смена базы через бейдж пути возвращает в исходный раздел, а не в тесты', async () => {
  const app = await bootApp({ hash: '#/stats' });
  try {
    app.click('#contextBase');
    await app.waitFor(() => app.window.location.hash === '#/tests' && app.$('[data-test-base]'), { message: '«Базы» после клика по бейджу' });
    // Другая база: после перезагрузки — назад в статистику.
    app.click('[data-test-base="2"]');
    await app.waitFor(() => app.window.location.hash === '#/stats', { message: 'возврат в статистику после смены базы' });
    assert.equal(app.window.localStorage.getItem('anatomy-colloquium-selected'), '2', 'база сменилась');
    // Та же база при повторном заходе через бейдж — тоже назад в исходный раздел.
    await app.go('#/theory');
    app.click('#contextBase');
    await app.waitFor(() => app.window.location.hash === '#/tests' && app.$('[data-test-base]'), { message: '«Базы» после бейджа снова' });
    app.click('[data-test-base="2"]');
    await app.waitFor(() => app.window.location.hash === '#/theory', { message: 'возврат в теорию при той же базе' });
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('короткое имя базы для бейджа: коллоквиум, зачёт, стоматологический модуль', async () => {
  const app = await bootApp({ hash: '#/' });
  try {
    const label = app.window.AT.baseShortLabel;
    assert.equal(label({ id: '2', name: 'Миология' }), 'Коллоквиум 2 · Миология');
    assert.equal(label({ id: 'credit-1', kind: 'credit', name: 'Остеология и миология' }), 'Зачёт · Остеология и миология');
    assert.equal(label({ id: 'stom-2', number: '2', name: 'Спланхнология' }), 'Стом. Коллоквиум 2 · Спланхнология');
    assert.equal(label(null), '');
  } finally { app.close(); }
});

test('бейдж базы в одну строку: обрезается многоточием, на совсем узкой строке прячется', () => {
  const css = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'css', 'styles.css'), 'utf8');
  const rule = css.match(/\.context-nav__base \{([^}]*)\}/)[1];
  assert.match(rule, /white-space: nowrap/);
  assert.match(rule, /text-overflow: ellipsis/);
  assert.match(rule, /overflow: hidden/);
  assert.match(css, /\.context-nav \{ flex-wrap: nowrap; container-type: inline-size; \}/);
  assert.match(css, /@container \(max-width: 200px\) \{ \.context-nav__base \{ display: none; \} \}/);
});

test('«Награды»: подсказка раздела без устаревшей фразы о возврате валюты за усиления', async () => {
  const app = await bootApp({ hash: '#/rewards' });
  try {
    await app.waitFor(() => app.$('.rewards-context'), { message: 'подсказка раздела наград' });
    const text = app.text('.rewards-context');
    assert.equal(text, 'Валюта, достижения, оформление и личный рейтинг общие для всех баз на этом устройстве. Самооценка без ключа не начисляет очки.');
    assert.doesNotMatch(app.text('#app'), /усилени[яй] возвращен|по последним ценам магазина|остаток активного бонуса/i);
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('главная: в «Режимах» нет «Портфеля», он открывается из бокового меню', async () => {
  const app = await bootApp({ hash: '#/', storage: { 'anatomy-colloquium-selected': '1' } });
  try {
    await app.waitFor(() => app.$('.mode-grid'), { message: 'блок режимов' });
    const modes = app.$$('.mode-grid .mode-card');
    assert.deepEqual(modes.map((a) => a.getAttribute('href')), ['#/train', '#/theory', '#/anatomy-skills', '#/stats']);
    assert.equal(app.$('.mode-grid a[href="#/portfolio"]'), null, 'карточки портфеля нет');
    const link = app.$('#anatomySidebar [data-sidebar-route="portfolio"]');
    assert.ok(link, 'портфель остаётся в боковом меню');
    app.click(link);
    await app.waitFor(() => app.$('.view--portfolio'), { message: 'страница портфеля' });
    assert.equal(app.window.location.hash, '#/portfolio');
    assert.match(app.text('.view--portfolio h1'), /Портфель избранного/);
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('гистология: верхней ленты разделов нет; нижняя панель — препараты, атлас, структуры, тесты', async () => {
  for (const phone of [true, false]) {
    const app = await bootApp({ hash: '#/histology', phone });
    try {
      await app.waitFor(() => app.$('.histo-view'), { message: 'экран гистологии' });
      assert.equal(app.$('.histo-nav'), null, (phone ? 'телефон' : 'ПК') + ': ленты нет');
      const items = () => app.$$('[data-mobile-nav]').filter((a) => !a.hidden);
      assert.deepEqual(items().map((a) => a.dataset.mobileNav), ['setup', 'atlas', 'structures', 'theory']);
      assert.deepEqual(items().map((a) => a.textContent), ['Препараты', 'Атлас', 'Структуры', 'Тесты']);
      assert.equal(app.$('[data-mobile-nav].is-active').dataset.mobileNav, 'setup');
      app.click('[data-mobile-nav="structures"]');
      await app.waitFor(() => app.window.location.hash === '#/histology?section=structures' && app.$('[data-histo="structure-start"]'), { message: 'структуры' });
      assert.equal(app.$('[data-mobile-nav].is-active').dataset.mobileNav, 'structures');
      assert.equal(app.$('.histo-nav'), null);
      // «Ошибки» и «Статистика» — в боковой панели; в нижней ничего не подсвечено.
      app.click('[data-histo-sidebar="errors"]');
      await app.waitFor(() => app.window.location.hash === '#/histology?section=errors', { message: 'ошибки' });
      await app.settle();
      assert.equal(app.$('[data-mobile-nav].is-active'), null);
      assert.ok(app.$('[data-histo-sidebar="stats"]'));
      assert.deepEqual(app.errors, []);
    } finally { app.close(); }
  }
});


test('новая главная: база показана только в строке под шапкой, без дублирующей ссылки в hero', async () => {
  const app = await bootApp({ hash: '#/', navigation: 'new', storage: { 'anatomy-colloquium-selected': '1' } });
  try {
    await app.waitFor(() => app.$('.view--dashboard'), { message: 'главная' });
    assert.equal(app.$('.hero__base'), null, 'дублирующая строка базы в главном блоке удалена');
    assert.match(app.text('#contextBase'), /Коллоквиум 1/);
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('заголовки разделов новой навигации не дублируются поясняющими подписями', async () => {
  const app = await bootApp({ hash: '#/study', navigation: 'new' });
  try {
    for (const hash of ['#/study', '#/progress', '#/community']) {
      await app.go(hash);
      await app.waitFor(() => app.$('.view--hub'), { message: hash });
      assert.equal(app.$('.view--hub > .page-head p'), null, hash + ': подпись под заголовком убрана');
    }
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('ключ ответов в настройках свёрнут, открывается вручную и по прямой ссылке', async () => {
  const app = await bootApp({ hash: '#/settings', navigation: 'new' });
  try {
    await app.waitFor(() => app.$('#keySection'), { message: 'настройки' });
    assert.equal(app.$('#keySection').open, false, 'по умолчанию блок ключа свёрнут');
    app.click('#keySection > summary');
    assert.equal(app.$('#keySection').open, true, 'заголовок раскрывает ключ');
    await app.go('#/settings?section=key');
    await app.waitFor(() => app.$('#keySection')?.open, { message: 'прямая ссылка открывает блок ключа' });
    assert.ok(app.$('#keyInput'), 'внутренний интерфейс импорта доступен');
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});
