/* Единый просмотрщик картинок (js/image-zoom.js), по образцу гистологического:
   клик по рисунку контента открывает его на весь экран; колесо мыши приближает
   к точке под курсором, захват мыши двигает; кнопки −/+/«Вписать», листание
   соседних рисунков, закрытие крестиком, Esc и кликом по фону. Гистология,
   ссылки, кнопки и служебные картинки не затрагиваются. */
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'js', 'image-zoom.js'), 'utf8');

/* Минимальный DOM: элементы диалога создаются по селектору при первом
   querySelector — этого достаточно, чтобы гонять настоящий код модуля. */
function stub(props) {
  const el = Object.assign({
    attrs: {}, listeners: {}, dataset: {}, style: {}, hidden: false, disabled: false, textContent: '',
    scrollLeft: 0, scrollTop: 0, clientWidth: 800, clientHeight: 600, removed: false, open: false,
    rect: { left: 0, top: 0, width: 800, height: 600 },
    classList: { set: new Set(), toggle(c, on) { if (on) this.set.add(c); else this.set.delete(c); }, contains(c) { return this.set.has(c); } },
    kids: {},
    setAttribute(k, v) { this.attrs[k] = String(v); if (k === 'open') this.open = true; },
    getAttribute(k) { return this.attrs[k]; },
    addEventListener(type, fn) { (this.listeners[type] || (this.listeners[type] = [])).push(fn); },
    removeEventListener() {},
    fire(type, event) { (this.listeners[type] || []).forEach(fn => fn(Object.assign({ type, preventDefault() { this.defaultPrevented = true; } }, event))); },
    getBoundingClientRect() { return this.rect; },
    setPointerCapture() {}, focus() {}, remove() { this.removed = true; },
    closest(sel) { return sel === '[data-iv]' && this.dataset.iv ? this : null; },
    querySelector(sel) {
      if (!this.kids[sel]) {
        const kid = stub();
        const iv = /data-iv="(\w+)"/.exec(sel);
        if (iv) kid.dataset.iv = iv[1];
        if (sel === 'img') Object.assign(kid, { complete: false, naturalWidth: 0, naturalHeight: 0, src: '', alt: '' });
        this.kids[sel] = kid;
      }
      return this.kids[sel];
    },
  }, props || {});
  return el;
}

function make() {
  const dialogs = [];
  const docListeners = {};
  const document = {
    activeElement: null,
    body: { appendChild(el) { dialogs.push(el); return el; } },
    createElement: () => {
      const d = stub({ showModal() { this.open = true; }, close() { this.open = false; } });
      // Картинку ищут у сцены: stage.querySelector('img').
      const stage = d.querySelector('.img-viewer__stage');
      d.image = stage.querySelector('img');
      d.viewport = d.querySelector('.img-viewer__viewport');
      d.viewport.rect = { left: 0, top: 0, width: 800, height: 600 };
      return d;
    },
    addEventListener(type, fn) { (docListeners[type] || (docListeners[type] = [])).push(fn); },
  };
  const winListeners = {};
  const window = { addEventListener(type, fn) { (winListeners[type] || (winListeners[type] = [])).push(fn); }, removeEventListener() {} };
  vm.runInNewContext(source, { window, document, Date, Math, Map, Array, Number });
  const api = window.MedzoImageZoom;
  const current = () => dialogs[dialogs.length - 1];
  // Картинка загрузилась: 1000×500, вписывается в 800×600 → 800×400.
  const load = (d = current()) => { Object.assign(d.image, { complete: true, naturalWidth: 1000, naturalHeight: 500 }); d.image.fire('load'); };
  const click = (target) => current().fire('click', { target });
  return { api, dialogs, current, load, click, document, docListeners, winListeners };
}

/* Фейковая картинка страницы с предками: closest понимает списки через запятую. */
function pageImg({ src = 'a.webp', alt = 'Подпись', ancestors = [], group = null }) {
  const img = { src, alt, hidden: false, currentSrc: '', getAttribute: () => src, isConnected: true, focus() {} };
  img.closest = (sel) => {
    if (sel === 'img') return img;
    if (sel === '[data-zoom-group]') return group;
    if (sel === 'figure') return null;
    const wanted = sel.split(',').map(s => s.trim());
    return ancestors.find(a => wanted.includes(a)) ? { querySelectorAll: () => [img] } : null;
  };
  return img;
}

test('API: open/close/openFrom/isOpen и чистая функция зума доступны представлениям', () => {
  const { api } = make();
  for (const name of ['open', 'close', 'openFrom', 'isOpen', 'zoomAround', 'collect', 'zoomable']) assert.equal(typeof api[name], 'function', name);
  assert.equal(api.isOpen(), false);
});

test('open(src, alt): полноэкранный диалог с картинкой и подписью; повторный вызов заменяет его', () => {
  const t = make();
  t.api.open('pic.webp', 'Плечевая кость');
  const d = t.current();
  assert.equal(d.className, 'img-viewer');
  assert.equal(d.open, true);
  assert.equal(d.image.src, 'pic.webp');
  assert.equal(d.image.alt, 'Плечевая кость');
  assert.equal(d.querySelector('[data-iv-caption]').textContent, 'Плечевая кость');
  assert.equal(t.api.isOpen(), true);
  t.api.open('other.webp');
  assert.equal(d.removed, true, 'прежний диалог убран');
  assert.equal(t.dialogs.length, 2);
  assert.equal(t.current().querySelector('[data-iv-caption]').hidden, true, 'без подписи — подписи нет');
});

test('колесо мыши приближает, но не уменьшает меньше «вписанного» и не больше 600 %', () => {
  const t = make();
  t.api.open('pic.webp');
  t.load();
  const d = t.current();
  assert.equal(d.querySelector('.img-viewer__stage').style.width, '800px');
  d.viewport.fire('wheel', { deltaY: -100, clientX: 400, clientY: 300 });
  assert.equal(d.querySelector('[data-iv-level]').textContent, '125%');
  assert.equal(d.classList.contains('is-zoomed'), true);
  for (let i = 0; i < 30; i++) d.viewport.fire('wheel', { deltaY: -100, clientX: 400, clientY: 300 });
  assert.equal(d.querySelector('[data-iv-level]').textContent, '600%');
  assert.equal(d.querySelector('[data-iv="in"]').disabled, true);
  for (let i = 0; i < 40; i++) d.viewport.fire('wheel', { deltaY: 100, clientX: 400, clientY: 300 });
  assert.equal(d.querySelector('[data-iv-level]').textContent, '100%');
  assert.equal(d.querySelector('[data-iv="out"]').disabled, true);
  assert.equal(d.classList.contains('is-zoomed'), false);
});

test('зум за курсором: точка под колесом остаётся на месте', () => {
  const { api } = make();
  // Сцена 800×400 по центру окна 800×600 (сверху 100 px), курсор в её правой четверти.
  const r = api.zoomAround({
    next: 2, fitWidth: 800, fitHeight: 400, x: 600, y: 300,
    stageLeft: 0, stageTop: 100, stageWidth: 800, stageHeight: 400,
    viewLeft: 0, viewTop: 0, viewWidth: 800, viewHeight: 600,
  });
  assert.equal(r.width, 1600);
  assert.equal(r.height, 800);
  // Точка 75 % по ширине: 1200 px сцены минус 600 px курсора = 600 прокрутки.
  assert.equal(r.scrollLeft, 600);
  assert.equal(r.scrollTop, 100);
  const clamped = api.zoomAround({ next: 50, fitWidth: 100, fitHeight: 100, x: 0, y: 0, stageLeft: 0, stageTop: 0, stageWidth: 100, stageHeight: 100, viewLeft: 0, viewTop: 0, viewWidth: 800, viewHeight: 600 });
  assert.equal(clamped.scale, 6);
});

test('перетаскивание двигает увеличенную картинку; клик после переноса не закрывает', () => {
  const t = make();
  t.api.open('pic.webp');
  t.load();
  const d = t.current(), v = d.viewport;
  d.querySelector('[data-iv="in"]').dataset.iv = 'in';
  t.click(d.querySelector('[data-iv="in"]'));
  v.scrollLeft = 200; v.scrollTop = 100;
  v.fire('pointerdown', { pointerId: 1, pointerType: 'mouse', button: 0, clientX: 300, clientY: 300 });
  v.fire('pointermove', { pointerId: 1, clientX: 250, clientY: 280 });
  assert.equal(v.scrollLeft, 250);
  assert.equal(v.scrollTop, 120);
  v.fire('pointerup', { pointerId: 1, pointerType: 'mouse', clientX: 250, clientY: 280 });
  t.click(v);
  assert.equal(t.api.isOpen(), true, 'отпускание после переноса — не клик');
});

test('крестик, Esc и клик по фону на 100 % закрывают просмотр', () => {
  const t = make();
  t.api.open('pic.webp'); t.load();
  t.click(t.current().querySelector('[data-iv="close"]'));
  assert.equal(t.api.isOpen(), false);
  t.api.open('pic.webp'); t.load();
  const esc = {};
  t.current().fire('cancel', esc);
  assert.equal(t.api.isOpen(), false);
  assert.equal(esc.defaultPrevented, undefined, 'событие передаётся копией');
  t.api.open('pic.webp'); t.load();
  t.click(t.current());
  assert.equal(t.api.isOpen(), false);
  // Переход на другой экран тоже закрывает.
  t.api.open('pic.webp');
  t.winListeners.hashchange.forEach(fn => fn());
  assert.equal(t.api.isOpen(), false);
});

test('несколько рисунков: счётчик, стрелки и клавиши листают, на краях кнопки выключены', () => {
  const t = make();
  t.api.open([{ src: '1.webp', caption: 'Первый' }, { src: '2.webp', caption: 'Второй' }, { src: '3.webp' }], 1);
  const d = t.current();
  assert.equal(d.querySelector('[data-iv-count]').textContent, '2 / 3');
  assert.equal(d.image.src, '2.webp');
  t.click(d.querySelector('[data-iv="next"]'));
  assert.equal(d.image.src, '3.webp');
  assert.equal(d.querySelector('[data-iv="next"]').disabled, true);
  d.fire('keydown', { key: 'ArrowLeft' });
  d.fire('keydown', { key: 'ArrowLeft' });
  assert.equal(d.querySelector('[data-iv-caption]').textContent, 'Первый');
  assert.equal(d.querySelector('[data-iv="prev"]').disabled, true);
  t.api.open('single.webp');
  assert.equal(t.current().querySelector('[data-iv="prev"]').hidden, true, 'у одиночной картинки стрелок нет');
});

test('клик по рисунку контента открывает просмотр; гистология, ссылки, кнопки и шапка — нет', () => {
  const t = make();
  const onClick = t.docListeners.click[0];
  const fire = (img) => { const e = { target: img, prevented: false, preventDefault() { this.prevented = true; } }; onClick(e); return e; };
  const content = pageImg({ src: 'bone.webp', alt: 'Кость', ancestors: ['#app'] });
  const e = fire(content);
  assert.equal(e.prevented, true);
  assert.equal(t.current().image.src, 'bone.webp');
  t.api.close();
  for (const zone of ['.histo-view', 'a[href]', '.topbar', 'dialog', '[data-zoom-skip]']) {
    const before = t.dialogs.length;
    fire(pageImg({ ancestors: ['#app', zone] }));
    assert.equal(t.dialogs.length, before, zone);
  }
  const inButton = pageImg({ ancestors: ['#app', 'button'] });
  const before = t.dialogs.length;
  fire(inButton);
  assert.equal(t.dialogs.length, before, 'картинка-кнопка решает сама');
  assert.equal(t.api.zoomable(pageImg({ ancestors: [] })), false, 'вне #app — не увеличивается');
});

test('подключение: скрипт на странице и в кэше, стили просмотрщика, миология открывает через openFrom', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'css', 'styles.css'), 'utf8');
  assert.match(html, /<script src="js\/image-zoom\.js\?v=/);
  assert.match(sw, /'\.\/js\/image-zoom\.js\?v=/);
  assert.match(css, /\.view img \{ cursor: zoom-in; \}/);
  assert.match(css, /\.img-viewer__viewport \{[^}]*overflow: auto;/);
  assert.match(css, /\.img-viewer\.is-zoomed \.img-viewer__viewport \{ cursor: grab; \}/);
  assert.doesNotMatch(css, /img-lightbox/);
  assert.match(fs.readFileSync(path.join(root, 'js', 'views-myology.js'), 'utf8'), /MedzoImageZoom\.openFrom\(img\)/);
});
