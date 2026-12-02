/* Единый лайтбокс: клик по любому рисунку контента открывает простое
   увеличение; служебные картинки, гистология, ссылки и кнопки не затрагиваются. */
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '..', 'js', 'image-zoom.js'), 'utf8');

function make() {
  const dialogs = [];
  function makeElement(tag) {
    return {
      tagName: tag, attrs: {}, listeners: {}, children: [], shown: false, removed: false, src: '', alt: '',
      setAttribute(k, v) { this.attrs[k] = String(v); },
      getAttribute(k) { return this.attrs[k]; },
      addEventListener(type, fn) { (this.listeners[type] || (this.listeners[type] = [])).push(fn); },
      appendChild(c) { this.children.push(c); return c; },
      append(...cs) { cs.forEach(c => this.appendChild(c)); },
      showModal() { this.shown = true; },
      close() { this.shown = false; },
      remove() { this.removed = true; },
    };
  }
  const document = {
    body: { appendChild(el) { dialogs.push(el); } },
    createElement: tag => makeElement(tag),
    clickHandlers: [],
    addEventListener(type, fn) { if (type === 'click') this.clickHandlers.push(fn); },
  };
  const window = {};
  vm.runInNewContext(source, { window, document });

  // Фейковая цель клика: img с набором предков; closest понимает
  // комбинированные селекторы через запятую, как в модуле.
  function clickImg({ src = 'img.webp', alt = 'Подпись', ancestors = [], srcProp }) {
    const img = makeElement('img');
    img.src = src;
    img.currentSrc = srcProp;
    img.alt = alt;
    img.closest = sel => {
      if (sel === 'img') return img;
      const parts = String(sel).split(',').map(s => s.trim());
      return parts.some(p => ancestors.includes(p)) ? ancestors.find(a => a === parts.find(p2 => p2 === a)) || {} : null;
    };
    const event = { target: { closest: sel => (sel === 'img' ? img : null) }, preventDefault() { this.prevented = true; } };
    document.clickHandlers.forEach(fn => fn(event));
    return { event, img };
  }

  return { document, dialogs, clickImg };
}

test('клик по рисунку контента открывает лайтбокс с подписью', () => {
  const { dialogs, clickImg } = make();
  const { event } = clickImg({ ancestors: ['#app'] });
  assert.equal(event.prevented, true);
  assert.equal(dialogs.length, 1);
  const dlg = dialogs[0];
  assert.equal(dlg.className, 'img-lightbox');
  assert.equal(dlg.shown, true);
  const img = dlg.children[0];
  assert.equal(img.src, 'img.webp');
  assert.equal(img.alt, 'Подпись');
  const caption = dlg.children[1];
  assert.equal(caption.textContent, 'Подпись');
  assert.equal(caption.hidden, false);
});

test('служебные зоны, гистология, ссылки и кнопки лайтбокс не открывают', () => {
  const { dialogs, clickImg } = make();
  for (const zone of ['.topbar', '.mobile-nav', '.topbar-profile', 'dialog', '.histo-view', '.histo-image-dialog', 'a[href]', 'button', '[data-zoom-skip]']) {
    clickImg({ ancestors: ['#app', zone] });
  }
  assert.equal(dialogs.length, 0, 'открытых лайтбоксов быть не должно');
  // Клик мимо картинки тоже ничего не делает.
  const noImg = { target: { closest: sel => null }, preventDefault() {} };
  make2: {
    const { document: doc2, dialogs: d2 } = make();
    doc2.clickHandlers.forEach(fn => fn(noImg));
    assert.equal(d2.length, 0);
  }
});

test('картинка вне основного контента не увеличивается; повторный вызов заменяет диалог', () => {
  const { dialogs, clickImg } = make();
  clickImg({ ancestors: [] });
  assert.equal(dialogs.length, 0, 'img вне .view/#app игнорируется');
  clickImg({ ancestors: ['#app'], src: 'a.webp' });
  clickImg({ ancestors: ['#app'], src: 'b.webp', srcProp: 'b-real.webp' });
  assert.equal(dialogs.length, 2);
  assert.equal(dialogs[0].removed, true, 'первый диалог закрыт');
  assert.equal(dialogs[1].children[0].src, 'b-real.webp', 'используется currentSrc');
});

test('клик и cancel (Esc) закрывают лайтбокс; API open/close доступен представлениям', () => {
  // Отдельный контекст, чтобы поймать window.MedzoImageZoom.
  const dialogs = [];
  function makeElement(tag) {
    return {
      tagName: tag, listeners: {}, children: [], shown: false, removed: false, src: '', alt: '',
      setAttribute(k, v) { this.attrs = this.attrs || {}; this.attrs[k] = String(v); },
      addEventListener(type, fn) { (this.listeners[type] || (this.listeners[type] = [])).push(fn); },
      appendChild(c) { this.children.push(c); return c; },
      append(...cs) { cs.forEach(c => this.appendChild(c)); },
      showModal() { this.shown = true; },
      close() { this.shown = false; },
      remove() { this.removed = true; },
    };
  }
  const document = {
    body: { appendChild(el) { dialogs.push(el); } },
    createElement: tag => makeElement(tag),
    clickHandlers: [],
    addEventListener(type, fn) { if (type === 'click') this.clickHandlers.push(fn); },
  };
  const window = {};
  vm.runInNewContext(source, { window, document });
  assert.equal(typeof window.MedzoImageZoom.open, 'function');
  assert.equal(typeof window.MedzoImageZoom.close, 'function');

  window.MedzoImageZoom.open('x.webp', 'Alt');
  const dlg = dialogs[0];
  assert.equal(dlg.shown, true);
  // Клики по диалогу, крестик-кнопки нет — закрытие любым кликом внутри.
  dlg.listeners.click.forEach(fn => fn({ target: dlg }));
  assert.equal(dlg.removed, true);
  assert.equal(dlg.shown, false);

  // Esc: событие cancel отменяет стандартное поведение и закрывает.
  window.MedzoImageZoom.open('y.webp', '');
  const dlg2 = dialogs[1];
  assert.equal(dlg2.children[1].hidden, true, 'без подписи caption скрыт');
  let prevented = false;
  dlg2.listeners.cancel.forEach(fn => fn({ preventDefault() { prevented = true; } }));
  assert.equal(prevented, true);
  assert.equal(dlg2.removed, true);
});

test('подключение: скрипт на странице, в кэше, курсор-лупа и стили лайтбокса', () => {
  const root = path.join(__dirname, '..');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'css', 'styles.css'), 'utf8');
  const myology = fs.readFileSync(path.join(root, 'js', 'views-myology.js'), 'utf8');
  const oral = fs.readFileSync(path.join(root, 'js', 'views-anatomy-oral.js'), 'utf8');
  assert.match(html, /<script src="js\/image-zoom\.js\?v=/);
  assert.match(sw, /'\.\/js\/image-zoom\.js\?v=/);
  assert.match(css, /\.img-lightbox \{/);
  assert.match(css, /\.view img \{ cursor: zoom-in; \}/);
  assert.match(css, /\.histo-view img/);
  // Миология использует общий лайтбокс вместо своего просмотрщика.
  assert.match(myology, /MedzoImageZoom\.open\(src, alt\)/);
  assert.doesNotMatch(myology, /myoImageViewer|myo-viewer/);
  // Фото билета больше не открывается в новой вкладке — через лайтбокс.
  assert.doesNotMatch(oral, /oral-image-link|target="_blank"[^>]*oral-ticket-image/);
  assert.match(css, /\.img-lightbox__caption/);
});
