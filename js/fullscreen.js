/* Полный экран на телефонах и планшетах — по всему сайту.

   Браузер разрешает Fullscreen API только по жесту пользователя.
   - Самое первое касание на устройстве разворачивает страницу на весь экран
     (один раз: localStorage medzo-fullscreen-auto-done). Дальше сами режим
     не предлагаем — ни в новой сессии, ни после перезагрузки.
   - Человек сам вышел (кнопка «Выйти из полного экрана») — не возвращаем.
   - Выход случился сам (шторка уведомлений, системный жест, браузер,
     перезагрузка вкладки) — следующее касание вернёт полный экран. «Хочет
     полный экран» помнится на вкладку: sessionStorage medzo-fullscreen-wanted.
   - Шторка уведомлений на Android выкидывает страницу из полного экрана на
     миг. Поэтому выход подтверждается через 400 мс: пока режим может
     вернуться, класс html.is-fullscreen, значок кнопки и фиксация ориентации
     не меняются. Выход в первые 2 с при окне без фокуса — не отказ браузера.
     Осознанный выход — кнопка или Esc; всё остальное считается случайным.
   - Переключатель в настройках управляет только этим автоматическим
     поведением (первый вход и возврат); кнопка работает всегда.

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
  const AUTO_DONE = 'medzo-fullscreen-auto-done';
  const WANTED = 'medzo-fullscreen-wanted';
  const PWA_FLAG = 'medzo-installed-app';
  const BOUNCE_MS = 2000;
  const EXIT_GRACE_MS = 400; // выход считаем настоящим, только если режим не вернулся за это время
  const ESC_MS = 1500;       // выход в течение этого времени после Esc — осознанный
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
  let lockType = '';      // какую ориентацию фиксировали при входе
  let shownOn = false;    // что сейчас показано: класс на <html> и кнопки
  let exitPending = false; // браузер вышел, ждём подтверждения EXIT_GRACE_MS
  let exitGen = 0;        // номер ожидания — вернувшийся режим отменяет таймер
  let exitAt = 0;
  let lastBlurAt = 0;     // окно теряло фокус (шторка, другое приложение)
  let escAt = 0;          // человек нажал Esc в полном экране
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
  // Человек в этой вкладке хочет полный экран: вошёл и сам не выходил.
  let wanted = session(WANTED) === '1';
  function setWanted(on) {
    wanted = on;
    try { if (on) window.sessionStorage.setItem(WANTED, '1'); else window.sessionStorage.removeItem(WANTED); } catch (e) { /* до перезагрузки */ }
  }
  function autoDone() {
    try { return localStorage.getItem(AUTO_DONE) === '1'; } catch (e) { return false; }
  }
  function markAutoDone() {
    try { localStorage.setItem(AUTO_DONE, '1'); } catch (e) { /* хранилище недоступно */ }
  }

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
  /* Mini App до загрузки SDK (он грузится из сети и может опоздать на секунды):
     параметры запуска, сохранённые js/telegram-boot.js, уже говорят, умеет ли
     клиент полный экран, — кнопку показываем сразу, а нажатие до SDK лишь
     снимает отказ, и telegramReady развернёт окно. */
  const telegramHint = (function () {
    try {
      const p = JSON.parse(window.sessionStorage.getItem('__telegram__initParams') || 'null') || {};
      return parseFloat(p.tgWebAppVersion) >= 8 && ['android', 'ios'].indexOf(p.tgWebAppPlatform) !== -1;
    } catch (e) { return false; }
  })();
  function supported() {
    if (telegram) return telegramCapable(telegram);
    if (window.MedzoTelegramLaunch) return telegramHint;
    return domCapable() && !standalone();
  }
  /* Страница встроена во фрейм, который не разрешает полный экран (нет
     allow="fullscreen": так показывают превью и чужие встраивания). Fullscreen
     API там недоступен совсем, поэтому кнопка открывает сайт в новой вкладке —
     а там полный экран работает как обычно. Telegram и PWA сюда не попадают. */
  function framedBlocked() {
    if (telegram || window.MedzoTelegramLaunch || domCapable() || standalone()) return false;
    try { return window.self !== window.top; } catch (e) { return true; }
  }
  function openOutsideFrame() {
    log('open-new-tab', 'framed');
    try { window.open(String(window.location.href), '_blank', 'noopener'); } catch (e) { /* всплывающие окна запрещены */ }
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

  /* reason: 'auto' — первое касание или возврат после случайного выхода;
     'button' — кнопка. Успешный вход любого рода значит «хочет полный экран». */
  function request(reason) {
    if (telegram) {
      if (!telegramCapable(telegram)) return Promise.resolve(false);
      telegramOrientation(true);
      try { telegram.requestFullscreen(); } catch (e) { telegramOrientation(false); return Promise.resolve(false); }
      return Promise.resolve(true);
    }
    // Telegram без SDK: браузерный Fullscreen в Mini App не используем.
    if (window.MedzoTelegramLaunch) return Promise.resolve(false);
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
      if (ok) {
        enteredAt = Date.now(); lockType = keep; setWanted(true);
        if (reason === 'auto') markAutoDone();
        log('fullscreen-entered', (reason || 'button') + ' ' + keep); lockOrientation(keep);
      }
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
    setWanted(false);
    unlockOrientation();
    try {
      const result = document.exitFullscreen ? document.exitFullscreen() : document.webkitExitFullscreen && document.webkitExitFullscreen();
      if (result && result.catch) result.catch(() => {});
    } catch (e) { /* уже вышли */ }
  }

  /** Кнопка «Полный экран / Выйти»: осознанный выбор. Выход кнопкой
      не возвращается автоматически, вход кнопкой — возвращается. */
  function toggle() {
    if (framedBlocked()) { openOutsideFrame(); return; }
    // В Telegram выбор кнопкой, как и раньше, решает, разворачивать ли Mini App при запуске.
    if (telegram || window.MedzoTelegramLaunch) setOptOut(active());
    if (active()) exit();
    else request('button');
    setTimeout(sync, 300);
  }

  // Значки кнопок [data-fullscreen-toggle] — в стиле остальных .icon-btn.
  const ICON_ENTER = '<svg class="icon icon--fs-enter" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>';
  const ICON_EXIT = '<svg class="icon icon--fs-exit" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/></svg>';

  // Подписи и значки кнопок [data-fullscreen-toggle] и класс на <html>.
  function sync() {
    const on = active();
    if (on) {
      if (exitPending) {
        // Короткий провал (шторка уведомлений): режим вернулся сам — раскладку не трогали.
        exitPending = false; exitGen++;
        log('fullscreen-drop-recovered');
        if (!telegram && lockType && !locked) lockOrientation(lockType);
      }
      if (telegram) tgWasOn = true;
      render(true);
      return;
    }
    if (shownOn && !exitPending) {
      // Выход ещё не подтверждён: класс, значок и фиксацию ориентации держим
      // EXIT_GRACE_MS — шторка уведомлений на Android выкидывает страницу на миг.
      exitPending = true;
      exitAt = Date.now();
      const deliberate = leaving || (escAt && exitAt - escAt < ESC_MS);
      // Осознанный выход: касание в эти 400 мс уже не должно вернуть режим.
      if (deliberate) setWanted(false);
      const gen = ++exitGen;
      setTimeout(() => { if (gen === exitGen) confirmExit(deliberate); }, EXIT_GRACE_MS);
    }
    render(shownOn);
  }

  // Окно было без фокуса (шторка, системный диалог, другое приложение) после входа.
  function distracted() {
    let unfocused = false;
    try { unfocused = typeof document.hasFocus === 'function' && !document.hasFocus(); } catch (e) { /* старые движки */ }
    return unfocused || document.visibilityState === 'hidden' || (!!enteredAt && lastBlurAt >= enteredAt);
  }

  function confirmExit(deliberate) {
    exitPending = false;
    if (active()) { render(true); return; }
    if (!telegram) {
      // Браузер выкинул страницу из полного экрана почти сразу после входа, и окно
      // при этом было в фокусе, — значит, окно его не держит (часть оболочек).
      // Дальше не дёргаем экран на каждом касании. Шторка или переключение
      // приложений в первые секунды — не отказ.
      const quick = !!enteredAt && exitAt - enteredAt < BOUNCE_MS;
      if (quick && !deliberate) {
        if (distracted()) log('fullscreen-drop-unfocused');
        else { log('fullscreen-bounce'); stopAuto(); }
      }
      // Вышли не кнопкой и не Esc — «хочет полный экран» остаётся, следующее касание вернёт его.
      if (!deliberate) log('fullscreen-lost', wanted ? 'restore-on-tap' : '');
      enteredAt = 0;
      leaving = false;
      unlockOrientation();
    } else if (tgWasOn) {
      // Telegram разворачивает окно асинхронно: снимаем фиксацию только после
      // настоящего выхода (или отказа — см. fullscreenFailed), а не до входа.
      tgWasOn = false;
      telegramOrientation(false);
    }
    render(false);
  }

  // Класс на <html> и кнопки — по показанному состоянию, а не по мгновенному.
  function render(on) {
    shownOn = on;
    root.classList.toggle('is-fullscreen', on);
    root.classList.toggle('tg-fullscreen', !!telegram && on);
    document.querySelectorAll('[data-fullscreen-toggle]').forEach(button => {
      const framed = framedBlocked();
      button.hidden = !supported() && !framed;
      button.setAttribute('aria-pressed', String(on));
      button.setAttribute('aria-label', on ? 'Выйти из полного экрана' : 'Полный экран');
      button.title = on ? 'Выйти из полного экрана' : 'Полный экран';
      if (framed) { button.title = 'Полный экран — откроется в новой вкладке'; button.setAttribute('aria-label', button.title); }
      if (!button.hasAttribute('data-fullscreen-keep-text') && button.getAttribute('data-fullscreen-icon') !== String(on)) {
        button.innerHTML = on ? ICON_EXIT : ICON_ENTER;
        button.setAttribute('data-fullscreen-icon', String(on));
      }
    });
  }

  // Автоматический вход: самый первый на устройстве или возврат после случайного выхода.
  function autoEligible() {
    return !telegram && !window.MedzoTelegramLaunch && !autoOff && matches(MOBILE_QUERY) && supported() && !optedOut() &&
      failures < MAX_FAILURES && (!autoDone() || wanted);
  }

  function onGesture(e) {
    if (!autoEligible() || active()) return;
    // Касание по самой кнопке переключения решает за себя.
    if (e.target && e.target.closest && e.target.closest('[data-fullscreen-toggle]')) return;
    request('auto').then(sync);
  }
  document.addEventListener('pointerup', onGesture, true);
  document.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') onGesture(e); }, true);
  // Esc в полном экране — осознанный выход (если браузер вообще передаёт его странице).
  document.addEventListener('keydown', e => { if ((e.key === 'Escape' || e.key === 'Esc') && active()) escAt = Date.now(); }, true);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') lastBlurAt = Date.now(); });
  document.addEventListener('fullscreenchange', sync);
  document.addEventListener('webkitfullscreenchange', sync);
  // Кнопка в шапке: показать сразу, если полный экран здесь возможен.
  // Скрипт подключён в конце <body>, шапка уже в DOM.
  document.addEventListener('click', (e) => {
    const button = e.target && e.target.closest && e.target.closest('.topbar [data-fullscreen-toggle]');
    if (button) { e.preventDefault(); toggle(); }
  });

  // Журнал событий экрана — для разбора зависаний на конкретных устройствах.
  const onFullscreenChange = () => log('fullscreenchange');
  document.addEventListener('fullscreenchange', onFullscreenChange);
  document.addEventListener('webkitfullscreenchange', onFullscreenChange);
  document.addEventListener('fullscreenerror', () => log('fullscreenerror'));
  document.addEventListener('visibilitychange', () => log('visibilitychange', document.visibilityState));
  if (typeof window.addEventListener === 'function') {
    window.addEventListener('pageshow', (e) => log('pageshow', e && e.persisted ? 'bfcache' : ''));
    window.addEventListener('pagehide', () => log('pagehide'));
    window.addEventListener('blur', () => { lastBlurAt = Date.now(); log('blur'); });
    const so = window.screen && window.screen.orientation;
    if (so && typeof so.addEventListener === 'function') so.addEventListener('change', () => log('orientationchange', so.type));
    else window.addEventListener('orientationchange', () => log('orientationchange'));
  }
  log('start', standalone() ? 'installed-app' : 'browser');
  sync();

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

  /** Настройки: автоматический полный экран (первый вход и возврат после
      случайного выхода). Сам режим переключатель не включает и не выключает —
      для этого кнопка. */
  function preferred() { return !optedOut(); }
  function setPreferred(on) {
    setOptOut(!on);
    if (on) { autoOff = false; failures = 0; try { window.sessionStorage.removeItem(SESSION_OFF); } catch (e) { /* нет хранилища */ } }
    sync();
  }

  window.MedzoFullscreen = {
    supported, active, request, exit, toggle, sync, framedBlocked, telegramReady, autoEligible, preferred, setPreferred,
    installed: standalone, orientation, events: () => journal.slice(),
  };
})();
