/* Полный экран на телефонах и планшетах по всему сайту (js/fullscreen.js):
   первое касание разворачивает страницу (браузер требует жест), осознанное
   выключение запоминается, в Telegram — WebApp.requestFullscreen (8.0+) и
   запрет свайпа, закрывающего Mini App посреди теста. На десктопе ничего. */
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'js', 'fullscreen.js'), 'utf8');

function make({ coarse = true, standalone = false, telegramLaunch = false, store = {} } = {}) {
  const listeners = {};
  const classes = new Set();
  let requests = 0, exits = 0;
  const document = {
    fullscreenElement: null,
    documentElement: {
      classList: { toggle(c, on) { if (on) classes.add(c); else classes.delete(c); } },
      requestFullscreen() { requests++; document.fullscreenElement = document.documentElement; return Promise.resolve(); },
    },
    exitFullscreen() { exits++; document.fullscreenElement = null; return Promise.resolve(); },
    querySelectorAll: () => [],
    addEventListener(type, fn) { (listeners[type] || (listeners[type] = [])).push(fn); },
  };
  const localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; },
  };
  const window = {
    MedzoTelegramLaunch: telegramLaunch || undefined,
    navigator: {},
    matchMedia: (q) => ({ matches: q.includes('pointer: coarse') ? coarse : q.includes('standalone') ? standalone : false }),
  };
  vm.runInNewContext(source, { window, document, localStorage, setTimeout: (fn) => fn(), Promise });
  const tap = () => (listeners.pointerup || []).forEach(fn => fn({ target: { closest: () => null } }));
  return { fs: window.MedzoFullscreen, document, store, classes, tap, requests: () => requests, exits: () => exits };
}

const flush = () => new Promise(resolve => setImmediate(resolve));

test('на телефоне первое касание разворачивает страницу на весь экран', async () => {
  const t = make();
  assert.equal(t.fs.autoEligible(), true);
  t.tap();
  await flush();
  assert.equal(t.requests(), 1);
  assert.equal(t.fs.active(), true);
  assert.ok(t.classes.has('is-fullscreen'));
  t.tap();
  assert.equal(t.requests(), 1, 'уже развёрнуто — повторно не просим');
});

test('на десктопе и в установленном приложении автоматического полного экрана нет', () => {
  const desktop = make({ coarse: false });
  desktop.tap();
  assert.equal(desktop.requests(), 0);
  const pwa = make({ standalone: true });
  assert.equal(pwa.fs.supported(), false);
  pwa.tap();
  assert.equal(pwa.requests(), 0);
});

test('осознанное выключение запоминается; включение в настройках снимает запрет', async () => {
  const t = make();
  t.tap();
  await flush();
  t.fs.toggle();
  assert.equal(t.exits(), 1);
  assert.equal(t.store['medzo-fullscreen-off'], '1');
  assert.equal(t.fs.preferred(), false);
  t.tap();
  assert.equal(t.requests(), 1, 'после выключения касание не разворачивает');
  t.fs.setPreferred(true);
  await flush();
  assert.equal(t.fs.preferred(), true);
  assert.equal(t.requests(), 2);
});

test('Telegram Mini App: requestFullscreen 8.0+, отключение вертикальных свайпов', () => {
  const t = make({ telegramLaunch: true });
  let fullscreen = 0, swipes = 0;
  const events = {};
  const app = {
    initData: 'x', platform: 'android', isFullscreen: false,
    isVersionAtLeast: (v) => v === '8.0',
    requestFullscreen() { fullscreen++; },
    disableVerticalSwipes() { swipes++; },
    onEvent(name, fn) { events[name] = fn; },
  };
  assert.equal(t.fs.supported(), false, 'до SDK браузерный Fullscreen в Telegram не используем');
  t.fs.telegramReady(app);
  assert.equal(fullscreen, 1);
  assert.equal(swipes, 1);
  assert.equal(typeof events.fullscreenChanged, 'function');
  app.isFullscreen = true;
  events.fullscreenChanged();
  assert.ok(t.classes.has('tg-fullscreen'));
  // Telegram Desktop и старые клиенты — без полного экрана.
  const old = make({ telegramLaunch: true });
  let asked = 0;
  old.fs.telegramReady({ initData: 'x', platform: 'tdesktop', isVersionAtLeast: () => true, requestFullscreen() { asked++; } });
  assert.equal(asked, 0);
});

test('подключение: скрипт до фокус-режима, в кэше; Telegram-хук в study-sync, переключатель в настройках', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  const sync = fs.readFileSync(path.join(root, 'js', 'study-sync.js'), 'utf8');
  const pages = fs.readFileSync(path.join(root, 'js', 'views-pages.js'), 'utf8');
  assert.ok(html.indexOf('js/fullscreen.js?v=') > -1 && html.indexOf('js/fullscreen.js?v=') < html.indexOf('js/focus-mode.js?v='));
  assert.match(sw, /'\.\/js\/fullscreen\.js\?v=/);
  assert.match(sync, /MedzoFullscreen\.telegramReady\(/);
  assert.match(pages, /data-fullscreen-pref/);
  assert.match(pages, /MedzoFullscreen\.setPreferred\(e\.target\.checked\)/);
});
