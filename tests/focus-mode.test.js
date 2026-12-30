/* Фокус-режим: пока идёт упражнение (тест, навык, препарат) или чтение теории,
   на телефоне, планшете и в Telegram интерфейс сайта скрыт — остаются рабочий
   блок и полоска с кнопкой выхода к настройкам. Режим включает сам экран
   (enter в mount), роутер лишь собирает запрос за одну отрисовку
   (begin → mount → commit). Выход ничего не сбрасывает. */
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const source = read('js/focus-mode.js');
const SMALL = '(max-width: 1024px), (pointer: coarse) and (max-width: 1366px)';

function makeElement(tag) {
  const el = {
    tagName: String(tag).toUpperCase(), attrs: {}, listeners: {}, children: [], text: '', removed: false, parent: null,
    set textContent(v) { this.text = String(v); },
    get textContent() { return this.text; },
    get firstChild() { return this.children[0] || null; },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return this.attrs[k]; },
    hasAttribute(k) { return k in this.attrs; },
    appendChild(child) { child.parent = this; this.children.push(child); return child; },
    querySelector(sel) {
      const id = sel.startsWith('#') ? sel.slice(1) : null;
      const walk = (node) => {
        for (const c of node.children) {
          if (id && c.id === id) return c;
          const hit = walk(c);
          if (hit) return hit;
        }
        return null;
      };
      return walk(this);
    },
    addEventListener(type, fn) { (this.listeners[type] || (this.listeners[type] = [])).push(fn); },
    click() { (this.listeners.click || []).forEach(fn => fn({})); },
    remove() { this.removed = true; },
  };
  return el;
}

function make({ telegram = false, small = false, fullscreen = null } = {}) {
  let expanded = 0;
  const appended = [];
  const went = [];
  const classList = {
    names: new Set(),
    toggle(name, on) { if (on === undefined) on = !this.names.has(name); if (on) this.names.add(name); else this.names.delete(name); return on; },
  };
  const document = {
    documentElement: { classList },
    body: { appendChild(el) { appended.push(el); return el; } },
    createElement: (tag) => makeElement(tag),
  };
  const queries = {};
  const window = {
    MedzoTelegramLaunch: telegram || undefined,
    Telegram: telegram ? { WebApp: { initData: 'init-data', expand() { expanded++; } } } : undefined,
    MedzoFullscreen: fullscreen || undefined,
    AT: { go(hash) { went.push(hash); } },
    matchMedia(query) {
      if (!queries[query]) {
        queries[query] = {
          matches: query === SMALL ? small : false,
          listeners: [],
          addEventListener(type, fn) { if (type === 'change') this.listeners.push(fn); },
        };
      }
      return queries[query];
    },
  };
  vm.runInNewContext(source, { window, document, location: { hash: '#/' } });
  const mode = window.MedzoFocusMode;
  const flip = (matchesNow) => {
    const m = window.matchMedia(SMALL);
    m.matches = matchesNow;
    m.listeners.forEach(fn => fn());
  };
  // Одна отрисовка роутера: begin → (mount экрана) → commit.
  const render = (mount) => { mode.begin(); try { if (mount) mount(); } finally { mode.commit(); } };
  return { mode, classList, appended, went, render, flip, expanded: () => expanded };
}

test('экран упражнения на телефоне включает фокус: класс, полоска и кнопка выхода', () => {
  const t = make({ small: true });
  t.render(() => t.mode.enter({ label: 'К настройкам', exit: '#/train' }));
  assert.ok(t.classList.names.has('focus-mode'));
  assert.equal(t.mode.isActive(), true);
  assert.equal(t.appended.length, 1);
  const bar = t.appended[0];
  assert.equal(bar.id, 'focusBar');
  const exit = bar.querySelector('#focusExit');
  assert.equal(exit.textContent, '← К настройкам');
  assert.match(exit.getAttribute('aria-label'), /Прогресс сохранится/);
});

test('кнопка выхода ведёт в настройки и ничего не сбрасывает; функция-выход тоже работает', () => {
  const t = make({ small: true });
  t.render(() => t.mode.enter({ exit: '#/exam' }));
  t.appended[0].querySelector('#focusExit').click();
  assert.deepEqual(t.went, ['#/exam']);
  let called = 0;
  t.render(() => t.mode.enter({ label: 'К настройкам', exit: () => { called++; } }));
  t.mode.exit();
  assert.equal(called, 1);
});

test('обычные страницы (настройки, базы, итоги) — без фокуса; полоска удаляется', () => {
  const t = make({ small: true });
  t.render(() => t.mode.enter({ exit: '#/train' }));
  assert.ok(t.classList.names.has('focus-mode'));
  t.render(() => { /* настройки тренировки не просят фокус */ });
  assert.ok(!t.classList.names.has('focus-mode'));
  assert.equal(t.appended[0].removed, true);
  assert.equal(t.mode.isRequested(), false);
  // Повторный вход создаёт полоску заново.
  t.render(() => t.mode.enter({ exit: '#/train' }));
  assert.equal(t.appended.length, 2);
});

test('на широком экране без Telegram фокус не включается, запрос при этом запоминается', () => {
  const t = make({ small: false });
  t.render(() => t.mode.enter({ exit: '#/train' }));
  assert.ok(!t.classList.names.has('focus-mode'));
  assert.equal(t.mode.isRequested(), true, 'для «Назад» из теории роутер знает, что экран — упражнение');
  assert.equal(t.appended.length, 0);
});

test('в Telegram фокус включается на любом экране и раскрывает окно', () => {
  const t = make({ telegram: true, small: false });
  t.render(() => t.mode.enter({ exit: '#/train' }));
  assert.ok(t.classList.names.has('focus-mode'));
  assert.equal(t.expanded(), 1);
});

test('поворот экрана переключает режим на лету', () => {
  const t = make({ small: false });
  t.render(() => t.mode.enter({ exit: '#/train' }));
  assert.ok(!t.classList.names.has('focus-mode'));
  t.flip(true);
  assert.ok(t.classList.names.has('focus-mode'));
  t.flip(false);
  assert.ok(!t.classList.names.has('focus-mode'));
  assert.equal(t.appended[0].removed, true);
});

test('вложенная отрисовка (AT.go из mount) решает сама: её экран без фокуса — фокуса нет', () => {
  const t = make({ small: true });
  t.render(() => {
    t.mode.enter({ exit: '#/train' });
    t.render(() => { /* сессия закончилась — итоги */ });
  });
  assert.ok(!t.classList.names.has('focus-mode'));
});

test('кнопка полного экрана в полоске есть всегда, видна — когда Fullscreen доступен', () => {
  let toggled = 0;
  const fs = { supported: () => true, toggle: () => { toggled++; }, sync() {} };
  const t = make({ small: true, fullscreen: fs });
  t.render(() => t.mode.enter({ exit: '#/train' }));
  const full = t.appended[0].children.find(c => c.className === 'focus-bar__full');
  assert.ok(full, 'кнопка есть');
  assert.ok(full.hasAttribute('data-fullscreen-toggle'));
  assert.equal(full.hidden, false);
  full.click();
  assert.equal(toggled, 1);
  const plain = make({ small: true, fullscreen: { supported: () => false, sync() {} } });
  plain.render(() => plain.mode.enter({ exit: '#/train' }));
  // Telegram до загрузки SDK: кнопка создана скрытой, fullscreen.js покажет её при синхронизации.
  const late = plain.appended[0].children.find(c => c.className === 'focus-bar__full');
  assert.ok(late && late.hidden === true);
});

test('роутер собирает фокус за одну отрисовку и помнит последнюю обычную страницу', () => {
  const app = read('js/app.js');
  assert.match(app, /if \(focus\) focus\.begin\(\);\s*let shown = true;\s*try \{ shown = renderRoute\(\) !== false; \} finally \{/);
  assert.match(app, /if \(shown && !focus\.isRequested\(\)\) lastPlainHash = location\.hash \|\| '#\/';/);
  // Заглушки ленивой загрузки и редиректы — не «обычная страница» для «Назад».
  const body = app.slice(app.indexOf('function renderRoute()'), app.indexOf('function updateNav('));
  assert.equal((body.match(/return false;/g) || []).length, 13);
  assert.match(app, /AT\.lastPlainHash = \(\) => lastPlainHash;/);
});

test('фокус просят все экраны упражнений и чтения: тесты, навыки, миология, теория, гистология', () => {
  const study = read('js/views-study.js');
  assert.match(study, /MedzoFocusMode\.enter\(\{ label: 'К настройкам', exit: isExam \? '#\/exam' : '#\/train' \}\)/);
  const skills = read('js/views-anatomy-skills.js');
  assert.match(skills, /screen==='run'&&window\.MedzoFocusMode\)window\.MedzoFocusMode\.enter\(\{label:'К настройкам'/);
  const myo = read('js/views-myology.js');
  assert.match(myo, /section === 'skills' && screen === 'run'\) window\.MedzoFocusMode\.enter/);
  assert.match(myo, /section === 'questions'\) window\.MedzoFocusMode\.enter/);
  const oral = read('js/views-anatomy-oral.js');
  assert.match(oral, /window\.MedzoFocusMode\.enter\(ticketBack\?\{label:'К билету',exit:ticketBack\}:\{label:'Назад'/, 'из билета — назад к билету');
  assert.match(myo, /ticketBack \? \{ label: 'К билету', exit: ticketBack \}/);
  assert.match(oral, /last\.indexOf\('#\/anatomy-oral'\)!==0/, 'выход не ведёт обратно в тот же раздел');
  const cns = read('js/views-cns-theory.js');
  assert.match(cns, /window\.MedzoFocusMode\.enter\(\{ label: 'Назад'/, 'конспект ЦНС — тоже фокус');
  assert.match(cns, /last\.indexOf\('#\/' \+ set\.route\) !== 0/, 'выход из конспекта (ЦНС, спланхнология) не ведёт в него же');
  const histo = read('js/views-histology.js');
  assert.match(histo, /\['run','structure-run','theory-run'\]\.includes\(screen\)&&window\.MedzoFocusMode\)window\.MedzoFocusMode\.enter/);
});

test('подключение и стили: скрипт на странице и в кэше, в фокусе скрыта вся навигация', () => {
  const html = read('index.html');
  const sw = read('sw.js');
  const css = read('css/styles.css');
  assert.match(html, /<script src="js\/focus-mode\.js\?v=/);
  assert.match(sw, /'\.\/js\/focus-mode\.js\?v=/);
  for (const sel of ['.topbar', '.context-nav', '.mobile-nav', '.footer', '.course-sidebar', '.anatomy-training-nav', '.oral-head', '.histo-back', '.ps-run-top .ps-back']) {
    assert.ok(css.includes('html.focus-mode ' + sel), 'скрыто: ' + sel);
  }
  assert.match(css, /\.focus-bar \{/);
  assert.match(css, /safe-area-inset-top/);
  assert.doesNotMatch(css, /ui-revealed/, 'кнопки «Интерфейс» больше нет');
});
