/* Фокус-режим: пока идёт само упражнение (тест, навык, препарат) или чтение
   теории, интерфейс сайта скрыт — на экране только рабочий блок и кнопка
   выхода к настройкам.

   Режим включает не маршрут, а сам экран: при каждой отрисовке роутер
   открывает «сбор» (begin), экран упражнения во время mount вызывает
   enter({exit, label}), после mount роутер закрывает сбор (commit). Так
   настройки, выбор базы, итоги и справочники остаются обычными страницами,
   а внутренние экраны навыков и гистологии (без смены адреса) тоже получают
   фокус.

   Где включается: в Telegram Mini App и на любых маленьких экранах —
   телефонах и планшетах. На широком экране обычный интерфейс не мешает.

   Выход ничего не сбрасывает: сессия остаётся сохранённой, вернуться к ней
   можно кнопкой «Продолжить» в настройках, начать заново — кнопкой
   «Начать новый тест» там же. */
(function () {
  'use strict';
  // Телефоны и планшеты: узкий экран или сенсорный планшет до 1366 px.
  const SMALL_QUERY = '(max-width: 1024px), (pointer: coarse) and (max-width: 1366px)';

  function matches(query) {
    return !!(window.matchMedia && window.matchMedia(query).matches);
  }

  function isTelegram() {
    if (window.MedzoTelegramLaunch) return true;
    const app = window.Telegram && window.Telegram.WebApp;
    return !!(app && app.initData);
  }

  function eligible() {
    return isTelegram() || matches(SMALL_QUERY);
  }

  let request = null;      // что запросил текущий экран: {exit, label}
  let depth = 0;           // вложенные отрисовки (AT.go внутри mount)
  let focus = false;
  let bar = null;

  function runExit() {
    const target = request && request.exit;
    if (!target) return;
    if (typeof target === 'function') { target(); return; }
    if (window.AT && typeof window.AT.go === 'function') window.AT.go(target);
    else location.hash = target;
  }

  function buildBar() {
    const el = document.createElement('div');
    el.className = 'focus-bar';
    el.id = 'focusBar';
    const exit = document.createElement('button');
    exit.type = 'button';
    exit.id = 'focusExit';
    exit.className = 'focus-bar__exit';
    exit.addEventListener('click', runExit);
    el.appendChild(exit);
    // Кнопка полного экрана есть всегда, а видимость решает js/fullscreen.js
    // при каждой синхронизации: в Telegram полный экран становится доступен
    // только после загрузки SDK — возможно, уже посреди теста.
    const fs = window.MedzoFullscreen;
    if (fs) {
      const full = document.createElement('button');
      full.type = 'button';
      full.className = 'focus-bar__full';
      full.hidden = !fs.supported();
      full.setAttribute('data-fullscreen-toggle', '');
      full.addEventListener('click', () => fs.toggle());
      el.appendChild(full);
    }
    document.body.appendChild(el);
    return el;
  }

  function label() {
    if (!bar) return;
    const exit = bar.querySelector('#focusExit') || bar.firstChild;
    const text = (request && request.label) || 'К настройкам';
    exit.textContent = '← ' + text;
    exit.setAttribute('aria-label', text + '. Прогресс сохранится');
    exit.title = 'Выйти. Прогресс сохранится';
    if (window.MedzoFullscreen && window.MedzoFullscreen.sync) window.MedzoFullscreen.sync();
  }

  function apply() {
    const active = !!request && eligible();
    if (active !== focus) {
      focus = active;
      document.documentElement.classList.toggle('focus-mode', focus);
      if (focus) {
        if (!bar) bar = buildBar();
        // Окно Telegram может быть свёрнуто наполовину — раскрываем на весь экран.
        const app = window.Telegram && window.Telegram.WebApp;
        if (app && app.expand) { try { app.expand(); } catch (e) { /* высота окна не критична */ } }
      } else if (bar) {
        bar.remove();
        bar = null;
      }
    }
    label();
  }

  /** Роутер: начинается отрисовка экрана, прежний запрос сбрасывается. */
  function begin() {
    // Вложенная отрисовка (AT.go из mount) целиком заменяет экран — её запрос
    // и решает, нужен ли фокус.
    request = null;
    depth++;
  }

  /** Роутер: отрисовка закончена — применяем то, что запросил экран. */
  function commit() {
    depth = Math.max(0, depth - 1);
    if (depth === 0) apply();
  }

  /** Экран упражнения или чтения: включить фокус. exit — адрес или функция. */
  function enter(options) {
    request = { exit: (options && options.exit) || '#/', label: options && options.label };
    if (depth === 0) apply();
  }

  /** Выключить фокус немедленно (например, экран сам перешёл к итогам). */
  function leave() {
    request = null;
    if (depth === 0) apply();
  }

  // Поворот экрана или изменение размера: включаем и выключаем режим на лету.
  if (window.matchMedia) {
    const media = window.matchMedia(SMALL_QUERY);
    const onChange = () => apply();
    if (media.addEventListener) media.addEventListener('change', onChange);
    else if (media.addListener) media.addListener(onChange);
  }

  window.MedzoFocusMode = {
    begin, commit, enter, leave, exit: runExit,
    isActive: function () { return focus; },
    isRequested: function () { return !!request; },
    eligible
  };
})();
