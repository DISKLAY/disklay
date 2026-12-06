/* Полный экран на телефонах и планшетах — по всему сайту.

   Браузер разрешает Fullscreen API только по жесту пользователя, поэтому
   первое касание страницы разворачивает её на весь экран. Если человек сам
   выключил полный экран кнопкой (в фокус-режиме или в настройках), выбор
   запоминается и больше не навязывается; системный выход (жест «назад»)
   выбором не считается — следующее касание вернёт полный экран.

   В Telegram Mini App работает свой метод: WebApp.requestFullscreen()
   (Bot API 8.0+, только Android и iOS); отступы под кнопки Telegram задают
   переменные --tg-safe-area-inset-* и --tg-content-safe-area-inset-*.

   На iPhone Safari Fullscreen API для страниц нет — там ничего не делаем;
   установленное на экран «Домой» приложение и так открывается без панелей.

   Установленное приложение (PWA) полный экран никогда не просит: в окне
   приложения на Android запрос на каждом касании давал чёрный экран и
   подвисание. Распознаём его по display-mode, по метке ?source=pwa из
   start_url манифеста и по referrer android-app://. Если же браузер сам
   выкидывает страницу из полного экрана сразу после входа или отказывает,
   автоматический запрос выключается до конца сессии.

   Ориентация. Часть Android-браузеров при входе в полный экран сама
   поворачивает страницу в альбомную (или поворачивает её от любого наклона
   телефона). Поэтому ориентация, в которой человек держал устройство в момент
   касания, фиксируется: screen.orientation.lock('portrait' | 'landscape')
   сразу после входа. На телефоне это портрет, на планшете, который держат
   горизонтально, — альбом (принудительно крутить планшет нельзя). lock()
   работает только в полном экране и не везде (iOS Safari, десктоп — нет),
   поэтому отказ молча игнорируется; при выходе из полного экрана браузер
   снимает фиксацию сам, мы дублируем это unlock(). В Telegram то же делает
   WebApp.lockOrientation() (Bot API 8.0+). Установленное приложение
   фиксируется манифестом: "orientation": "portrait".

   Журнал. События экрана (полный экран, поворот, видимость, pageshow) пишутся
   в кольцевой буфер MedzoFullscreen.events() — его можно посмотреть через
   удалённую отладку (chrome://inspect). С localStorage
   medzo-debug-display = 1 они ещё и выводятся в консоль. */
(function () {
  'use strict';
  const KEY = 'medzo-fullscreen-off';
  const MOBILE_QUERY = '(pointer: coarse) and (max-width: 1366px)';
  const MAX_FAILURES = 2;
  const SESSION_OFF = 'medzo-fullscreen-auto-off';
  const PWA_FLAG = 'medzo-installed-app';
  const BOUNCE_MS = 2000;
  const DEBUG_KEY = 'medzo-debug-display';
  const JOURNAL_MAX = 60;

  const root = document.documentElement;
  let failures = 0;
  let telegram = null;
  let enteredAt = 0;      // когда последний автоматический запрос развернул страницу
  let leaving = false;    // выход начали мы сами (кнопка или настройки)
  let pending = false;    // запрос уже в пути — новые касания не дублируют его
  let locked = false;     // мы зафиксировали ориентацию через screen.orientation.lock
  let tgLocked = false;   // то же в Telegram (WebApp.lockOrientation)
  let tgWasOn = false;    // Telegram уже сообщал, что окно в полном экране
  const journal = [];

  // Тип ориентации экрана сейчас: 'portrait' или 'landscape'.
  function orientation() {
    try {
      const o = window.screen && window.screen.orientation;
      if (o && typeof o.type === 'string') return o.type.indexOf('landscape') === 0 ? 'landscape' : 'portrait';
    } catch (e) { /* старые движки */ }
    return window.matchMedia && window.matchMedia('(orientation: landscape)').matches ? 'landscape' : 'portrait';
  }

  function debugging() {
    try { return localStorage.getItem(DEBUG_KEY) === '1'; } catch (e) { return false; }
  }
  function log(type, detail) {
    const entry = { t: Date.now(), type, detail: detail === undefined ? '' : String(detail), orientation: orientation(), fullscreen: !!(document.fullscreenElement || document.webkitFullscreenElement) };
    journal.push(entry);
    if (journal.length > JOURNAL_MAX) journal.shift();
    if (typeof console !== 'undefined' && console.info && debugging()) console.info('[medzo-display]', type, entry.detail, entry.orientation, entry.fullscreen ? 'fullscreen' : '');
  }

  function session(key, value) {
    try {
      const store = window.sessionStorage;
      if (!store) return null;
      if (value === undefined) return store.getItem(key);
      store.setItem(key, value);
    } catch (e) { /* приватный режим: живём до перезагрузки */ }
    return null;
  }
  let autoOff = session(SESSION_OFF) === '1';
  function stopAuto() { autoOff = true; session(SESSION_OFF, '1'); }

  // Метка из start_url манифеста и запуск из Android-приложения запоминаются
  // на сессию: внутренние переходы и перезагрузки метку уже не несут.
  const launchedAsApp = (function () {
    let marked = false;
    try { marked = /(?:^|[?&])source=pwa(?:&|$)/.test(String((window.location && window.location.search) || '').slice(1)); } catch (e) { /* без location */ }
    try { if (!marked && /^android-app:\/\//.test(document.referrer || '')) marked = true; } catch (e) { /* без referrer */ }
    if (marked) session(PWA_FLAG, '1');
    return marked || session(PWA_FLAG) === '1';
  })();

  function matches(query) {
    return !!(window.matchMedia && window.matchMedia(query).matches);
  }
  function optedOut() {
    try { return localStorage.getItem(KEY) === '1'; } catch (e) { return false; }
  }
  function setOptOut(off) {
    try { if (off) localStorage.setItem(KEY, '1'); else localStorage.removeItem(KEY); } catch (e) { /* выбор живёт до перезагрузки */ }
  }
  function standalone() {
    // Во время Fullscreen API страница тоже матчится как display-mode: fullscreen —
    // это не установленное приложение.
    const domFull = !!(document.fullscreenElement || document.webkitFullscreenElement);
    return launchedAsApp || matches('(display-mode: standalone)') || matches('(display-mode: minimal-ui)') ||
      matches('(display-mode: window-controls-overlay)') || (!domFull && matches('(display-mode: fullscreen)')) ||
      (window.navigator && window.navigator.standalone === true);
  }
  function telegramCapable(app) {
    return !!(app && typeof app.requestFullscreen === 'function' && typeof app.isVersionAtLeast === 'function' &&
      app.isVersionAtLeast('8.0') && ['android', 'ios'].indexOf(app.platform) !== -1);
  }
  function domCapable() {
    if (document.fullscreenEnabled === false && document.webkitFullscreenEnabled !== true) return false;
    return !!(root.requestFullscreen || root.webkitRequestFullscreen);
  }
  function supported() {
    if (telegram) return telegramCapable(telegram);
    if (window.MedzoTelegramLaunch) return false;
    return domCapable() && !standalone();
  }
  function active() {
    if (telegram) return !!telegram.isFullscreen;
    return !!(document.fullscreenElement || document.webkitFullscreenElement);
  }

  /* Фиксирует ориентацию, в которой страница была до входа в полный экран.
     Вызывается только когда страница уже в полном экране: иначе lock() отказывает. */
  function lockOrientation(type) {
    const o = window.screen && window.screen.orientation;
    if (!o || typeof o.lock !== 'function') { log('orientation-lock', 'unsupported'); return Promise.resolve(false); }
    try {
      return Promise.resolve(o.lock(type)).then(() => {
        // Пока ждали, человек мог уже выйти из полного экрана — фиксация тогда снята браузером.
        locked = active();
        log('orientation-lock', type);
        return true;
      }, (e) => { log('orientation-lock-failed', (e && e.name) || e); return false; });
    } catch (e) {
      log('orientation-lock-failed', (e && e.name) || e);
      return Promise.resolve(false);
    }
  }
  function unlockOrientation() {
    if (!locked) return;
    locked = false;
    const o = window.screen && window.screen.orientation;
    if (o && typeof o.unlock === 'function') { try { o.unlock(); } catch (e) { /* уже снята */ } }
  }
  // Telegram: lockOrientation() фиксирует текущую ориентацию, поэтому зовём до запроса.
  function telegramOrientation(on) {
    const app = telegram;
    if (!app || on === tgLocked) return;
    if (typeof app.isVersionAtLeast !== 'function' || !app.isVersionAtLeast('8.0')) return;
    const fn = on ? app.lockOrientation : app.unlockOrientation;
    if (typeof fn !== 'function') return;
    try { fn.call(app); tgLocked = on; log('telegram-orientation', on ? 'lock' : 'unlock'); } catch (e) { /* старый клиент */ }
  }

  function request() {
    if (telegram) {
      if (!telegramCapable(telegram)) return Promise.resolve(false);
      telegramOrientation(true);
      try { telegram.requestFullscreen(); } catch (e) { telegramOrientation(false); return Promise.resolve(false); }
      return Promise.resolve(true);
    }
    // Установленное приложение — никогда, даже по кнопке или из настроек:
    // в окне PWA на Android вход в полный экран давал чёрный экран и зависание.
    if (standalone()) return Promise.resolve(false);
    if (!domCapable() || active()) return Promise.resolve(active());
    if (pending) return Promise.resolve(false);
    pending = true;
    // Ориентацию запоминаем до запроса: браузер может повернуть экран уже во время входа.
    const keep = orientation();
    const done = (ok) => {
      pending = false;
      if (ok) { enteredAt = Date.now(); log('fullscreen-entered', keep); lockOrientation(keep); }
      else { failures++; log('fullscreen-refused', failures); if (failures >= MAX_FAILURES) stopAuto(); }
      return ok;
    };
    try {
      const result = root.requestFullscreen ? root.requestFullscreen({ navigationUI: 'hide' }) : root.webkitRequestFullscreen();
      return Promise.resolve(result).then(() => done(true), () => done(false));
    } catch (e) {
      return Promise.resolve(done(false));
    }
  }

  function exit() {
    if (telegram) {
      if (typeof telegram.exitFullscreen === 'function') { try { telegram.exitFullscreen(); } catch (e) { /* уже вышли */ } }
      return;
    }
    if (!active()) return;
    leaving = true;
    unlockOrientation();
    try {
      const result = document.exitFullscreen ? document.exitFullscreen() : document.webkitExitFullscreen && document.webkitExitFullscreen();
      if (result && result.catch) result.catch(() => {});
    } catch (e) { /* уже вышли */ }
  }

  /** Кнопка «Полный экран»: осознанный выбор, запоминается. */
  function toggle() {
    if (active()) { setOptOut(true); exit(); }
    else { setOptOut(false); request(); }
    setTimeout(sync, 300);
  }

  // Подписи кнопок [data-fullscreen-toggle] и класс на <html>.
  function sync() {
    const on = active();
    // Браузер выкинул страницу из полного экрана почти сразу после входа —
    // значит, окно его не держит (так ведут себя окна PWA и часть оболочек).
    // Дальше не дёргаем экран на каждом касании.
    if (!on && !telegram) {
      if (enteredAt && !leaving && Date.now() - enteredAt < BOUNCE_MS) { log('fullscreen-bounce'); stopAuto(); }
      enteredAt = 0;
      leaving = false;
      unlockOrientation();
    }
    // Telegram разворачивает окно асинхронно: снимаем фиксацию только после
    // настоящего выхода (или отказа — см. fullscreenFailed), а не до входа.
    if (telegram) {
      if (on) tgWasOn = true;
      else if (tgWasOn) { tgWasOn = false; telegramOrientation(false); }
    }
    root.classList.toggle('is-fullscreen', on);
    root.classList.toggle('tg-fullscreen', !!telegram && on);
    document.querySelectorAll('[data-fullscreen-toggle]').forEach(button => {
      button.hidden = !supported();
      button.setAttribute('aria-pressed', String(on));
      button.setAttribute('aria-label', on ? 'Выйти из полного экрана' : 'Полный экран');
      button.title = on ? 'Выйти из полного экрана' : 'Полный экран';
      if (!button.hasAttribute('data-fullscreen-keep-text')) button.textContent = on ? '⤡' : '⤢';
    });
  }

  function autoEligible() {
    return !telegram && !window.MedzoTelegramLaunch && !autoOff && matches(MOBILE_QUERY) && supported() && !optedOut() && failures < MAX_FAILURES;
  }

  // Первое касание (и любое после системного выхода) разворачивает страницу.
  function onGesture(e) {
    if (!autoEligible() || active()) return;
    // Касание по самой кнопке переключения решает за себя.
    if (e.target && e.target.closest && e.target.closest('[data-fullscreen-toggle]')) return;
    request().then(sync);
  }
  document.addEventListener('pointerup', onGesture, true);
  document.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') onGesture(e); }, true);
  document.addEventListener('fullscreenchange', sync);
  document.addEventListener('webkitfullscreenchange', sync);

  // Журнал событий экрана — для разбора зависаний на конкретных устройствах.
  const onFullscreenChange = () => log('fullscreenchange');
  document.addEventListener('fullscreenchange', onFullscreenChange);
  document.addEventListener('webkitfullscreenchange', onFullscreenChange);
  document.addEventListener('fullscreenerror', () => log('fullscreenerror'));
  document.addEventListener('visibilitychange', () => log('visibilitychange', document.visibilityState));
  if (typeof window.addEventListener === 'function') {
    window.addEventListener('pageshow', (e) => log('pageshow', e && e.persisted ? 'bfcache' : ''));
    window.addEventListener('pagehide', () => log('pagehide'));
    const so = window.screen && window.screen.orientation;
    if (so && typeof so.addEventListener === 'function') so.addEventListener('change', () => log('orientationchange', so.type));
    else window.addEventListener('orientationchange', () => log('orientationchange'));
  }
  log('start', standalone() ? 'installed-app' : 'browser');

  /** study-sync.js: SDK Telegram загружен. */
  function telegramReady(app) {
    if (!app || !app.initData) return;
    telegram = app;
    if (typeof app.onEvent === 'function') {
      app.onEvent('fullscreenChanged', sync);
      app.onEvent('fullscreenFailed', () => { log('telegram-fullscreen-failed'); telegramOrientation(false); sync(); });
    }
    // Свайп вниз не должен закрывать Mini App посреди теста.
    if (typeof app.disableVerticalSwipes === 'function') { try { app.disableVerticalSwipes(); } catch (e) { /* старые клиенты */ } }
    if (telegramCapable(app) && !optedOut() && !app.isFullscreen) request();
    else if (app.isFullscreen) telegramOrientation(true);
    sync();
  }

  /** Настройки: «Полный экран» включён, если человек его не выключал. */
  function preferred() { return !optedOut(); }
  function setPreferred(on) {
    setOptOut(!on);
    if (on) { autoOff = false; failures = 0; try { window.sessionStorage.removeItem(SESSION_OFF); } catch (e) { /* нет хранилища */ } request().then(sync); }
    else { exit(); setTimeout(sync, 300); }
  }

  window.MedzoFullscreen = {
    supported, active, request, exit, toggle, sync, telegramReady, autoEligible, preferred, setPreferred,
    installed: standalone, orientation, events: () => journal.slice(),
  };
})();
