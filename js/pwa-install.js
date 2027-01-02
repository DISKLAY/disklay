/* Состояние установки PWA для настроек. Никаких запросов к серверу. */
(function () {
  'use strict';

  let deferredPrompt = null;
  let acceptedPending = false;
  let installedByEvent = false;

  function standalone() {
    try {
      return !!((window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
        (window.navigator && window.navigator.standalone === true) ||
        /(?:^|[?&])source=pwa(?:&|$)/.test(String(window.location.search || '').slice(1)) ||
        /^android-app:\/\//.test(document.referrer || ''));
    } catch (_) { return false; }
  }

  function iosSafari() {
    const ua = String(navigator.userAgent || '');
    const ios = /iPhone|iPad|iPod/i.test(ua) ||
      (navigator.platform === 'MacIntel' && Number(navigator.maxTouchPoints) > 1);
    return ios && /Safari/i.test(ua) && !/(CriOS|FxiOS|EdgiOS|OPiOS)/i.test(ua);
  }

  function state() {
    if (installedByEvent || standalone()) {
      return { status: 'installed', label: 'Приложение установлено', description: 'Medzo уже установлено на этом устройстве.' };
    }
    if (acceptedPending) {
      return { status: 'pending', label: 'Ожидаем установку', description: 'Завершите подтверждение установки в окне браузера.' };
    }
    if (deferredPrompt) {
      return { status: 'available', label: 'Можно установить', description: 'Установите Medzo, чтобы запускать его отдельно от вкладок браузера.', action: 'Установить приложение' };
    }
    if (iosSafari()) {
      return { status: 'manual', label: 'Доступна ручная установка', description: 'В Safari нажмите «Поделиться», затем «На экран Домой».', action: 'Как установить' };
    }
    return { status: 'unavailable', label: 'Установка недоступна', description: 'Этот браузер сейчас не предоставляет установку приложения. Попробуйте открыть Medzo в поддерживаемом браузере.' };
  }

  function notify() {
    try { window.dispatchEvent(new CustomEvent('medzo-pwa-state', { detail: state() })); } catch (_) { /* старый браузер */ }
  }

  window.addEventListener('beforeinstallprompt', function (event) {
    event.preventDefault();
    deferredPrompt = event;
    acceptedPending = false;
    notify();
  });

  window.addEventListener('appinstalled', function () {
    installedByEvent = true;
    acceptedPending = false;
    deferredPrompt = null;
    notify();
  });

  async function install() {
    if (standalone() || installedByEvent) return { status: 'installed' };
    if (iosSafari()) return { status: 'manual' };
    if (!deferredPrompt) return { status: 'unavailable' };
    const promptEvent = deferredPrompt;
    deferredPrompt = null;
    try {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      acceptedPending = !!(choice && choice.outcome === 'accepted');
      notify();
      return { status: acceptedPending ? 'pending' : 'dismissed' };
    } catch (_) {
      notify();
      return { status: 'unavailable' };
    }
  }

  window.addEventListener('pageshow', notify);
  window.addEventListener('focus', notify);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) notify(); });

  window.MedzoPWA = { state, install, refresh: notify };
  notify();
})();
