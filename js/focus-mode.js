/* Фокус-режим: тренировки и теория открываются без интерфейса сайта —
   на экране остаётся только материал и управление тренировкой.
   Включается в Telegram и на мобильных устройствах (мобильная раскладка +
   сенсорный экран). Возврат к интерфейсу — кнопкой «Интерфейс» внизу экрана;
   она же скрывает интерфейс обратно. На обычном десктопе всё как раньше. */
(function () {
  'use strict';
  // Маршруты, которые открываются в фокус-режиме: прохождение тестов,
  // теория 1 коллоквиума (конспект, карточки, билеты), теория и навыки 2 коллоквиума.
  const FOCUS_ROUTES = ['run', 'anatomy-oral', 'myology', 'anatomy-skills'];
  // Мобильная раскладка: тот же порог, на котором включается нижняя панель сайта.
  const MOBILE_QUERY = '(max-width: 700px)';
  const COARSE_QUERY = '(pointer: coarse)';

  function matches(query) {
    return !!(window.matchMedia && window.matchMedia(query).matches);
  }

  function isTelegram() {
    if (window.MedzoTelegramLaunch) return true;
    const app = window.Telegram && window.Telegram.WebApp;
    return !!(app && app.initData);
  }

  // Мобильный веб: телефон или планшет с сенсорным экраном в узкой раскладке.
  // Узкое окно на десктопе с мышью интерфейс не скрывает.
  function isMobileWeb() {
    return matches(MOBILE_QUERY) && matches(COARSE_QUERY);
  }

  let focus = false, revealed = false, btn = null, lastViewName = null;

  function label() {
    if (!btn) return;
    btn.textContent = revealed ? 'Скрыть интерфейс' : 'Интерфейс';
    btn.title = revealed ? 'Вернуться к тренировке' : 'Показать меню и навигацию';
    btn.setAttribute('aria-pressed', String(revealed));
  }

  function syncClasses() {
    document.documentElement.classList.toggle('focus-mode', focus);
    document.documentElement.classList.toggle('ui-revealed', focus && revealed);
  }

  function toggle() {
    if (!focus) return;
    revealed = !revealed;
    syncClasses();
    label();
  }

  function sync(viewName) {
    lastViewName = viewName;
    const active = FOCUS_ROUTES.indexOf(viewName) !== -1 && (isTelegram() || isMobileWeb());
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

  // Поворот экрана или изменение размера: включаем и выключаем режим на лету.
  if (window.matchMedia) {
    [MOBILE_QUERY, COARSE_QUERY].forEach((query) => {
      const media = window.matchMedia(query);
      const onChange = () => { if (lastViewName) sync(lastViewName); };
      if (media.addEventListener) media.addEventListener('change', onChange);
      else if (media.addListener) media.addListener(onChange);
    });
  }

  window.MedzoFocusMode = { sync, toggle, isActive: function () { return focus; } };
})();
