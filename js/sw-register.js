/* Регистрация service worker и мягкое обновление.
   Новая версия устанавливается в фоне и ждёт; пользователь видит полосу
   «Доступна новая версия» и сам выбирает момент перезагрузки. Так в открытой
   вкладке не смешиваются старые скрипты и новые файлы кэша. */
(function () {
  'use strict';
  if (!('serviceWorker' in navigator)) return;
  let reloading = false;

  function offer(worker) {
    if (!worker || document.getElementById('swUpdate')) return;
    const bar = document.createElement('div');
    bar.id = 'swUpdate';
    bar.className = 'sw-update';
    bar.setAttribute('role', 'status');
    const text = document.createElement('span');
    text.textContent = 'Доступна новая версия Medzo.';
    const apply = document.createElement('button');
    apply.type = 'button';
    apply.className = 'btn btn--primary btn--sm';
    apply.textContent = 'Обновить';
    const later = document.createElement('button');
    later.type = 'button';
    later.className = 'btn btn--ghost btn--sm';
    later.textContent = 'Позже';
    apply.addEventListener('click', function () {
      apply.disabled = true;
      apply.textContent = 'Обновляем…';
      worker.postMessage({ type: 'SKIP_WAITING' });
      // В окне установленного приложения controllerchange иногда не приходит
      // (или приходит, когда вкладка уже «замерла») — перезагружаемся сами.
      setTimeout(function () {
        if (reloading) return;
        reloading = true;
        window.location.reload();
      }, 3000);
    });
    later.addEventListener('click', function () { bar.remove(); });
    bar.append(text, apply, later);
    document.body.appendChild(bar);
  }

  function watch(registration) {
    if (registration.waiting && navigator.serviceWorker.controller) offer(registration.waiting);
    registration.addEventListener('updatefound', function () {
      const worker = registration.installing;
      if (!worker) return;
      worker.addEventListener('statechange', function () {
        // installed + есть controller — это обновление, а не первая установка.
        if (worker.state === 'installed' && navigator.serviceWorker.controller) offer(worker);
      });
    });
  }

  // Первая установка тоже меняет controller (clients.claim) — её не перезагружаем.
  // Перезагрузка нужна только при смене версии: старые скрипты вкладки не должны
  // работать поверх нового кэша (в том числе если «Обновить» нажали в другой вкладке).
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', function () {
    if (reloading || !hadController) return;
    reloading = true;
    window.location.reload();
  });

  window.addEventListener('load', function () {
    navigator.serviceWorker.register('sw.js').then(function (registration) {
      watch(registration);
      // Долгоживущие вкладки (PWA, Telegram) проверяют обновление раз в час.
      setInterval(function () { registration.update().catch(function () {}); }, 3600000);
    }).catch(function () {});
  });
})();
