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
    // в обязательных разделах вход обязателен — игнорируем сохранённый off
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
  function syncFocus() {
    if (isFocusEligibleRoute()) {
      if (!isFocus()) enable();
    } else {
      if (isFocus()) disable();
    }
  }
  function autoEnableIfNeeded() {
    // обязательный вход — для всех устройств, без проверки Telegram
    syncFocus();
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
    btn.innerHTML = '<span class="tg-focus-toggle__icon" aria-hidden="true">☰</span><span class="when-focus">Меню</span>';
    btn.addEventListener('click', function (e) {
      e.preventDefault();
      disable();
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
    syncFocus: syncFocus,
    update: function () { syncFocus(); }
  };

  // Инициализация после DOM
  function init() {
    createButton();
    syncFocus();
    // Наблюдаем смены хэша и рендеры
    window.addEventListener('hashchange', function () {
      syncFocus();
    });
    // AT.rerender вызывается после каждого рендера — подпишемся через MutationObserver на появление карточек
    const observer = new MutationObserver(function () {
      syncFocus();
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });
    // Также слушаем кастомное событие от вьюх
    window.addEventListener('medzo-tg-focus-enable', enable);
    window.addEventListener('medzo-tg-focus-disable', disable);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
