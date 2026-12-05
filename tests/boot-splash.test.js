/* Экран загрузки (js/boot.js + #bootSplash в index.html): тема до первой
   отрисовки, заставка до первого экрана, подсказка при долгой загрузке или сбое. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const { bootApp } = require('./helpers/app-dom.cjs');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const bootSource = fs.readFileSync(path.join(root, 'js/boot.js'), 'utf8');
const splashMarkup = html.match(/<div id="bootSplash"[\s\S]*?<a class="skip-link"/)[0].replace(/<a class="skip-link"$/, '');

/** Только boot.js и заставка; таймеры ручные, чтобы проверить «долго» без ожидания. */
function bootOnly({ theme, dark = false } = {}) {
  const timers = [];
  const dom = new JSDOM('<!DOCTYPE html><html><head><meta name="theme-color" content="#f4f6fb"></head><body>' + splashMarkup + '</body></html>', {
    runScripts: 'outside-only', url: 'https://medzo.test/', pretendToBeVisual: true,
  });
  const { window } = dom;
  if (theme) window.localStorage.setItem('anatomy-colloquium-theme', theme);
  window.matchMedia = (q) => ({ matches: dark && /dark/.test(q), media: q, addEventListener() {}, removeEventListener() {} });
  window.setTimeout = (fn, ms) => { timers.push({ fn, ms }); return timers.length; };
  window.clearTimeout = (id) => { if (timers[id - 1]) timers[id - 1].fn = null; };
  window.requestAnimationFrame = (fn) => { fn(); return 1; };
  window.eval(bootSource);
  const run = (ms) => { for (const t of timers.splice(0)) if (t.fn && t.ms <= ms) t.fn(); else if (t.fn) timers.push(t); };
  return { window, doc: window.document, splash: () => window.document.getElementById('bootSplash'), run };
}

test('тема из настроек ставится до отрисовки: без белой вспышки у тёмной темы', () => {
  const dark = bootOnly({ theme: 'dark' });
  assert.equal(dark.doc.documentElement.dataset.theme, 'dark');
  assert.equal(dark.doc.querySelector('meta[name="theme-color"]').content, '#0b0f1a');
  assert.equal(bootOnly({ theme: 'light', dark: true }).doc.documentElement.dataset.theme, 'light');
  assert.equal(bootOnly({ dark: true }).doc.documentElement.dataset.theme, 'dark', '«авто» следует системе');
  assert.equal(bootOnly().doc.documentElement.dataset.themePref, 'auto');
});

test('заставка видна, пока идёт запуск; ready() плавно убирает её и разблокирует страницу', async () => {
  const b = bootOnly();
  assert.ok(b.doc.documentElement.classList.contains('medzo-booting'));
  b.window.MedzoBoot.ready();
  b.window.MedzoBoot.ready(); // повторный вызов безопасен
  await Promise.resolve(); await Promise.resolve();
  assert.ok(b.splash().classList.contains('is-leaving'), 'исчезает плавно');
  assert.equal(b.splash().getAttribute('aria-hidden'), 'true');
  b.run(1000);
  assert.equal(b.splash(), null, 'удалена из DOM');
  assert.equal(b.doc.documentElement.classList.contains('medzo-booting'), false);
});

test('долгая загрузка: подсказка «Обновить»; приложение уже запущено — заставка уходит сама', () => {
  const slow = bootOnly();
  slow.run(8000);
  assert.ok(slow.splash().classList.contains('is-slow'));
  assert.match(slow.splash().textContent, /дольше обычного/);
  assert.ok(slow.splash().querySelector('[data-boot-reload]'));

  const lazy = bootOnly();
  lazy.window.AT = { route: () => 'histology' }; // приложение есть, ждёт ленивый раздел
  lazy.run(8000);
  assert.equal(lazy.splash().classList.contains('is-slow'), false);
  assert.equal(lazy.window.MedzoBoot.done, true, 'уступает место «Загружаем…» самого раздела');
});

test('сбой запуска: не загрузился скрипт — сообщение об ошибке; битая картинка — не сбой', () => {
  const b = bootOnly();
  const img = b.doc.createElement('img'); b.doc.body.appendChild(img);
  img.dispatchEvent(new b.window.Event('error'));
  assert.equal(b.splash().classList.contains('is-error'), false, 'картинка не ломает запуск');
  const script = b.doc.createElement('script'); b.doc.body.appendChild(script);
  script.dispatchEvent(new b.window.Event('error'));
  assert.ok(b.splash().classList.contains('is-error'));
  assert.match(b.splash().textContent, /Не удалось запустить приложение/);
});

test('без JavaScript заставки нет: она показывается только при html.medzo-booting', () => {
  const css = html.match(/<style>([\s\S]*?)<\/style>/)[1];
  assert.match(css, /\.boot-splash \{ display: none; \}/);
  assert.match(css, /\.medzo-booting \.boot-splash \{/);
  assert.match(css, /prefers-reduced-motion/);
  const head = html.slice(0, html.indexOf('</head>'));
  assert.ok(head.indexOf('js/boot.js') < head.indexOf('css/styles.css'), 'boot.js — до стилей и тела');
  assert.match(fs.readFileSync(path.join(root, 'sw.js'), 'utf8'), /'\.\/js\/boot\.js\?v=/, 'boot.js есть в офлайн-кэше');
});

test('настоящее приложение: после первого экрана заставки нет, интерфейс доступен', async () => {
  const app = await bootApp({ hash: '#/' });
  try {
    await app.waitFor(() => !app.$('#bootSplash'), { message: 'заставка снята' });
    assert.equal(app.document.documentElement.classList.contains('medzo-booting'), false);
    assert.ok(app.$('#app .view'));
    assert.deepEqual(app.errors, []);
  } finally { app.close(); }
});
