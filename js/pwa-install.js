/* Управление установкой Medzo как PWA. Никаких запросов к серверу. */
(function (root) {
  'use strict';

  let installPrompt = null;
  let installPending = false;
  let pendingTimer = null;
  let appInstalled = false;
  // Факт установки сохраняем между запусками: в обычной вкладке браузер может
  // не показать ни prompt, ни standalone. Флаг снимается при новом
  // beforeinstallprompt (браузер снова предлагает установку — значит, снято).
  // getInstalledRelatedApps здесь не помогает: без related_apps в манифесте
  // он собственную копию приложения не возвращает.
  const INSTALLED_KEY = 'medzo-pwa-installed';
  function storedInstalled() {
    try { return !!(root.localStorage && root.localStorage.getItem(INSTALLED_KEY) === '1'); } catch (_) { return false; }
  }
  function storeInstalled(value) {
    try {
      if (!root.localStorage) return;
      if (value) root.localStorage.setItem(INSTALLED_KEY, '1');
      else root.localStorage.removeItem(INSTALLED_KEY);
    } catch (_) { /* приватный режим и встроенные браузеры */ }
  }
  const listeners = new Set();
  const IOS_UA = navigator.userAgent || '';
  const IOS = /iPad|iPhone|iPod/i.test(IOS_UA) ||
    (navigator.platform === 'MacIntel' && Number(navigator.maxTouchPoints) > 1);
  // В iOS-браузерах вне Safari (Chrome/Firefox/Edge) «На экран Домой» не работает.
  const IOS_SAFARI = IOS && !/CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo/i.test(IOS_UA);

  function installed() {
    if (appInstalled || storedInstalled()) return true;
    try {
      if (root.MedzoFullscreen && typeof root.MedzoFullscreen.installed === 'function' && root.MedzoFullscreen.installed()) return true;
    } catch (_) { /* используем независимые признаки ниже */ }
    try {
      if (navigator.standalone === true) return true;
      return !!(root.matchMedia && (
        root.matchMedia('(display-mode: standalone)').matches ||
        root.matchMedia('(display-mode: minimal-ui)').matches ||
        root.matchMedia('(display-mode: window-controls-overlay)').matches
      ));
    } catch (_) { return false; }
  }

  function embedded() {
    try {
      return !!(root.MedzoTelegramLaunch || (root.self !== root.top));
    } catch (_) { return true; }
  }

  function state() {
    if (installed()) return { status: 'installed', label: 'Установлено', message: 'Medzo уже установлено на этом устройстве.' };
    if (installPending) return { status: 'pending', label: 'Ожидает подтверждения', message: 'Завершите установку в системном окне браузера.' };
    if (installPrompt) return { status: 'available', label: 'Доступно', message: 'Установите Medzo, чтобы запускать его отдельно от вкладок браузера.' };
    if (embedded()) return { status: 'unavailable', label: 'Недоступно здесь', message: 'Откройте Medzo в Safari или Chrome — встроенный браузер не поддерживает установку.' };
    if (IOS && !IOS_SAFARI) return { status: 'unavailable', label: 'Недоступно здесь', message: 'На iOS приложение устанавливается только через Safari — откройте Medzo в Safari.' };
    if (IOS) return { status: 'manual', label: 'Ручная установка', message: 'Нажмите «Поделиться» в меню браузера и выберите «На экран Домой».' };
    if (!root.isSecureContext || !('serviceWorker' in navigator)) {
      return { status: 'unavailable', label: 'Недоступно', message: 'Этот браузер или способ открытия не поддерживает установку приложения.' };
    }
    return { status: 'unavailable', label: 'Сейчас недоступно', message: 'Браузер пока не предлагает установку. Попробуйте меню браузера: «Установить приложение» или «Добавить на главный экран».' };
  }

  function notify() {
    const current = state();
    listeners.forEach((listener) => { try { listener(current); } catch (_) { /* один подписчик не мешает остальным */ } });
    try { root.dispatchEvent(new root.CustomEvent('medzo-pwa-state', { detail: current })); } catch (_) { /* старый браузер */ }
  }

  root.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    appInstalled = false;
    storeInstalled(false);
    installPrompt = event;
    notify();
  });

  root.addEventListener('appinstalled', () => {
    clearTimeout(pendingTimer);
    appInstalled = true;
    storeInstalled(true);
    installPrompt = null;
    installPending = false;
    notify();
  });

  ['pageshow', 'focus'].forEach((name) => root.addEventListener(name, notify));
  if (root.matchMedia) {
    ['(display-mode: standalone)', '(display-mode: minimal-ui)', '(display-mode: window-controls-overlay)'].forEach((query) => {
      try {
        const media = root.matchMedia(query);
        if (media.addEventListener) media.addEventListener('change', notify);
        else if (media.addListener) media.addListener(notify);
      } catch (_) { /* браузер без matchMedia */ }
    });
  }

  async function install() {
    if (!installPrompt || installed()) return false;
    const prompt = installPrompt;
    installPrompt = null; // событие можно использовать только один раз
    try {
      installPending = true;
      notify();
      await prompt.prompt();
      const choice = await prompt.userChoice;
      installPending = !!(choice && choice.outcome === 'accepted');
      if (installPending) {
        // appinstalled — единственный надёжный сигнал завершённой установки, но
        // если установка после согласия сорвалась, событие может не прийти:
        // не оставляем блок в ожидании до перезагрузки.
        clearTimeout(pendingTimer);
        pendingTimer = setTimeout(() => {
          if (installPending && !appInstalled) { installPending = false; notify(); }
        }, 120000);
        notify();
        return true;
      }
      notify();
      return false;
    } catch (_) {
      clearTimeout(pendingTimer);
      installPending = false;
      notify();
      return false;
    }
  }

  function mount(section) {
    if (!section) return;
    const button = section.querySelector('[data-pwa-install]');
    const status = section.querySelector('[data-pwa-status]');
    const help = section.querySelector('[data-pwa-help]');
    function render(current) {
      if (!button || !status) return;
      button.hidden = current.status !== 'available';
      button.disabled = current.status !== 'available';
      status.textContent = current.label;
      status.dataset.status = current.status;
      if (help) help.textContent = current.message;
    }
    render(state());
    const listener = render;
    listeners.add(listener);
    if (button) button.addEventListener('click', install);
    const cleanup = () => {
      listeners.delete(listener);
      if (button) button.removeEventListener('click', install);
    };
    if (root.AT && typeof root.AT.onCleanup === 'function') root.AT.onCleanup(cleanup);
  }

  root.MedzoPwaInstall = { state, installed, install, mount, refresh: notify };
  notify();
})(window);
