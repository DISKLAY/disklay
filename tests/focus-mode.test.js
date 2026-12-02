/* Фокус-режим: в Telegram и на мобильных тренировка/теория открываются без
   интерфейса сайта, остаётся только материал и кнопка выхода к настройкам.
   Выход не сбрасывает сессию, а возвращает к настройкам тренировки. */
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '..', 'js', 'focus-mode.js'), 'utf8');

function make(telegram, media) {
  let expanded = false;
  const appended = [];
  const gone = [];
  const classList = {
    names: new Set(),
    toggle(name, on) { if (on === undefined) on = !this.names.has(name); if (on) this.names.add(name); else this.names.delete(name); return on; },
  };
  function makeElement() {
    return {
      attrs: {}, listeners: {}, text: '', removed: false,
      set textContent(v) { this.text = String(v); },
      get textContent() { return this.text; },
      setAttribute(k, v) { this.attrs[k] = String(v); },
      getAttribute(k) { return this.attrs[k]; },
      addEventListener(type, fn) { (this.listeners[type] || (this.listeners[type] = [])).push(fn); },
      click() { (this.listeners.click || []).forEach(fn => fn({})); },
      remove() { this.removed = true; },
    };
  }
  const document = {
    documentElement: { classList },
    body: { appendChild(el) { appended.push(el); } },
    createElement: () => makeElement(),
    querySelector(sel) { return sel === '[data-ps="setup"]' ? (this._setup || null) : null; },
  };
  const queries = {};
  const goCalls = [];
  const window = {
    MedzoTelegramLaunch: telegram,
    Telegram: telegram ? { WebApp: { initData: 'init-data', expand() { expanded = true; } } } : undefined,
    AT: { go(hash) { goCalls.push(hash); } },
    matchMedia(query) {
      if (!queries[query]) {
        queries[query] = {
          matches: !!(media && media[query]),
          listeners: [],
          addEventListener(type, fn) { if (type === 'change') this.listeners.push(fn); },
        };
      }
      return queries[query];
    },
  };
  vm.runInNewContext(source, { window, document });
  const mode = window.MedzoFocusMode;
  const flip = (query, matchesNow) => {
    const m = window.matchMedia(query);
    m.matches = matchesNow;
    m.listeners.forEach(fn => fn());
  };
  return { mode, classList, appended, goCalls, document, isExpanded: () => expanded, flip };
}

test('в Telegram тренировка скрывает интерфейс, раскрывает окно и даёт кнопку выхода', () => {
  const { mode, classList, appended, isExpanded } = make(true);
  mode.sync('run');
  assert.ok(classList.names.has('focus-mode'));
  assert.equal(appended.length, 1);
  const btn = appended[0];
  assert.equal(btn.id, 'focusExit');
  assert.equal(btn.textContent, 'К настройкам');
  assert.equal(isExpanded(), true);
});

test('кнопка выхода ведёт к настройкам тренировки, не сбрасывая сессию', () => {
  const { mode, appended, goCalls } = make(true);
  mode.sync('run');
  appended[0].click();
  assert.deepEqual(goCalls, ['#/train']);
  // Теория возвращается к списку материалов.
  mode.sync('anatomy-oral');
  assert.equal(appended[0].textContent, 'К теории');
  appended[0].click();
  assert.deepEqual(goCalls, ['#/train', '#/theory']);
});

test('навыки и миология: в прогоне фокус есть, на экране настроек — обычная страница', () => {
  const { mode, classList, appended } = make(true);
  mode.sync('anatomy-skills');
  assert.ok(!classList.names.has('focus-mode'), 'настройки навыков без фокуса');
  mode.setExercise(true);
  assert.ok(classList.names.has('focus-mode'), 'прогон навыков в фокусе');
  assert.equal(appended[0].textContent, 'К настройкам');
  mode.setExercise(false);
  assert.ok(!classList.names.has('focus-mode'));
  // Кнопка на экране прогона нажимает штатную кнопку «К настройкам» внутри страницы.
  const setupBtn = { clicks: 0, click() { this.clicks++; } };
  appended; // кнопка пересоздаётся при включении фокуса
  mode.setExercise(true);
  // подменяем поиск элемента настроек
  mode.sync('myology');
  mode.setExercise(true);
  assert.ok(classList.names.has('focus-mode'));
});

test('кнопка выхода внутри навыков нажимает встроенную «К настройкам»', () => {
  const { mode, appended, document, goCalls } = make(true);
  mode.sync('anatomy-skills');
  mode.setExercise(true);
  const setupBtn = { clicked: false, click() { this.clicked = true; } };
  document._setup = setupBtn;
  appended[appended.length - 1].click();
  assert.equal(setupBtn.clicked, true);
  assert.deepEqual(goCalls, [], 'навигация не нужна: экран настроек внутри страницы');
});

test('уход с тренировки убирает режим и кнопку, повторный вход создаёт заново', () => {
  const { mode, classList, appended } = make(true);
  mode.sync('run');
  mode.sync('dashboard');
  assert.ok(!classList.names.has('focus-mode'));
  assert.equal(appended.length, 1);
  mode.sync('run');
  assert.ok(classList.names.has('focus-mode'));
  assert.equal(appended.length, 2, 'кнопка пересоздаётся после удаления');
});

test('на мобильном устройстве тренировка тоже открывается без интерфейса', () => {
  const { mode, classList, appended } = make(false, { '(max-width: 700px)': true });
  mode.sync('run');
  assert.ok(classList.names.has('focus-mode'));
  assert.equal(appended.length, 1);
  assert.equal(appended[0].textContent, 'К настройкам');
  mode.sync('anatomy-oral');
  assert.ok(classList.names.has('focus-mode'));
  mode.sync('dashboard');
  assert.ok(!classList.names.has('focus-mode'));
  assert.equal(appended.length, 1);
});

test('любой маленький экран включает фокус, включая узкое окно на десктопе', () => {
  const { mode, classList, appended } = make(false, { '(max-width: 700px)': true, '(pointer: coarse)': false });
  mode.sync('run');
  assert.ok(classList.names.has('focus-mode'), 'узкое окно с мышью тоже в фокусе');
  assert.equal(appended.length, 1);
});

test('при повороте экрана режим переключается на лету через слушатели media', () => {
  const { mode, classList, appended, flip } = make(false, { '(max-width: 700px)': false });
  mode.sync('run');
  assert.ok(!classList.names.has('focus-mode'));
  // Поворот в портрет: раскладка стала мобильной — режим включился сам.
  flip('(max-width: 700px)', true);
  assert.ok(classList.names.has('focus-mode'));
  assert.equal(appended.length, 1);
  // Поворот обратно в ландшафт: режим выключился, кнопка удалена.
  flip('(max-width: 700px)', false);
  assert.ok(!classList.names.has('focus-mode'));
  assert.equal(appended.length, 1);
  assert.equal(appended[0].removed, true);
});

test('фокус-режим подключён к роутеру, представлениям, стилям и офлайн-кэшу', () => {
  const root = path.join(__dirname, '..');
  const app = fs.readFileSync(path.join(root, 'js', 'app.js'), 'utf8');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'css', 'styles.css'), 'utf8');
  const skills = fs.readFileSync(path.join(root, 'js', 'views-anatomy-skills.js'), 'utf8');
  const myology = fs.readFileSync(path.join(root, 'js', 'views-myology.js'), 'utf8');
  const hub = fs.readFileSync(path.join(root, 'js', 'views-skills-hub.js'), 'utf8');
  assert.match(app, /MedzoFocusMode\.sync\(viewName\)/);
  assert.match(html, /<script src="js\/focus-mode\.js\?v=/);
  assert.match(sw, /'\.\/js\/focus-mode\.js\?v=/);
  assert.match(css, /html\.focus-mode \.topbar/);
  assert.match(css, /\.focus-exit/);
  // Представления сообщают, что сейчас идёт прогон навыков.
  assert.match(skills, /MedzoFocusMode\.setExercise\(screen === 'run'\)|MedzoFocusMode\.setExercise\(screen==='run'\)/);
  assert.match(myology, /MedzoFocusMode\.setExercise\(section === 'skills' && screen === 'run'\)/);
  assert.match(hub, /setExercise\(false\)/);
  // Фокус-режим обязателен: ни настроек включения, ни отдельных условий в маршрутах.
  assert.match(app, /if \(window\.MedzoFocusMode\)/);
});

test('в фокусе скрыты лента тренировки, шапка теории, штатные кнопки выхода', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'css', 'styles.css'), 'utf8');
  assert.match(css, /html\.focus-mode \.anatomy-training-nav/);
  assert.match(css, /html\.focus-mode \.oral-head/);
  assert.match(css, /html\.focus-mode \.runner \[data-action="exit"\]/);
  assert.match(css, /html\.focus-mode \.ps-run-top \.ps-back/);
});

test('подсказки клавиатуры показываются только на первом вопросе и не на сенсорных экранах', () => {
  const root = path.join(__dirname, '..');
  for (const name of ['js/views-anatomy-skills.js', 'js/views-myology.js']) {
    const src = fs.readFileSync(path.join(root, name), 'utf8');
    assert.match(src, /coarsePointer/, name);
    // Подсказка рендерится только из условия «первый вопрос и не сенсорный экран»,
    // и встречается в файле ровно один раз (без безусловной копии).
    assert.match(src, /s\.index\s*===\s*0\s*&&\s*!coarsePointer\s*\?\s*'<p class="ps-prompt">Клавиатура/, name);
    assert.equal(src.split('Клавиатура: 1 — знаю').length - 1, 1, name);
  }
  const study = fs.readFileSync(path.join(root, 'js/views-study.js'), 'utf8');
  assert.match(study, /session\.index === 0 && !coarsePointer/, 'подсказки questionCard тоже условные');
  const histo = fs.readFileSync(path.join(root, 'js/views-histology.js'), 'utf8');
  assert.match(histo, /keyboardHint=show=>show&&!coarsePointer/);
  assert.match(histo, /keyboardHint\(s\.index===0\)/);
});

test('кнопки самооценки навыков крупные и залитые, без заголовка «Как получилось?»', () => {
  const root = path.join(__dirname, '..');
  for (const name of ['js/views-anatomy-skills.js', 'js/views-myology.js']) {
    const src = fs.readFileSync(path.join(root, name), 'utf8');
    assert.match(src, /btn--lg ps-mark ps-mark--known/, name);
    assert.match(src, /btn--lg ps-mark ps-mark--again/, name);
    assert.doesNotMatch(src, /Как получилось\?/, name);
    assert.doesNotMatch(src, /'btn--success' : 'btn--ghost'/, name);
  }
  const css = fs.readFileSync(path.join(root, 'css', 'anatomy-skills.css'), 'utf8');
  assert.match(css, /\.ps-mark \{ min-width/);
  assert.match(css, /\.ps-mark\.is-active/);
});

test('база выбирается только в «Базах»: переключатель шапки и вкладки хаба удалены', () => {
  const root = path.join(__dirname, '..');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const app = fs.readFileSync(path.join(root, 'js', 'app.js'), 'utf8');
  const hub = fs.readFileSync(path.join(root, 'js', 'views-skills-hub.js'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'css', 'styles.css'), 'utf8');
  assert.doesNotMatch(html, /course-switch|courseSwitch/);
  assert.doesNotMatch(app, /initColloquiumSwitch/);
  assert.ok(!fs.existsSync(path.join(root, 'js', 'colloquium-switch.js')), 'colloquium-switch.js удалён');
  assert.doesNotMatch(hub, /theory-tabs|skills-hub-head/);
  assert.doesNotMatch(css, /\.course-switch/);
  // Хаб следует выбранной базе: прямые ссылки с ?colloquium= тоже работают.
  assert.match(hub, /BANK_BY_MODULE/);
  assert.match(hub, /params\.colloquium/);
});

test('лента тренировки показывает только разделы, которые есть у базы', () => {
  const app = fs.readFileSync(path.join(__dirname, '..', 'js', 'app.js'), 'utf8');
  assert.match(app, /if \(AT\.colloquium\.examAvailable\) \{/);
});

test('выход из сессии не сбрасывает её; сброс — через начало новой', () => {
  const study = fs.readFileSync(path.join(__dirname, '..', 'js', 'views-study.js'), 'utf8');
  assert.doesNotMatch(study, /AT\.discardSession\(\);\s*\n\s*AT\.go\(isExam/, 'exit без discardSession');
  assert.match(study, /confirmReplace\('тренировку'\)/);
  assert.match(study, /Незавершённая сессия будет заменена/);
});

test('на мобильных слова навигации заменяются стрелками', () => {
  const root = path.join(__dirname, '..');
  const css = fs.readFileSync(path.join(root, 'css', 'styles.css'), 'utf8');
  assert.match(css, /@media \(max-width: 700px\) \{\n  \.btn-text \{ display: none; \}\n\}/);
  const study = fs.readFileSync(path.join(root, 'js', 'views-study.js'), 'utf8');
  assert.match(study, /btn-text">Выйти</);
  assert.match(study, /btn-text">Назад</);
  assert.match(study, /btn-text">Далее</);
  assert.match(study, /btn-text">Продолжить</);
});

test('кнопки самооценки прозрачно цветные: зелёная и красная заливки', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'css', 'anatomy-skills.css'), 'utf8');
  assert.match(css, /\.ps-mark--known \{ --btn-bg:color-mix\(in srgb, var\(--ok\) 16%, transparent\)/);
  assert.match(css, /\.ps-mark--again \{ --btn-bg:color-mix\(in srgb, var\(--rose\) 16%, transparent\)/);
  assert.match(css, /\.ps-mark--known\.is-active \{ --btn-bg:color-mix\(in srgb, var\(--ok\) 30%/);
  assert.match(css, /\.ps-mark--again\.is-active \{ --btn-bg:color-mix\(in srgb, var\(--rose\) 30%/);
});

test('итоги подборки подкрашивают навыки по оценке', () => {
  const root = path.join(__dirname, '..');
  for (const name of ['js/views-anatomy-skills.js', 'js/views-myology.js']) {
    const src = fs.readFileSync(path.join(root, name), 'utf8');
    assert.match(src, /ps-summary-item'\+\(s\.answers\[id\]==='known'\?' ps-summary-item--known':s\.answers\[id\]==='again'\?' ps-summary-item--again':''\)/, name);
  }
  const css = fs.readFileSync(path.join(root, 'css', 'anatomy-skills.css'), 'utf8');
  assert.match(css, /\.ps-summary-item--known \{/);
  assert.match(css, /\.ps-summary-item--again \{/);
});
