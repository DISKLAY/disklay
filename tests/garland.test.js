/* Гирлянда оформления «Новый год» (элемент .garland под шапкой, js/garland.js):
   погашенная гирлянда и четыре слоя включённых лампочек с ореолами; кнопка-
   коробочка по кругу меняет шесть режимов, выбор хранится только на этом
   устройстве; при «уменьшении движения» кнопки нет, гирлянда горит постоянно. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { bootApp } = require('./helpers/app-dom.cjs');

const root = path.join(__dirname, '..');
const css = fs.readFileSync(path.join(root, 'css', 'styles.css'), 'utf8');
const KEY = 'medzo-garland-mode-v1';
const COLORS = ['red', 'yellow', 'green', 'blue'];
const MODES = ['steady', 'slow-blink', 'pair-fast', 'pair-slow', 'chase-slow', 'chase-fast'];
const NAMES = ['постоянное свечение', 'медленное мигание', 'парами быстро', 'парами медленно', 'по очереди медленно', 'по очереди быстро'];
const newyear = (extra = {}) => ({ 'anatomy-colloquium-rewards-shared-v1': { appearance: 'newyear', appearances: { newyear: true }, achievements: {} }, ...extra });
const mode = (app) => app.$('.garland').getAttribute('data-garland-mode');
const label = (app) => app.$('.garland__switch').getAttribute('aria-label');
/* Тело CSS-правила с точно таким селектором. */
const rule = (selector) => {
  const at = css.indexOf(selector + ' {');
  assert.ok(at >= 0, 'нет правила ' + selector);
  return css.slice(at + selector.length + 2, css.indexOf('}', at));
};

test('гирлянда и кнопка видны только в «Новом году», в светлой и тёмной теме; шапка и меню на месте', async () => {
  const app = await bootApp({ storage: newyear() });
  try {
    const { window } = app, html = window.document.documentElement;
    const shown = (sel) => window.getComputedStyle(app.$(sel)).display !== 'none';
    assert.equal(html.getAttribute('data-accent'), 'newyear');
    assert.equal(app.$('.garland').parentElement, app.$('header.topbar'), 'гирлянда — под шапкой, внутри неё');
    for (const theme of ['light', 'dark']) {
      html.setAttribute('data-theme', theme);
      assert.ok(shown('.garland') && shown('.garland__switch'), theme + ': гирлянда и кнопка видны');
      assert.equal(window.getComputedStyle(app.$('.garland')).pointerEvents, 'none', 'сама гирлянда не ловит клики');
    }
    for (const accent of ['default', 'ocean', 'winter', 'autumn', 'anime']) {
      html.setAttribute('data-accent', accent);
      assert.ok(!shown('.garland'), accent + ': гирлянды и кнопки нет');
    }
    assert.ok(app.$('.topbar-settings') && app.$('[data-action="toggle-theme"]') && app.$('#courseToggle'), 'кнопки шапки и меню на месте');
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('четыре слоя включённых лампочек с ореолами из SVG поверх погашенной гирлянды, в обеих темах', () => {
  const off = fs.readFileSync(path.join(root, 'assets', 'newyear-garland.svg'), 'utf8');
  assert.match(off, /viewBox="0 0 168 30"/);
  assert.match(rule('.garland__layer--off'), /newyear-garland\.svg/);
  for (const color of COLORS) {
    const file = 'newyear-garland-lit-' + color + '.svg';
    const svg = fs.readFileSync(path.join(root, 'assets', file), 'utf8');
    assert.match(svg, /viewBox="0 0 168 30"/, file + ': та же плитка 168×30');
    assert.match(svg, /<radialGradient\b[\s\S]*<circle\b[^>]*fill="url\(#h\)"/, file + ': ореол — радиальный градиент');
    assert.doesNotMatch(svg, /<filter\b|<script\b|<animate\b|https?:\/\/(?!www\.w3\.org)/i, file + ': без фильтров и анимации внутри');
    assert.match(rule('.garland__layer--' + color), new RegExp(file.replace(/\./g, '\\.')), color + ': слой светлой темы');
    assert.match(rule('[data-theme="dark"] .garland__layer--' + color), new RegExp('(' + file.replace(/\./g, '\\.') + '.*){2}'), color + ': в тёмной теме ореол ярче');
  }
  assert.match(rule('.garland__layer'), /background-size: 168px 30px; background-repeat: repeat-x/);
  assert.ok(!fs.existsSync(path.join(root, 'assets', 'newyear-garland-glow.svg')), 'размытый слой свечения удалён');
  assert.doesNotMatch(css.replace(/\[data-accent="chess"\] \.topbar::after/g, ''), /\.topbar::after/, 'старой гирлянды-псевдоэлемента нет (клетчатая полоса «Шахмат» — отдельно)');
});

test('режим по умолчанию — медленное мигание; кнопка по кругу меняет шесть режимов, подпись и подсказка меняются', async () => {
  const app = await bootApp({ storage: newyear() });
  try {
    const button = app.$('.garland__switch');
    assert.equal(button.tagName, 'BUTTON');
    assert.equal(button.getAttribute('type'), 'button');
    assert.equal(button.textContent.trim(), '', 'без текстовой надписи');
    assert.equal(mode(app), 'slow-blink');
    assert.equal(label(app), 'Гирлянда: режим медленное мигание');
    assert.equal(app.window.localStorage.getItem(KEY), null, 'без нажатия ничего не сохраняется');
    for (let step = 1; step <= MODES.length; step++) {
      const i = (1 + step) % MODES.length;
      app.click(button);
      assert.equal(mode(app), MODES[i], 'шаг ' + step);
      assert.equal(label(app), 'Гирлянда: режим ' + NAMES[i]);
      assert.equal(app.window.localStorage.getItem(KEY), MODES[i]);
      assert.equal(app.$('.garland__tip').textContent, NAMES[i]);
      assert.ok(app.$('.garland__tip').classList.contains('is-visible'), 'подсказка с названием режима');
    }
    assert.equal(mode(app), 'slow-blink', 'после шестого режима — снова по кругу');
    await new Promise((resolve) => setTimeout(resolve, 1600));
    assert.ok(!app.$('.garland__tip').classList.contains('is-visible'), 'подсказка исчезает через 1,5 с');
    assert.match(rule('.garland__tip'), /position: absolute;[\s\S]*opacity: 0; pointer-events: none/, 'подсказка не ловит клики и не сдвигает вёрстку');
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});

test('выбранный режим восстанавливается после перезагрузки; неизвестное значение — режим по умолчанию', async () => {
  let app = await bootApp({ storage: newyear() });
  try {
    app.click('.garland__switch'); app.click('.garland__switch');
    assert.equal(mode(app), 'pair-slow');
    app = await app.reloaded();
    assert.equal(mode(app), 'pair-slow');
    assert.equal(label(app), 'Гирлянда: режим парами медленно');
  } finally { app.close(); }
  app = await bootApp({ storage: newyear({ [KEY]: 'disco' }) });
  try { assert.equal(mode(app), 'slow-blink'); } finally { app.close(); }
});

test('ключ режима не входит в облачную синхронизацию и офлайн-режим', () => {
  for (const file of ['js/study-snapshot.js', 'js/study-sync.js', 'js/offline-mode.js', 'sw.js']) {
    const target = path.join(root, file);
    if (fs.existsSync(target)) assert.doesNotMatch(fs.readFileSync(target, 'utf8'), /medzo-garland-mode/, file);
  }
});

test('«уменьшение движения»: кнопки нет, гирлянда горит постоянно, анимации только без него', async () => {
  const app = await bootApp({ storage: newyear({ [KEY]: 'chase-fast' }), reducedMotion: true });
  try {
    assert.equal(app.$('.garland__switch').hidden, true, 'кнопки нет');
    assert.equal(mode(app), 'steady', 'сохранённый режим не применяется');
    assert.equal(app.window.localStorage.getItem(KEY), 'chase-fast', 'сохранённый выбор не теряется');
  } finally { app.close(); }
  const reduce = css.match(/@media \(prefers-reduced-motion: reduce\) \{\n  \.garland__switch, \.garland__tip \{ display: none; \}\n\}/);
  assert.ok(reduce, 'в CSS кнопка скрыта при «уменьшении движения»');
  const animated = css.match(/@media \(prefers-reduced-motion: no-preference\) \{\n  \.garland\[data-garland-mode[\s\S]*?\n\}\n/);
  assert.ok(animated, 'анимации гирлянды — только внутри no-preference');
  const outside = css.replace(animated[0], '');
  assert.doesNotMatch(outside, /\.garland[^{]*\{[^}]*animation/, 'вне no-preference у гирлянды нет анимаций');
});

test('для каждого режима свои правила анимации, только opacity', () => {
  const block = css.match(/@media \(prefers-reduced-motion: no-preference\) \{\n  \.garland\[data-garland-mode[\s\S]*?\n\}\n/)[0];
  assert.doesNotMatch(block, /data-garland-mode="steady"/, 'постоянное свечение — без анимации');
  assert.match(block, /\[data-garland-mode="slow-blink"\] \.garland__layer--lit \{ animation: garland-blink 3\.2s /);
  assert.match(block, /\[data-garland-mode="pair-fast"\] \.garland__layer--lit \{ animation: garland-pair \.9s /);
  assert.match(block, /\[data-garland-mode="pair-slow"\] \.garland__layer--lit \{ animation: garland-pair 2\.8s /);
  assert.match(block, /\[data-garland-mode="pair-fast"\] :is\(\.garland__layer--green, \.garland__layer--blue\) \{ animation-delay: -\.45s; \}/, 'пары в противофазе');
  assert.match(block, /\[data-garland-mode="pair-slow"\] :is\(\.garland__layer--green, \.garland__layer--blue\) \{ animation-delay: -1\.4s; \}/);
  assert.match(block, /\[data-garland-mode="chase-slow"\] \{ --garland-step: 1\.1s; \}/);
  assert.match(block, /\[data-garland-mode="chase-fast"\] \{ --garland-step: \.3s; \}/);
  assert.match(block, /animation: garland-chase calc\(var\(--garland-step\) \* 4\)/);
  ['yellow', 'green', 'blue'].forEach((color, i) => assert.match(block, new RegExp('\\.garland__layer--' + color + ' \\{ animation-delay: calc\\(var\\(--garland-step\\) \\* -' + (3 - i) + '\\); \\}'), 'бег: ' + color));
  const frames = {};
  for (const [, name, body] of css.matchAll(/@keyframes (garland-\w+) \{([^\n]*)\}\n/g)) frames[name] = body;
  assert.deepEqual(Object.keys(frames).sort(), ['garland-blink', 'garland-chase', 'garland-pair']);
  for (const [name, body] of Object.entries(frames)) {
    assert.deepEqual([...new Set([...body.matchAll(/([a-z-]+):/g)].map(m => m[1]))], ['opacity'], name + ': только opacity');
  }
  assert.match(frames['garland-blink'], /opacity: 1;[\s\S]*opacity: \.35;/, 'мигание 1 ↔ 0.35');
  assert.match(frames['garland-pair'], /opacity: \.3;/);
  assert.match(frames['garland-chase'], /opacity: \.3;/);
  assert.doesNotMatch(block, /filter|blur|backdrop/);
});

test('кнопка: коробочка 22×13 с областью касания 44×44; скрипт подключён и кешируется офлайн', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  assert.match(html, /<button type="button" class="garland__switch" aria-label="Гирлянда: режим медленное мигание"><svg viewBox="0 0 22 13" aria-hidden="true"/);
  assert.match(html, /data-garland data-garland-mode="slow-blink"/);
  assert.equal((html.match(/class="garland__layer garland__layer--lit garland__layer--\w+"/g) || []).length, 4);
  assert.match(html, /<script src="js\/garland\.js\?v=\d{8}-\d+"><\/script>/);
  assert.match(sw, /'\.\/js\/garland\.js\?v=\d{8}-\d+'/);
  const box = rule('.garland__switch');
  assert.match(box, /width: 22px; height: 13px;/);
  assert.match(box, /pointer-events: auto/, 'кнопка — единственная интерактивная часть');
  assert.match(rule('.garland__switch::before'), /width: 44px; height: 44px;/);
  assert.doesNotMatch(box, /animation/, 'без анимации в покое');
});
