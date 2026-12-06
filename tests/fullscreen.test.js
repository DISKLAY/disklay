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

function make({ coarse = true, standalone = false, telegramLaunch = false, store = {}, session = {}, search = '', referrer = '', minimalUi = false, bounce = false, reject = false, orientation = 'portrait-primary', lock = 'ok' } = {}) {
  const listeners = {};
  const classes = new Set();
  let requests = 0, exits = 0;
  const locks = [], unlocks = [];
  // screen.orientation: lock() разрешён только в полном экране, как в Chrome на Android.
  const screenOrientation = lock === 'none' ? undefined : {
    type: orientation,
    lock(type) {
      locks.push(type);
      if (lock === 'reject' || !document.fullscreenElement) return Promise.reject(Object.assign(new Error('no'), { name: 'NotSupportedError' }));
      return Promise.resolve();
    },
    unlock() { unlocks.push(1); },
    addEventListener() {},
  };
  const document = {
    fullscreenElement: null,
    documentElement: {
      classList: { toggle(c, on) { if (on) classes.add(c); else classes.delete(c); } },
      requestFullscreen() {
        requests++;
        if (reject) return Promise.reject(new TypeError('denied'));
        document.fullscreenElement = document.documentElement;
        // Окно сразу выкидывает страницу из полного экрана (как окно PWA).
        if (bounce) setImmediate(() => { document.fullscreenElement = null; (listeners.fullscreenchange || []).forEach(fn => fn()); });
        return Promise.resolve();
      },
    },
    exitFullscreen() { exits++; document.fullscreenElement = null; return Promise.resolve(); },
    referrer,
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
    matchMedia: (q) => ({ matches: q.includes('pointer: coarse') ? coarse : q.includes('standalone') ? standalone : q.includes('minimal-ui') ? minimalUi : false }),
    location: { search },
    screen: { orientation: screenOrientation },
    sessionStorage: { getItem: (k) => (k in session ? session[k] : null), setItem: (k, v) => { session[k] = String(v); }, removeItem: (k) => { delete session[k]; } },
  };
  vm.runInNewContext(source, { window, document, localStorage, setTimeout: (fn) => fn(), Promise });
  const tap = () => (listeners.pointerup || []).forEach(fn => fn({ target: { closest: () => null } }));
  return { fs: window.MedzoFullscreen, document, store, session, classes, tap, requests: () => requests, exits: () => exits, locks, unlocks };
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
    lockOrientation() { orientation.push('lock'); },
    unlockOrientation() { orientation.push('unlock'); },
  };
  const orientation = [];
  assert.equal(t.fs.supported(), false, 'до SDK браузерный Fullscreen в Telegram не используем');
  t.fs.telegramReady(app);
  assert.equal(fullscreen, 1);
  assert.equal(swipes, 1);
  assert.equal(typeof events.fullscreenChanged, 'function');
  assert.deepEqual(orientation, ['lock'], 'ориентация фиксируется до входа и не снимается, пока Telegram разворачивает окно');
  app.isFullscreen = true;
  events.fullscreenChanged();
  assert.ok(t.classes.has('tg-fullscreen'));
  app.isFullscreen = false;
  events.fullscreenChanged();
  assert.deepEqual(orientation, ['lock', 'unlock'], 'после выхода из полного экрана поворот снова свободен');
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

test('PWA, открытое по start_url ?source=pwa или из android-app://, не просит полный экран — и помнит это до конца сессии', () => {
  for (const options of [{ search: '?source=pwa' }, { referrer: 'android-app://org.chromium.webapk.a1/' }, { minimalUi: true }]) {
    const t = make(options);
    assert.equal(t.fs.installed(), true);
    assert.equal(t.fs.supported(), false);
    t.tap(); t.tap();
    assert.equal(t.requests(), 0, JSON.stringify(options));
  }
  const first = make({ search: '?source=pwa' });
  const later = make({ session: first.session });
  assert.equal(later.fs.installed(), true, 'после перехода без метки — всё ещё приложение');
});

test('если окно сразу выкидывает из полного экрана, касания больше не дёргают экран', async () => {
  const t = make({ bounce: true });
  t.tap();
  await flush(); await flush();
  assert.equal(t.requests(), 1);
  assert.equal(t.fs.active(), false);
  assert.equal(t.fs.autoEligible(), false);
  for (let i = 0; i < 5; i++) t.tap();
  await flush();
  assert.equal(t.requests(), 1, 'без повторных запросов на каждом нажатии');
  assert.equal(t.session['medzo-fullscreen-auto-off'], '1');
  // Осознанное включение в настройках снимает запрет.
  t.fs.setPreferred(true);
  assert.equal(t.requests(), 2);
});

test('отказ браузера: после двух неудач автоматический запрос выключается на сессию', async () => {
  const t = make({ reject: true });
  t.tap(); await flush();
  t.tap(); await flush();
  t.tap(); await flush();
  assert.equal(t.requests(), 2);
  assert.equal(t.session['medzo-fullscreen-auto-off'], '1');
});

test('пока запрос в пути, повторные касания его не дублируют', () => {
  const t = make();
  t.tap(); t.tap(); t.tap();
  assert.equal(t.requests(), 1);
});

test('манифест: start_url с меткой PWA, id сохраняет прежнюю идентичность установленного приложения', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.webmanifest'), 'utf8'));
  assert.equal(manifest.start_url, './?source=pwa');
  assert.equal(manifest.id, './');
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.orientation, 'portrait', 'установленное приложение не поворачивается');
});

test('ориентация: после входа в полный экран телефон остаётся в портрете', async () => {
  const t = make();
  t.tap();
  await flush(); await flush();
  assert.deepEqual(t.locks, ['portrait']);
  assert.equal(t.fs.orientation(), 'portrait');
  // Выход кнопкой снимает фиксацию.
  t.fs.toggle();
  assert.equal(t.unlocks.length, 1);
  assert.ok(t.fs.events().some(e => e.type === 'orientation-lock' && e.detail === 'portrait'));
});

test('ориентация: планшет, который держат горизонтально, фиксируется в альбомной, а не крутится', async () => {
  const t = make({ orientation: 'landscape-primary' });
  t.tap();
  await flush(); await flush();
  assert.deepEqual(t.locks, ['landscape']);
});

test('ориентация: lock() не поддерживается или отказывает — полный экран всё равно работает', async () => {
  for (const lock of ['reject', 'none']) {
    const t = make({ lock });
    t.tap();
    await flush(); await flush();
    assert.equal(t.fs.active(), true, lock);
    assert.equal(t.fs.autoEligible(), true, 'отказ фиксации не считается отказом полного экрана');
    t.fs.toggle();
    assert.equal(t.unlocks.length, 0, 'снимать нечего');
  }
});

test('ориентация: системный выход из полного экрана снимает фиксацию', async () => {
  const t = make();
  t.tap();
  await flush(); await flush();
  t.document.fullscreenElement = null;
  t.fs.sync();
  assert.equal(t.unlocks.length, 1);
});

test('PWA: ни кнопка, ни настройки не просят полный экран и не трогают ориентацию', async () => {
  const t = make({ standalone: true });
  t.fs.toggle();
  t.fs.setPreferred(true);
  await t.fs.request();
  await flush();
  assert.equal(t.requests(), 0);
  assert.deepEqual(t.locks, []);
});
