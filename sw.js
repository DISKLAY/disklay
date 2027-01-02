/* Medzo — service worker: офлайн-оболочка + кэш посещённых ресурсов.
   Только same-origin GET; запросы к Supabase и Telegram всегда идут в сеть.
   HTML-навигация — network-first с запасным index.html; навигация к PDF и прочим
   файлам не перехватывается. Статика — stale-while-revalidate в отдельном
   ограниченном кэше; его свежая копия важнее предзагруженной. Тяжёлые ленивые модули не предзагружаются.

   Обновление: новая версия ставится целиком (если хоть один файл PRECACHE не
   скачался, установка отменяется и остаётся старая) и ждёт. Страница показывает
   «Доступна новая версия» и по нажатию шлёт SKIP_WAITING (js/sw-register.js),
   поэтому старый код и новые файлы не смешиваются в одной вкладке.
   VERSION и все метки ?v= меняет только скрипт: npm run version:bump */
const VERSION = '20270102-13';
const CACHE = 'medzo-pwa-' + VERSION;
const RUNTIME = 'medzo-runtime-' + VERSION;
const RUNTIME_LIMIT = 120;
const NAV_TIMEOUT_MS = 4000;

const PRECACHE = [
  './',
  './index.html',
  './manifest.webmanifest',
  './assets/favicon.svg',
  './js/navigation-rollout.js?v=20270102-13',
  './js/telegram-boot.js?v=20270102-13',
  './js/bank-loader.js?v=20270102-13',
  './js/offline-mode.js?v=20270102-13',
  './js/modules.js?v=20270102-13',
  './js/review-schedule.js?v=20270102-13',
  './js/memorize.js?v=20270102-13',
  './js/core.js?v=20270102-13',
  './js/game.js?v=20270102-13',
  './js/ui.js?v=20270102-13',
  './js/germ-squad.js?v=20270102-13',
  './js/chess-moves.js?v=20270102-13',
  './js/chess-review.js?v=20270102-13',
  './js/views-study.js?v=20270102-13',
  './js/study-snapshot.js?v=20270102-13',
  './js/study-sync-engine.js?v=20270102-13',
  './js/study-merge.js?v=20270102-13',
  './js/oral-snapshot.js?v=20270102-13',
  './js/myology-snapshot.js?v=20270102-13',
  './js/profile-photo.js?v=20270102-13',
  './js/study-sync.js?v=20270102-13',
  './js/promo-codes.js?v=20270102-13',
  './js/feedback.js?v=20270102-13',
  './js/pwa-install.js?v=20270102-13',
  './js/section-search.js?v=20270102-13',
  './js/views-pages.js?v=20270102-13',
  './js/views-hubs.js?v=20270102-13',
  './js/views-rewards.js?v=20270102-13',
  './js/course-drawer.js?v=20270102-13',
  './js/teacher-reviews.js?v=20270102-13',
  './js/fullscreen.js?v=20270102-13',
  './js/garland.js?v=20270102-13',
  './js/focus-mode.js?v=20270102-13',
  './js/image-zoom.js?v=20270102-13',
  './js/views-histology.js?v=20270102-13',
  './js/histology.js?v=20270102-13',
  './js/myology-data.js?v=20270102-13',
  './js/myology-source.js?v=20270102-13',
  './js/myology-supplement.js?v=20270102-13',
  './js/myology-skills.js?v=20270102-13',
  './js/myology-atlas-data.js?v=20270102-13',
  './js/myology-atlas-view.js?v=20270102-13',
  './js/skills-ru.js?v=20270102-13',
  './js/views-myology.js?v=20270102-13',
  './js/tickets-view.js?v=20270102-13',
  './js/myology-tickets-data.js?v=20270102-13',
  './js/views-myology-tickets.js?v=20270102-13',
  './js/views-anatomy-oral.js?v=20270102-13',
  './js/views-cns-theory.js?v=20270102-13',
  './js/notes-kit.js?v=20270102-13',
  './js/anatomy-tickets-data.js?v=20270102-13',
  './js/views-anatomy-tickets.js?v=20270102-13',
  './js/anatomy-skills-photos-data.js?v=20270102-13',
  './js/anatomy-skills-photos-view.js?v=20270102-13',
  './js/views-anatomy-skills.js?v=20270102-13',
  './js/views-theory.js?v=20270102-13',
  './js/views-skills-hub.js?v=20270102-13',
  './css/myology.css?v=20270102-13',
  './css/teacher-reviews.css?v=20270102-13',
  './css/anatomy-skills.css?v=20270102-13',
  './css/anatomy-oral.css?v=20270102-13',
  './css/notes.css?v=20270102-13',
  './js/app.js?v=20270102-13',
  './js/boot.js?v=20270102-13',
  './js/onboarding.js?v=20270102-13',
  './js/sw-register.js?v=20270102-13',
  './css/styles.css?v=20270102-13',
  './js/data/questions.js?v=20270102-13',
  './js/data/answers.js?v=20270102-13',
  './js/data/exam.js?v=20270102-13',
  './js/data/colloquium-2.js?v=20270102-13',
  './js/data/colloquium-3.js?v=20270102-13',
  './js/data/colloquium-4.js?v=20270102-13',
  './js/data/colloquium-5.js?v=20270102-13',
  './js/data/colloquium-6.js?v=20270102-13',
  './js/data/colloquium-7.js?v=20270102-13',
  './js/data/credit-1.js?v=20270102-13',
  './js/data/credit-2.js?v=20270102-13',
  './js/data/dental-2.js?v=20270102-13',
  './js/data/dental-3.js?v=20270102-13',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/icon-maskable-192.png',
  './assets/icons/icon-maskable-512.png',
  './assets/icons/apple-touch-icon.png',
  './assets/medzo-mark-transparent.png?v=20270102-13'
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // addAll атомарен: битая версия не установится и не вытеснит рабочую.
    await cache.addAll(PRECACHE.map((url) => new Request(url, { cache: 'reload' })));
    // Первая установка: ждать некого, страница ещё не под контролем SW.
    if (!self.registration.active) await self.skipWaiting();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key !== CACHE && key !== RUNTIME).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

function cacheable(response) {
  /* Кладём в кэш только полные ответы; 206 (Range, типично для PDF) не кэшируем,
     иначе полный запрос потом получит обрезанный ответ. */
  return !!response && response.status === 200;
}

function isHtml(response) {
  return /^text\/html\b/i.test(response.headers.get('content-type') || '');
}

/* Навигация к странице приложения: корень, *.html или путь без расширения. */
function appNavigation(url) {
  const last = url.pathname.split('/').pop();
  return last === '' || /\.html?$/i.test(last) || !last.includes('.');
}

async function trim(cache) {
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - RUNTIME_LIMIT; i++) await cache.delete(keys[i]);
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // Range-запросы (просмотр PDF, медиа) идут мимо кэша целиком.
  if (request.headers.has('range')) return;

  if (request.mode === 'navigate') {
    if (!appNavigation(url)) return;
    // Сеть в приоритете, но не дольше NAV_TIMEOUT_MS: на медленном мобильном
    // интернете окно PWA иначе долго стоит пустым (чёрным в тёмной теме).
    // Тогда отдаём сохранённую оболочку, а свежая докачивается в кэш в фоне.
    const network = fetch(request).then(async (fresh) => {
      if (cacheable(fresh) && isHtml(fresh) && (!url.search || url.search === '?source=pwa')) {
        const cache = await caches.open(CACHE);
        await cache.put('./index.html', fresh.clone());
      }
      return fresh;
    });
    event.respondWith((async () => {
      const shell = async () => (await caches.match('./index.html')) || (await caches.match('./'));
      let timer = 0;
      const slow = new Promise((resolve) => { timer = setTimeout(resolve, NAV_TIMEOUT_MS, null); });
      try {
        const first = await Promise.race([network, slow]);
        if (first) return first;
        const cached = await shell();
        if (cached) { event.waitUntil(network.catch(() => null)); return cached; }
        return await network;
      } catch (error) {
        const cached = await shell();
        if (cached) return cached;
        throw error;
      } finally {
        clearTimeout(timer);
      }
    })());
    return;
  }

  const refresh = fetch(request).then(async (response) => {
    if (cacheable(response)) {
      try {
        const cache = await caches.open(RUNTIME);
        await cache.put(request, response.clone());
        await trim(cache);
      } catch (error) { /* кэш переполнен — не критично */ }
    }
    return response;
  }).catch(() => null);

  event.respondWith((async () => {
    // Сначала RUNTIME: caches.match проверяет кэши в порядке создания, и старая
    // копия из предзагрузки перекрыла бы свежую, скачанную фоновым обновлением.
    const runtime = await caches.open(RUNTIME);
    const cached = (await runtime.match(request, { ignoreVary: true })) || (await caches.match(request, { ignoreVary: true }));
    if (cached) {
      event.waitUntil(refresh);
      return cached;
    }
    const response = await refresh;
    if (response) return response;
    return new Response('Нет подключения — ресурс ещё не сохранён в кэше.', {
      status: 503,
      statusText: 'Offline',
      headers: { 'Content-Type': 'text/plain; charset=utf-8' }
    });
  })());
});
