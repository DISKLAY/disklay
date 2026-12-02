/* Telegram Mini App — фокус-режим для тренировок/теории.
   Показываем только контент, прячем топбар/сайдбар/футер.
   Кнопка .tg-focus-toggle возвращает интерфейс. */
(function () {
  'use strict';
  const STORAGE_KEY = 'medzo-tg-focus';
  const FOCUS_ROUTES = new Set(['train', 'exam', 'run', 'summary', 'histology', 'anatomy-skills', 'anatomy-oral', 'myology', 'theory', 'mistakes']);
  // Дополнительно: если открыт любой тренажёр (tests) — тоже можно в фокус, но только когда уже в run
  // Поэтому проверяем не только route, но и наличие карточки тренировки в DOM
  function isTelegram() {
    return !!(window.MedzoTelegramLaunch || document.documentElement.classList.contains('telegram-mini-app') || window.TelegramWebviewProxy || (window.Telegram && window.Telegram.WebApp && window.Telegram.WebApp.initData));
  }
  function isMobileSite() {
    try {
      return window.matchMedia('(max-width: 900px)').matches || window.matchMedia('(pointer: coarse)').matches || window.matchMedia('(hover: none)').matches;
    } catch (_) { return false; }
  }
  function isFocusEligibleRoute() {
    try {
      const hash = location.hash.replace(/^#/, '') || '/';
      const path = hash.split('?')[0];
      const seg = path.split('/').filter(Boolean)[0] || 'dashboard';
      if (FOCUS_ROUTES.has(seg)) return true;
      // также считаем фокусом любой экран с карточкой тренировки
      if (document.querySelector('.ps-card, .histo-card, .ps-view .ps-card, .myo-view .ps-card, .histo-run-top, .ps-run-top')) return true;
      // теория myology/anatomy-oral тоже
      if (seg === 'myology' || seg === 'anatomy-oral') return true;
      return false;
    } catch (_) { return false; }
  }
  function prefersFocus() {
    // пользователь явно вышел — не навязываем
    try {
      if (sessionStorage.getItem(STORAGE_KEY) === 'off') return false;
      // если явно включил — уважаем
      if (sessionStorage.getItem(STORAGE_KEY) === 'on') return true;
    } catch (_) {}
    return true;
  }
  function applyFocus(on) {
    const html = document.documentElement;
    if (on) html.classList.add('tg-focus');
    else html.classList.remove('tg-focus');
    // обновим текст кнопки
    updateButton();
    try {
      if (isTelegram() && window.Telegram && window.Telegram.WebApp && typeof window.Telegram.WebApp.expand === 'function') {
        // расширяем WebApp при входе в фокус
        if (on) window.Telegram.WebApp.expand();
      }
    } catch (_) {}
  }
  function isFocus() {
    return document.documentElement.classList.contains('tg-focus');
  }
  function enable() {
    applyFocus(true);
    try { sessionStorage.setItem(STORAGE_KEY, 'on'); } catch (_) {}
  }
  function disable() {
    applyFocus(false);
    try { sessionStorage.setItem(STORAGE_KEY, 'off'); } catch (_) {}
  }
  function toggle() {
    if (isFocus()) disable();
    else enable();
  }
  function autoEnableIfNeeded() {
    if (!isTelegram()) return;
    if (!isFocusEligibleRoute()) return;
    if (!prefersFocus()) return;
    // не включаем повторно если уже в фокусе
    if (isFocus()) return;
    // включаем только когда действительно в тренировке/теории, а не на дашборде
    enable();
  }
  function updateButton() {
    const btn = document.getElementById('tgFocusToggle');
    if (!btn) return;
    const inFocus = isFocus();
    btn.setAttribute('aria-pressed', String(inFocus));
    btn.setAttribute('aria-label', inFocus ? 'Показать меню и навигацию' : 'Скрыть интерфейс, оставить тренажёр');
  }
  function createButton() {
    if (document.getElementById('tgFocusToggle')) return;
    const btn = document.createElement('button');
    btn.id = 'tgFocusToggle';
    btn.type = 'button';
    btn.className = 'tg-focus-toggle';
    btn.setAttribute('aria-pressed', 'false');
    btn.innerHTML = '<span class="tg-focus-toggle__icon" aria-hidden="true">⛶</span><span class="when-nofocus">На весь экран</span><span class="when-focus">☰ Меню</span>';
    btn.addEventListener('click', function (e) {
      e.preventDefault();
      toggle();
    });
    document.body.appendChild(btn);
    updateButton();
  }
  // публичный API для app.js
  window.MedzoTelegramFocus = {
    isTelegram: isTelegram,
    isFocus: isFocus,
    isMobileSite: isMobileSite,
    enable: enable,
    disable: disable,
    toggle: toggle,
    autoEnableIfNeeded: autoEnableIfNeeded,
    applyFocus: applyFocus,
    update: function () { if (isTelegram()) autoEnableIfNeeded(); }
  };

  // Инициализация после DOM
  function init() {
    createButton();
    // Если уже в фокусе по сохранённому состоянию — восстановим
    try {
      if (isTelegram() && sessionStorage.getItem(STORAGE_KEY) === 'on') applyFocus(true);
    } catch (_) {}
    // Наблюдаем смены хэша и рендеры
    window.addEventListener('hashchange', function () {
      // сбрасываем ручной off при уходе с фокус-маршрута, чтобы при следующем заходе снова включился
      if (!isFocusEligibleRoute()) {
        try { if (sessionStorage.getItem(STORAGE_KEY) === 'off') { /* оставляем off до следующего eligible */ } } catch (_) {}
      } else {
        // зашли в новый eligible — если был off из-за предыдущего выхода, даём шанс снова автоматически?
        // не сбрасываем сразу, пользователь сам решит
        autoEnableIfNeeded();
      }
    });
    // AT.rerender вызывается после каждого рендера — подпишемся через MutationObserver на появление карточек
    const observer = new MutationObserver(function () {
      if (isFocusEligibleRoute()) autoEnableIfNeeded();
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });
    // Также слушаем кастомное событие от вьюх
    window.addEventListener('medzo-tg-focus-enable', enable);
    window.addEventListener('medzo-tg-focus-disable', disable);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
