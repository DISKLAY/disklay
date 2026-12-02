/* Фокус-режим: во время тренировки или чтения теории интерфейс сайта скрыт —
   на экране только материал и кнопка выхода к настройкам. Выход ведёт к
   настройкам тренировки и не сбрасывает сессию: продолжить можно баннером
   «Продолжить», начать заново — из настроек.
   Включается в Telegram и на любых маленьких экранах (мобильная раскладка). */
(function () {
  'use strict';
  // Маршруты, целиком открывающиеся в фокус-режиме: прохождение тестов и
  // теория 1 коллоквиума (конспект, карточки, билеты).
  const ROUTES_ALWAYS = ['run', 'anatomy-oral'];
  // Маршруты, где фокус нужен только на экране выполнения (не в настройках).
  const ROUTES_CONDITIONAL = ['anatomy-skills', 'myology'];
  // Маленький экран: тот же порог, на котором включается мобильная раскладка.
  const MOBILE_QUERY = '(max-width: 700px)';

  function matches(query) {
    return !!(window.matchMedia && window.matchMedia(query).matches);
  }

  function isTelegram() {
    if (window.MedzoTelegramLaunch) return true;
    const app = window.Telegram && window.Telegram.WebApp;
    return !!(app && app.initData);
  }

  // Любой маленький экран: телефон, планшет и узкое окно на десктопе.
  function isSmallScreen() {
    return matches(MOBILE_QUERY);
  }

  let focus = false, btn = null, lastViewName = null, exercise = false;

  function routeActive(viewName) {
    return ROUTES_ALWAYS.indexOf(viewName) !== -1 ||
      (ROUTES_CONDITIONAL.indexOf(viewName) !== -1 && exercise);
  }

  function syncClasses() {
    document.documentElement.classList.toggle('focus-mode', focus);
  }

  function labelFor(viewName) {
    return viewName === 'anatomy-oral' ? 'К теории' : 'К настройкам';
  }

  function label() {
    if (!btn) return;
    btn.textContent = labelFor(lastViewName);
    btn.title = 'Выйти к настройкам тренировки; сессия сохранится';
    btn.setAttribute('aria-label', btn.textContent + ' — интерфейс появится снова');
  }

  /* Выход из фокуса: к настройкам тренировки, без сброса сессии.
     Тесты и навыки возвращаются к своему экрану настроек, теория — к списку материалов. */
  function exitToSettings() {
    const AT = window.AT;
    if (lastViewName === 'anatomy-oral') { if (AT) AT.go('#/theory'); return; }
    if (ROUTES_CONDITIONAL.indexOf(lastViewName) !== -1) {
      const setup = document.querySelector('[data-ps="setup"]');
      if (setup) { setup.click(); return; }
      if (AT) { AT.go(lastViewName === 'myology' ? '#/theory' : '#/tests'); }
      return;
    }
    if (AT) AT.go('#/train');
  }

  function apply() {
    const active = !!lastViewName && routeActive(lastViewName) && (isTelegram() || isSmallScreen());
    if (active === focus) { if (focus) label(); return; }
    focus = active;
    syncClasses();
    if (focus) {
      if (!btn) {
        btn = document.createElement('button');
        btn.type = 'button';
        btn.id = 'focusExit';
        btn.className = 'focus-exit';
        btn.addEventListener('click', exitToSettings);
        document.body.appendChild(btn);
      }
      // Окно Telegram может быть свёрнуто наполовину — раскрываем на весь экран.
      const app = window.Telegram && window.Telegram.WebApp;
      if (app && app.expand) { try { app.expand(); } catch (e) { /* высота окна не критична */ } }
    } else if (btn) {
      btn.remove();
      btn = null;
    }
    label();
  }

  function sync(viewName) {
    lastViewName = viewName;
    apply();
  }

  // Экран выполнения внутри навыков/миологии: настройки показывают интерфейс,
  // сама тренировка — фокус. Вызывается из представлений при каждой отрисовке.
  function setExercise(isExercise) {
    exercise = !!isExercise;
    if (lastViewName && ROUTES_CONDITIONAL.indexOf(lastViewName) !== -1) apply();
  }

  // Поворот экрана или изменение размера: включаем и выключаем режим на лету.
  if (window.matchMedia) {
    [MOBILE_QUERY].forEach((query) => {
      const media = window.matchMedia(query);
      const onChange = () => { if (lastViewName) apply(); };
      if (media.addEventListener) media.addEventListener('change', onChange);
      else if (media.addListener) media.addListener(onChange);
    });
  }

  window.MedzoFocusMode = { sync, setExercise, exitToSettings, isActive: function () { return focus; } };
})();
