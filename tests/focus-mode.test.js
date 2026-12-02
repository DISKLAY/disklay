/* Фокус-режим для Telegram: тренировки открываются без интерфейса сайта,
   кнопка «Интерфейс» возвращает его и скрывает обратно. Вне Telegram — ничего. */
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '..', 'js', 'focus-mode.js'), 'utf8');

function make(telegram, media) {
  let expanded = false;
  const appended = [];
  const classList = {
    names: new Set(),
    toggle(name, on) { if (on === undefined) on = !this.names.has(name); if (on) this.names.add(name); else this.names.delete(name); return on; },
  };
  function makeElement() {
    return {
      attrs: {}, listeners: {}, text: '',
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
  };
  const queries = {};
  const window = {
    MedzoTelegramLaunch: telegram,
    Telegram: telegram ? { WebApp: { initData: 'init-data', expand() { expanded = true; } } } : undefined,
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
  return { mode, classList, appended, isExpanded: () => expanded, flip };
}

test('в Telegram тренировка скрывает интерфейс, раскрывает окно и даёт кнопку возврата', () => {
  const { mode, classList, appended, isExpanded } = make(true);
  mode.sync('run');
  assert.ok(classList.names.has('focus-mode'));
  assert.ok(!classList.names.has('ui-revealed'));
  assert.equal(appended.length, 1);
  const btn = appended[0];
  assert.equal(btn.id, 'focusExit');
  assert.equal(btn.textContent, 'Интерфейс');
  assert.equal(btn.getAttribute('aria-pressed'), 'false');
  assert.equal(isExpanded(), true);
});

test('кнопка возвращает интерфейс и снова его скрывает', () => {
  const { mode, classList, appended } = make(true);
  mode.sync('anatomy-oral');
  const btn = appended[0];
  btn.click();
  assert.ok(classList.names.has('ui-revealed'));
  assert.equal(btn.textContent, 'Скрыть интерфейс');
  assert.equal(btn.getAttribute('aria-pressed'), 'true');
  btn.click();
  assert.ok(!classList.names.has('ui-revealed'));
  assert.equal(btn.textContent, 'Интерфейс');
});

test('уход с тренировки убирает режим и кнопку, повторный вход создаёт заново', () => {
  const { mode, classList, appended } = make(true);
  mode.sync('run');
  mode.sync('dashboard');
  assert.ok(!classList.names.has('focus-mode'));
  assert.ok(!classList.names.has('ui-revealed'));
  assert.equal(appended.length, 1);
  mode.sync('run');
  assert.ok(classList.names.has('focus-mode'));
  assert.equal(appended.length, 2, 'кнопка пересоздаётся после удаления');
  assert.equal(appended[1].textContent, 'Интерфейс');
});

test('вне Telegram режим не включается даже на тренировке', () => {
  const { mode, classList, appended } = make(false);
  mode.sync('run');
  mode.sync('myology');
  mode.sync('anatomy-skills');
  mode.sync('anatomy-oral');
  assert.ok(!classList.names.has('focus-mode'));
  assert.equal(appended.length, 0);
});

test('на мобильном устройстве тренировка тоже открывается без интерфейса', () => {
  const { mode, classList, appended } = make(false, { '(max-width: 700px)': true, '(pointer: coarse)': true });
  mode.sync('run');
  assert.ok(classList.names.has('focus-mode'));
  assert.equal(appended.length, 1);
  assert.equal(appended[0].textContent, 'Интерфейс');
  mode.sync('anatomy-oral');
  assert.ok(classList.names.has('focus-mode'));
  mode.sync('dashboard');
  assert.ok(!classList.names.has('focus-mode'));
  assert.equal(appended.length, 1);
});

test('узкое окно на десктопе с мышью интерфейс не скрывает', () => {
  const { mode, classList, appended } = make(false, { '(max-width: 700px)': true, '(pointer: coarse)': false });
  mode.sync('run');
  assert.ok(!classList.names.has('focus-mode'));
  assert.equal(appended.length, 0);
});

test('при повороте экрана режим переключается на лету через слушатели media', () => {
  const { mode, classList, appended, flip } = make(false, { '(max-width: 700px)': false, '(pointer: coarse)': true });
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

test('фокус-режим подключён к роутеру, стилям и офлайн-кэшу', () => {
  const root = path.join(__dirname, '..');
  const app = fs.readFileSync(path.join(root, 'js', 'app.js'), 'utf8');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'css', 'styles.css'), 'utf8');
  assert.match(app, /MedzoFocusMode\.sync\(viewName\)/);
  assert.match(html, /<script src="js\/focus-mode\.js\?v=/);
  assert.match(sw, /'\.\/js\/focus-mode\.js\?v=/);
  assert.match(css, /html\.focus-mode:not\(\.ui-revealed\) \.topbar/);
  assert.match(css, /\.focus-exit/);
  // Фокус-режим обязателен: ни настроек включения, ни отдельных условий в маршрутах.
  assert.match(app, /if \(window\.MedzoFocusMode\)/);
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
