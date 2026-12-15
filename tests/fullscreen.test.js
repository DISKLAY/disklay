/* Полный экран на телефонах и планшетах по всему сайту (js/fullscreen.js):
   самое первое касание на устройстве разворачивает страницу (браузер требует
   жест), случайный выход возвращается касанием, выход кнопкой или Esc — нет,
   шторка уведомлений не дёргает раскладку, кнопка в шапке, в Telegram — WebApp.requestFullscreen (8.0+) и
   запрет свайпа, закрывающего Mini App посреди теста. На десктопе ничего. */
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'js', 'fullscreen.js'), 'utf8');

function make({ coarse = true, standalone = false, telegramLaunch = false, store = {}, session = {}, search = '', referrer = '', minimalUi = false, bounce = false, reject = false, orientation = 'portrait-primary', lock = 'ok', manualTimers = false, buttons = [], focused = true, framed = false } = {}) {
  const listeners = {};
  const winListeners = {};
  const timers = [];
  const opened = [];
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
    // Фрейм без allow="fullscreen": браузер сообщает fullscreenEnabled = false.
    fullscreenEnabled: framed ? false : undefined,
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
    querySelectorAll: (sel) => (sel === '[data-fullscreen-toggle]' ? buttons : []),
    hasFocus: () => focused,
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
    location: { search, href: 'https://medzo.test/#/' },
    open: (...args) => { opened.push(args); },
    screen: { orientation: screenOrientation },
    addEventListener(type, fn) { (winListeners[type] || (winListeners[type] = [])).push(fn); },
    sessionStorage: { getItem: (k) => (k in session ? session[k] : null), setItem: (k, v) => { session[k] = String(v); }, removeItem: (k) => { delete session[k]; } },
  };
  // Часы теста: «прошло время» без настоящего ожидания (порог отскока — 2 с).
  let clock = 1e12;
  const FakeDate = { now: () => clock };
  const setTimeout = manualTimers ? (fn) => { timers.push(fn); } : (fn) => fn();
  window.self = window;
  window.top = framed ? {} : window;
  vm.runInNewContext(source, { window, document, localStorage, setTimeout, Promise, Date: FakeDate });
  const runTimers = () => { while (timers.length) timers.shift()(); };
  const fire = (type, event) => (listeners[type] || []).forEach(fn => fn(event || {}));
  const blur = () => { focused = false; (winListeners.blur || []).forEach(fn => fn({})); };
  const focus = () => { focused = true; };
  // Браузер вернул полный экран сам (короткий провал под шторкой).
  const systemReturn = () => { document.fullscreenElement = document.documentElement; fire('fullscreenchange'); };
  const tap = () => (listeners.pointerup || []).forEach(fn => fn({ target: { closest: () => null } }));
  // Выход, который начали не мы: шторка, системный жест, браузер.
  const systemExit = () => { document.fullscreenElement = null; (listeners.fullscreenchange || []).forEach(fn => fn()); };
  return { fs: window.MedzoFullscreen, document, store, session, classes, tap, opened, systemExit, systemReturn, runTimers, pendingTimers: () => timers.length, fire, blur, focus, advance: (ms) => { clock += ms; }, listeners, window, requests: () => requests, exits: () => exits, locks, unlocks };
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

test('выход кнопкой не возвращается; случайный выход возвращается следующим касанием', async () => {
  const t = make();
  t.tap();
  await flush();
  assert.equal(t.store['medzo-fullscreen-auto-done'], '1', 'первый автоматический вход отмечен');
  assert.equal(t.session['medzo-fullscreen-wanted'], '1');
  // Шторка уведомлений / системный жест: браузер вышел сам.
  t.advance(60000);
  t.systemExit();
  t.tap();
  await flush();
  assert.equal(t.requests(), 2, 'следующее касание вернуло полный экран');
  // Человек вышел кнопкой — больше не навязываем.
  t.fs.toggle();
  assert.equal(t.exits(), 1);
  assert.equal(t.session['medzo-fullscreen-wanted'], undefined);
  t.tap(); t.tap();
  await flush();
  assert.equal(t.requests(), 2, 'после выхода кнопкой касания не разворачивают');
  assert.equal(t.store['medzo-fullscreen-off'], undefined, 'выход кнопкой — не отказ от автоматики');
  // Кнопка снова включает — и случайный выход опять возвращается.
  t.fs.toggle();
  await flush();
  assert.equal(t.requests(), 3);
  t.advance(60000);
  t.systemExit();
  t.tap();
  await flush();
  assert.equal(t.requests(), 4);
});

test('авто-вход только один раз на устройстве: новая сессия не разворачивает, перезагрузка вкладки — возвращает', async () => {
  const first = make();
  first.tap();
  await flush();
  assert.equal(first.requests(), 1);
  // Новая сессия (другая вкладка, перезапуск браузера): sessionStorage пуст.
  const later = make({ store: first.store });
  assert.equal(later.fs.autoEligible(), false);
  later.tap();
  await flush();
  assert.equal(later.requests(), 0, 'сами больше не просим');
  later.fs.toggle();
  await flush();
  assert.equal(later.requests(), 1, 'кнопка работает всегда');
  // Перезагрузка той же вкладки, пока человек был в полном экране, — непреднамеренный выход.
  const reloaded = make({ store: first.store, session: later.session });
  reloaded.tap();
  await flush();
  assert.equal(reloaded.requests(), 1, 'после перезагрузки первое касание возвращает режим');
});

test('настройки управляют только автоматикой: выключено — ни первого входа, ни возврата; кнопка работает', async () => {
  const t = make({ store: { 'medzo-fullscreen-off': '1' } });
  assert.equal(t.fs.preferred(), false);
  t.tap();
  await flush();
  assert.equal(t.requests(), 0);
  t.fs.toggle();
  await flush();
  assert.equal(t.requests(), 1, 'кнопка');
  t.advance(60000);
  t.systemExit();
  t.tap();
  await flush();
  assert.equal(t.requests(), 1, 'без автоматики случайный выход не возвращается');
  t.fs.setPreferred(true);
  assert.equal(t.requests(), 1, 'переключатель сам режим не включает');
  t.tap();
  await flush();
  assert.equal(t.requests(), 2, 'автоматика снова возвращает режим');
  t.fs.setPreferred(false);
  assert.equal(t.exits(), 0, 'и не выключает');
  assert.equal(t.store['medzo-fullscreen-off'], '1');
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

test('Telegram до загрузки SDK: кнопка видна сразу по параметрам запуска, нажатие не трогает браузерный Fullscreen', () => {
  const params = (platform, version) => ({ __telegram__initParams: JSON.stringify({ tgWebAppData: 'x', tgWebAppPlatform: platform, tgWebAppVersion: version }) });
  const button = { hidden: true, setAttribute() {}, getAttribute() {}, hasAttribute: () => true };
  const t = make({ telegramLaunch: true, session: params('ios', '8.0'), buttons: [button], store: { 'medzo-fullscreen-off': '1' } });
  assert.equal(t.fs.supported(), true);
  assert.equal(button.hidden, false, 'кнопка в шапке показана до SDK');
  t.fs.toggle();
  assert.equal(t.requests(), 0, 'requestFullscreen документа в Mini App не зовём');
  assert.equal(t.store['medzo-fullscreen-off'], undefined, 'нажатие снимает отказ — SDK развернёт окно');
  let asked = 0;
  t.fs.telegramReady({ initData: 'x', platform: 'ios', isFullscreen: false, isVersionAtLeast: () => true, requestFullscreen() { asked++; } });
  assert.equal(asked, 1);
  // Старый клиент и Telegram Desktop — кнопки нет и до SDK.
  assert.equal(make({ telegramLaunch: true, session: params('android', '7.10') }).fs.supported(), false);
  assert.equal(make({ telegramLaunch: true, session: params('tdesktop', '8.0') }).fs.supported(), false);
});

test('Telegram в полном экране: отступ под кнопки клиента — у липкой шапки, а не у body', () => {
  const css = fs.readFileSync(path.join(root, 'css', 'styles.css'), 'utf8');
  assert.match(css, /html\.tg-fullscreen \.topbar \{ padding-top: var\(--focus-top\); \}/);
  assert.doesNotMatch(css, /html\.tg-fullscreen body/, 'отступ у body при прокрутке оставляет шапку под кнопками Telegram');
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
  // Включение автоматики в настройках снимает запрет до конца сессии.
  t.fs.setPreferred(true);
  assert.equal(t.fs.autoEligible(), true);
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

/* Шторка уведомлений на Android: страница на миг выпадает из полного экрана.
   Раскладка и фиксация ориентации не должны дёргаться, а режим — выключаться. */

test('короткий провал под шторкой: класс, значок и ориентация не меняются, режим не выключается', async () => {
  const button = { hidden: true, attrs: {}, innerHTML: '', title: '', setAttribute(k, v) { this.attrs[k] = String(v); }, getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }, hasAttribute(k) { return k in this.attrs; } };
  const t = make({ manualTimers: true, buttons: [button] });
  t.tap();
  await flush();
  t.runTimers();
  assert.ok(t.classes.has('is-fullscreen'));
  assert.equal(button.attrs['aria-pressed'], 'true');
  assert.deepEqual(t.locks, ['portrait']);
  t.advance(30000);
  t.systemExit();
  assert.ok(t.classes.has('is-fullscreen'), 'класс снимается не сразу');
  assert.equal(button.attrs['aria-pressed'], 'true', 'значок пока прежний');
  assert.equal(t.unlocks.length, 0, 'ориентацию не отпускаем до подтверждения');
  t.advance(150);
  t.systemReturn();
  t.runTimers();
  assert.ok(t.classes.has('is-fullscreen'));
  assert.equal(t.unlocks.length, 0);
  assert.equal(t.fs.autoEligible(), true, 'режим не выключен');
  assert.equal(t.session['medzo-fullscreen-auto-off'], undefined);
});

test('подтверждённый выход через 400 мс снимает класс и фиксацию; следующее касание возвращает режим', async () => {
  const t = make({ manualTimers: true });
  t.tap();
  await flush();
  t.runTimers();
  t.advance(30000);
  t.systemExit();
  assert.equal(t.pendingTimers(), 1, 'ждём подтверждения');
  t.runTimers();
  assert.ok(!t.classes.has('is-fullscreen'));
  assert.equal(t.unlocks.length, 1);
  t.tap();
  await flush();
  assert.equal(t.requests(), 2);
});

test('выход в первые секунды, пока окно без фокуса (шторка), — не отказ браузера', async () => {
  const t = make({ manualTimers: true });
  t.tap();
  await flush();
  t.runTimers();
  t.advance(500);
  t.blur();
  t.systemExit();
  t.runTimers();
  t.focus();
  assert.equal(t.session['medzo-fullscreen-auto-off'], undefined, 'автоматика не выключена');
  t.tap();
  await flush();
  assert.equal(t.requests(), 2, 'касание вернуло полный экран');
  // А тот же быстрый выход в фокусе — отскок: окно режим не держит.
  const bounced = make({ manualTimers: true });
  bounced.tap();
  await flush();
  bounced.runTimers();
  bounced.advance(500);
  bounced.systemExit();
  bounced.runTimers();
  assert.equal(bounced.session['medzo-fullscreen-auto-off'], '1');
});

test('Esc в полном экране — осознанный выход: касания режим не возвращают', async () => {
  const t = make({ manualTimers: true });
  t.tap();
  await flush();
  t.runTimers();
  t.advance(30000);
  t.fire('keydown', { key: 'Escape', target: { closest: () => null } });
  t.systemExit();
  assert.equal(t.session['medzo-fullscreen-wanted'], undefined, 'сразу, без ожидания 400 мс');
  t.tap();
  t.runTimers();
  t.tap();
  await flush();
  assert.equal(t.requests(), 1);
});

test('кнопка в шапке: SVG-значки, подписи и видимость там, где полный экран возможен', async () => {
  const mk = () => ({ hidden: true, attrs: {}, innerHTML: '', title: '', setAttribute(k, v) { this.attrs[k] = String(v); }, getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }, hasAttribute(k) { return k in this.attrs; } });
  const button = mk();
  const t = make({ buttons: [button] });
  assert.equal(button.hidden, false, 'видна сразу после загрузки');
  assert.match(button.innerHTML, /^<svg class="icon icon--fs-enter"/);
  assert.equal(button.title, 'Полный экран');
  t.fs.toggle();
  await flush();
  assert.match(button.innerHTML, /icon--fs-exit/);
  assert.equal(button.attrs['aria-label'], 'Выйти из полного экрана');
  const pwaButton = mk();
  make({ standalone: true, buttons: [pwaButton] });
  assert.equal(pwaButton.hidden, true, 'в установленном приложении кнопки нет');

  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const topbar = html.slice(html.indexOf('<header class="topbar'), html.indexOf('</header>'));
  assert.match(topbar, /topbar-settings[\s\S]*class="icon-btn topbar-fullscreen"[^>]*data-fullscreen-toggle[^>]*hidden[\s\S]*data-action="toggle-theme"/);
  assert.match(source, /closest\('\.topbar \[data-fullscreen-toggle\]'\)/, 'клик по кнопке в шапке переключает режим');
});

test('во фрейме без разрешения на полный экран (превью) кнопка видна и открывает сайт в новой вкладке', async () => {
  const button = { hidden: true, attrs: {}, innerHTML: '', title: '', setAttribute(k, v) { this.attrs[k] = String(v); }, getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }, hasAttribute(k) { return k in this.attrs; } };
  const t = make({ framed: true, buttons: [button] });
  assert.equal(t.fs.supported(), false, 'Fullscreen API во фрейме недоступен');
  assert.equal(t.fs.framedBlocked(), true);
  assert.equal(button.hidden, false, 'кнопка всё равно видна');
  assert.match(button.title, /новой вкладке/);
  t.fs.toggle();
  assert.equal(t.requests(), 0);
  assert.deepEqual(t.opened, [['https://medzo.test/#/', '_blank', 'noopener']]);
  t.tap();
  await flush();
  assert.equal(t.requests(), 0, 'автоматически во фрейме ничего не просим');
  // Обычная страница не во фрейме — обычное поведение.
  assert.equal(make().fs.framedBlocked(), false);
  // Установленное приложение — кнопки нет даже во фрейме.
  const pwaButton = { ...button, hidden: true, attrs: {} };
  make({ framed: true, standalone: true, buttons: [pwaButton] });
  assert.equal(pwaButton.hidden, true);
});

