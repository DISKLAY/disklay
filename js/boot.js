/* Экран загрузки и тема до первой отрисовки.
   Подключается в <head> синхронно (крошечный, без зависимостей), поэтому:
   1) тема из настроек ставится до того, как браузер что-то нарисует — без
      белой вспышки у тех, кто выбрал тёмную;
   2) класс html.medzo-booting включает заставку #bootSplash (index.html):
      пока скрипты в конце <body> грузятся, человек видит логотип, а не
      недособранный интерфейс. Без JavaScript класса нет — нет и заставки.
   Приложение снимает заставку через MedzoBoot.ready() после первой настоящей
   отрисовки (js/app.js). Если запуск затянулся или упал — подсказка с кнопкой
   «Обновить», а не вечная заставка. */
(function () {
  'use strict';
  var root = document.documentElement;
  var THEME_KEY = 'anatomy-colloquium-theme';

  var pref = 'auto';
  try { pref = localStorage.getItem(THEME_KEY) || 'auto'; } catch (_) { /* хранилище недоступно */ }
  var dark = pref === 'dark' || (pref !== 'light' && !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches));
  root.setAttribute('data-theme', dark ? 'dark' : 'light');
  root.setAttribute('data-theme-pref', pref);
  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', dark ? '#0b0f1a' : '#f5f6fb');

  root.classList.add('medzo-booting');

  var SLOW_MS = 8000;    // дольше обычного: снять заставку или показать «Обновить»
  var HIDE_MS = 320;     // плавное исчезновение (совпадает с CSS)
  var FONTS_MAX_MS = 600;
  var done = false, failed = false;

  function splash() { return document.getElementById('bootSplash'); }
  function showHint(kind) {
    var el = splash();
    if (!el || done) return;
    el.classList.add(kind === 'error' ? 'is-error' : 'is-slow');
    var text = el.querySelector('[data-boot-hint-text]');
    if (text && kind === 'error') text.textContent = 'Не удалось запустить приложение. Проверьте интернет и обновите страницу.';
  }
  // Приложение уже запустилось, но ленивый раздел (гистология и т. п.) грузится долго —
  // пусть дальше показывает своё «Загружаем…». Не запустилось — подсказка «Обновить».
  var slowTimer = setTimeout(function () {
    if (window.AT && typeof window.AT.route === 'function' && !failed) ready();
    else showHint('slow');
  }, SLOW_MS);
  // Ошибка до запуска приложения: скорее всего, не догрузился скрипт.
  window.addEventListener('error', function (event) {
    if (done || failed) return;
    var target = event && event.target;
    // Ресурсы (с capture сюда приходят и картинки) — только упавшие скрипты; остальное — ошибки выполнения.
    var fatal = target && target !== window && target.nodeType === 1 ? target.tagName === 'SCRIPT' : !window.AT;
    if (fatal) { failed = true; showHint('error'); }
  }, true);

  function finish() {
    var el = splash();
    root.classList.remove('medzo-booting');
    if (el && el.parentNode) el.parentNode.removeChild(el);
  }

  /** Приложение отрисовало первый экран — убираем заставку (повторные вызовы безопасны). */
  function ready() {
    if (done) return;
    done = true;
    clearTimeout(slowTimer);
    var el = splash();
    if (!el) { finish(); return; }
    var fonts = document.fonts && document.fonts.ready;
    var wait = fonts ? Promise.race([fonts, new Promise(function (r) { setTimeout(r, FONTS_MAX_MS); })]) : Promise.resolve();
    wait.then(function () {
      var raf = window.requestAnimationFrame || function (cb) { return setTimeout(cb, 16); };
      // Два кадра: первый экран уже разложен и нарисован под заставкой.
      raf(function () { raf(function () {
        el.classList.add('is-leaving');
        el.setAttribute('aria-hidden', 'true');
        setTimeout(finish, HIDE_MS);
      }); });
    });
  }

  document.addEventListener('click', function (event) {
    var button = event.target && event.target.closest && event.target.closest('[data-boot-reload]');
    if (button) { event.preventDefault(); try { location.reload(); } catch (_) { /* без reload */ } }
  });

  window.MedzoBoot = { ready: ready, get done() { return done; } };
})();
