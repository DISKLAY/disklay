/* Фокус-режим: во время тренировки или чтения теории интерфейс сайта скрыт —
   на экране только материал и кнопка «Интерфейс».
   Распространяется на все разделы тренировки без исключений: прохождение,
   выбор базы, настройка тестов и экзамена, ошибки, навыки, теория — и на
   тренировки гистологии (препараты, структуры, тесты по теории, ошибки).
   Включается в Telegram и на любых маленьких экранах (мобильная раскладка).
   Кнопка возвращает интерфейс и скрывает его обратно; сессия при этом не
   сбрасывается — продолжить можно баннером «Продолжить», сбросить — начав
   новую тренировку из настроек. */
(function () {
  'use strict';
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

  let focus = false, revealed = false, btn = null, lastViewName = null, lastSection = null;

  // Тренировочные разделы анатомии — весь маршрут целиком.
  const ROUTES_ALWAYS = ['run', 'tests', 'train', 'exam', 'mistakes', 'anatomy-skills', 'myology', 'anatomy-oral'];
  // Гистология — один маршрут с разделами: фокус только в тренировках
  // (препараты, структуры, тесты по теории, ошибки); атлас и статистика — нет.
  const HISTO_TRAINING = ['setup', 'structures', 'theory', 'errors'];

  function routeActive(viewName, section) {
    if (viewName === 'histology') return HISTO_TRAINING.indexOf(section || 'setup') !== -1;
    return ROUTES_ALWAYS.indexOf(viewName) !== -1;
  }

  function syncClasses() {
    document.documentElement.classList.toggle('focus-mode', focus);
    document.documentElement.classList.toggle('ui-revealed', focus && revealed);
  }

  function label() {
    if (!btn) return;
    btn.textContent = revealed ? 'Скрыть интерфейс' : 'Интерфейс';
    btn.title = revealed ? 'Вернуться к тренировке' : 'Показать меню и навигацию; сессия сохранится';
    btn.setAttribute('aria-expanded', String(revealed));
  }

  function toggle() {
    if (!focus) return;
    revealed = !revealed;
    syncClasses();
    label();
    if (revealed && btn && btn.blur) btn.blur();
  }

  function apply() {
    const active = !!lastViewName && routeActive(lastViewName, lastSection) && (isTelegram() || isSmallScreen());
    if (active === focus) { if (focus) label(); return; }
    focus = active;
    if (!focus) revealed = false;
    syncClasses();
    if (focus) {
      if (!btn) {
        btn = document.createElement('button');
        btn.type = 'button';
        btn.id = 'focusExit';
        btn.className = 'focus-exit';
        btn.addEventListener('click', toggle);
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

  function sync(viewName, section) {
    lastViewName = viewName;
    lastSection = section || null;
    apply();
  }

  // Поворот экрана или изменение размера: включаем и выключаем режим на лету.
  if (window.matchMedia) {
    const media = window.matchMedia(MOBILE_QUERY);
    const onChange = () => { if (lastViewName) apply(); };
    if (media.addEventListener) media.addEventListener('change', onChange);
    else if (media.addListener) media.addListener(onChange);
  }

  window.MedzoFocusMode = { sync, toggle, isActive: function () { return focus; } };
})();
