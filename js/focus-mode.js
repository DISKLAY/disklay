/* Фокус-режим для Telegram: тренировки и теория открываются без интерфейса
   сайта — на экране остаётся только материал и управление тренировкой.
   Возврат к интерфейсу — кнопкой «Интерфейс» внизу экрана; она же скрывает
   интерфейс обратно. Вне Telegram приложение работает как обычно. */
(function () {
  'use strict';
  // Маршруты, которые в Telegram открывают в фокус-режиме: прохождение тестов,
  // теория 1 коллоквиума (конспект, карточки, билеты), теория и навыки 2 коллоквиума.
  const FOCUS_ROUTES = ['run', 'anatomy-oral', 'myology', 'anatomy-skills'];

  function isTelegram() {
    if (window.MedzoTelegramLaunch) return true;
    const app = window.Telegram && window.Telegram.WebApp;
    return !!(app && app.initData);
  }

  let focus = false, revealed = false, btn = null;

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
    const active = isTelegram() && FOCUS_ROUTES.indexOf(viewName) !== -1;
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

  window.MedzoFocusMode = { sync, toggle, isActive: function () { return focus; } };
})();
