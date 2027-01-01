const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('адаптивная шапка сохраняет доступ к меню, теме и флагу на узких экранах', () => {
  const css = read('css/styles.css'), html = read('index.html');
  assert.match(html, /name="viewport" content="width=device-width, initial-scale=1"/);
  assert.doesNotMatch(html, /user-scalable=no|maximum-scale=/);
  assert.match(html, /class="brand__flag"/);
  assert.match(html, /id="courseToggle"/);
  assert.match(html, /data-action="toggle-theme"/);
  // Боковая панель: единый блок стилей — липкая компактная рейка с переносом текста.
  assert.match(css, /\.course-sidebar:not\(\[hidden\]\) \{[^}]*overflow-wrap: anywhere[^}]*position: sticky/);
  assert.match(css, /\.course-sidebar:not\(\[hidden\]\) \{[^}]*width: 68px/);
  assert.match(css, /\.course-sidebar__pages \{[^}]*grid-template-columns: minmax\(0, 1fr\)/);
  assert.match(css, /\.course-sidebar__pages a \{[^}]*overflow-wrap: anywhere/);
});

test('мобильные сетки и длинный текст могут сжиматься без горизонтального переполнения', () => {
  const css = read('css/styles.css');
  assert.match(css, /\.choice-grid \{ grid-template-columns: repeat\(auto-fit, minmax\(min\(160px, 100%\), 1fr\)\)/);
  assert.match(css, /\.btn, \.badge, \.answer-pill \{ max-width: 100%; white-space: normal; overflow-wrap: anywhere/);
  assert.match(css, /\.hero, \.rewards-hero, \.feedback__grid, \.review__cols \{ grid-template-columns: minmax\(0, 1fr\)/);
});

test('в верхней строке только основные разделы, остальные доступны в меню', () => {
  const html = read('index.html'), css = read('css/styles.css'), settings = read('js/views-pages.js');
  const nav = html.match(/<nav class="nav" id="mainNav"[\s\S]*?<\/nav>/)[0];
  const sidebar = html.match(/<nav class="course-sidebar__pages"[\s\S]*?<\/nav>/)[0];
  for (const name of ['dashboard', 'tests', 'portfolio']) {
    assert.match(nav, new RegExp(`data-route="${name}"`));
  }
  for (const name of ['stats', 'rewards']) {
    assert.doesNotMatch(nav, new RegExp(`data-route="${name}"`));
    assert.match(sidebar, new RegExp(`data-sidebar-route="${name}"`));
  }
  assert.doesNotMatch(sidebar, /data-sidebar-route="(?:exam|mistakes|anatomy-skills)"/);
  // Настройки и профиль живут в верхней строке, боковое меню ими не дублируется.
  for (const name of ['settings', 'profile']) {
    assert.doesNotMatch(html, new RegExp(`data-sidebar-route="${name}"`));
    assert.match(html, new RegExp(`(?:href|id)="[^"]*${name}`));
  }
  // Ключ ответов переехал в настройки: отдельного пункта меню и страницы нет.
  assert.doesNotMatch(html, /data-sidebar-route="key"/);
  assert.doesNotMatch(html, /href="#\/key"/);
  assert.match(settings, /id="keySection"/, 'ключ встроен в настройки');
  assert.match(sidebar, /data-sidebar-route="theory"/, 'теория — отдельный раздел меню');
  assert.doesNotMatch(html, /id="coursePicker"|class="course-more"/);
  assert.doesNotMatch(sidebar, />Учёба<|>Мой прогресс</, 'прежнее меню не меняется');
  // Новая навигация — отдельный вариант меню (data-nav-variant): четыре раздела
  // в шапке; профиль — значок в правом верхнем углу.
  const primary = html.match(/<nav class="primary-nav" id="primaryNav" data-nav-variant="new"[\s\S]*?<\/nav>/)[0];
  assert.deepEqual([...primary.matchAll(/data-primary-route="([a-z]+)"[^>]*>([^<]+)</g)].map((m) => [m[1], m[2]]),
    [['dashboard', 'Главная'], ['study', 'Учёба'], ['progress', 'Мой прогресс'], ['community', 'Сообщество']]);
  assert.match(html.match(/<header[\s\S]*?<\/header>/)[0], /id="topbarProfile" href="#\/profile"/);
  assert.match(html, /<div id="anatomySidebar" data-nav-variant="legacy">/);
  assert.doesNotMatch(html, /id="primarySidebar"/, 'дублирующая боковая копия новой навигации удалена');
  // Верхняя и нижняя панели сменяют друг друга по одному условию: телефон,
  // планшет (сенсорный экран) или узкое окно — нижняя, иначе — верхняя.
  const swap = css.match(/@media \(max-width: 960px\), \(hover: none\) and \(pointer: coarse\) \{[\s\S]*?\n\}/);
  assert.ok(swap, 'общее условие смены панелей');
  assert.match(swap[0], /html\[data-navigation="new"\] \.primary-nav \{ display: none !important; \}/);
  assert.match(swap[0], /html\[data-navigation="new"\] \.mobile-nav \{[^}]*position: fixed;[^}]*display: grid !important/);
  assert.match(css, /html\[data-navigation="new"\] \.topbar__inner \{ flex-wrap: nowrap !important;/, 'шапка в одну строку');
  // Боковое меню новой навигации — только выбор предмета.
  assert.match(css, /html\[data-navigation="new"\] body:not\(\[data-subject="admin"\]\) #histologySidebar/);
  assert.match(html, /class="icon-btn topbar-settings" href="#\/settings"/);
  assert.doesNotMatch(html, /id="courseRail"/);
  assert.match(html, /id="courseSidebarContents"/);
  assert.doesNotMatch(html.match(/<header[\s\S]*?<\/header>/)[0], /id="courseToggle"/);
  assert.match(html, /class="context-nav" aria-label="Путь по разделам"/);
  assert.match(css, /\.nav \{[^}]*flex-wrap: wrap/s);
  assert.match(css, /@media \(max-width: 1100px\) \{\s*\.topbar__inner \{ flex-wrap: wrap/s);
});
