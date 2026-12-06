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
   автоматический запрос выключается до конца сессии. */
(function () {
  'use strict';
  const KEY = 'medzo-fullscreen-off';
  const MOBILE_QUERY = '(pointer: coarse) and (max-width: 1366px)';
  const MAX_FAILURES = 2;
  const SESSION_OFF = 'medzo-fullscreen-auto-off';
  const PWA_FLAG = 'medzo-installed-app';
  const BOUNCE_MS = 2000;

  const root = document.documentElement;
  let failures = 0;
  let telegram = null;
  let enteredAt = 0;      // когда последний автоматический запрос развернул страницу
  let leaving = false;    // выход начали мы сами (кнопка или настройки)
  let pending = false;    // запрос уже в пути — новые касания не дублируют его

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

  function request() {
    if (telegram) {
      if (!telegramCapable(telegram)) return Promise.resolve(false);
      try { telegram.requestFullscreen(); } catch (e) { return Promise.resolve(false); }
      return Promise.resolve(true);
    }
    if (!domCapable() || active()) return Promise.resolve(active());
    if (pending) return Promise.resolve(false);
    pending = true;
    const done = (ok) => { pending = false; if (ok) enteredAt = Date.now(); else { failures++; if (failures >= MAX_FAILURES) stopAuto(); } return ok; };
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
      if (enteredAt && !leaving && Date.now() - enteredAt < BOUNCE_MS) stopAuto();
      enteredAt = 0;
      leaving = false;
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

  /** study-sync.js: SDK Telegram загружен. */
  function telegramReady(app) {
    if (!app || !app.initData) return;
    telegram = app;
    if (typeof app.onEvent === 'function') {
      app.onEvent('fullscreenChanged', sync);
      app.onEvent('fullscreenFailed', sync);
    }
    // Свайп вниз не должен закрывать Mini App посреди теста.
    if (typeof app.disableVerticalSwipes === 'function') { try { app.disableVerticalSwipes(); } catch (e) { /* старые клиенты */ } }
    if (telegramCapable(app) && !optedOut() && !app.isFullscreen) request();
    sync();
  }

  /** Настройки: «Полный экран» включён, если человек его не выключал. */
  function preferred() { return !optedOut(); }
  function setPreferred(on) {
    setOptOut(!on);
    if (on) { autoOff = false; failures = 0; try { window.sessionStorage.removeItem(SESSION_OFF); } catch (e) { /* нет хранилища */ } request().then(sync); }
    else { exit(); setTimeout(sync, 300); }
  }

  window.MedzoFullscreen = { supported, active, request, exit, toggle, sync, telegramReady, autoEligible, preferred, setPreferred, installed: standalone };
})();
