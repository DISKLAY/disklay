/* Behavioural test harness: boots the real index.html with all its scripts in
   jsdom, the way a browser would, but in-process and in a few hundred ms.
   Files are served from the repository through a fake origin, network calls go
   to a mock `fetch`, and tests interact through the DOM (hash, clicks, forms).

   Use it for "what does the user see after X" checks. Pixel layout, real
   scrolling and media playback still need the Chromium audits (scripts/audit-*). */
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM, VirtualConsole, requestInterceptor } = require('jsdom');

const ROOT = path.join(__dirname, '..', '..');
const ORIGIN = 'http://medzo.test';
const TYPES = { '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.html': 'text/html', '.svg': 'image/svg+xml' };

function staticResponse(url) {
  const { pathname } = new URL(url);
  const file = path.join(ROOT, decodeURIComponent(pathname));
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return new Response('not found', { status: 404 });
  // Images, fonts and media are irrelevant for DOM behaviour: skip decoding them.
  const type = TYPES[path.extname(file)];
  if (!type) return new Response(null, { status: 204 });
  return new Response(fs.readFileSync(file), { headers: { 'Content-Type': type } });
}

/** Mock for Supabase Edge Functions: handlers[name](body, headers) → JSON or throws.
 *  Return { __status, body } for a non-200 answer; a missing handler acts as offline. */
function functionsFetch(handlers, calls) {
  return async (input, init = {}) => {
    const url = String(input && input.url || input);
    const match = url.match(/\/functions\/v1\/([\w-]+)/);
    if (!match) throw new TypeError('network disabled in tests: ' + url);
    let body = {};
    try { body = JSON.parse(init.body || '{}'); } catch (_) { /* non-JSON body */ }
    const headers = init.headers || {};
    calls.push({ fn: match[1], action: body.action, body, headers });
    const handler = handlers[match[1]];
    if (!handler) throw new TypeError('offline');
    const out = await handler(body, headers);
    const status = out && out.__status || 200;
    return new Response(JSON.stringify(out && out.__status ? out.body : out), { status, headers: { 'Content-Type': 'application/json' } });
  };
}

// Seeded states of js/navigation-rollout.js (schema 1) for bootApp({ navigation }).
const NAVIGATION_SEEDS = {
  legacy: { schema: 1, mode: 'legacy', cohort: 'returning', createdAt: 1, changedAt: 0, offer: 'declined', notice: 'none', restore: 'none', feedback: { status: 'waiting', shown: 0, snoozeUntil: 0 }, visits: { count: 0, lastAt: 0 }, newSince: 0 },
  new: { schema: 1, mode: 'new', cohort: 'new', createdAt: 1, changedAt: 0, offer: 'none', notice: 'seen', restore: 'none', feedback: { status: 'dismissed', shown: 0, snoozeUntil: 0 }, visits: { count: 0, lastAt: 0 }, newSince: 1 },
};

/**
 * @param {object} [options]
 * @param {string} [options.hash]      start address, e.g. '#/tests'
 * @param {object} [options.storage]   localStorage entries set before any script runs
 * @param {boolean} [options.phone]    matchMedia reports a phone (focus mode etc.)
 * @param {boolean} [options.seenTour] mark the first-visit tour as seen (default true)
 * @param {boolean} [options.seenSettingsHint] the one-time settings hint was already shown (default true)
 * @param {boolean} [options.seenGift] the New Year gift pop-up and dot were already seen (default true)
 * @param {boolean} [options.seenNewAppearance] the red dot of the new appearance was already seen (default true)
 * @param {number} [options.now] fixed Date.now() for date-dependent features
 * @param {object} [options.functions] { 'medzo-study-sync': body => response, ... }
 * @param {boolean} [options.reducedMotion] matchMedia reports prefers-reduced-motion: reduce
 * @param {boolean} [options.offline] navigator.onLine is false at start (app.setOnline() changes it)
 * @param {'legacy'|'new'|'auto'} [options.navigation] navigation version (js/navigation-rollout.js):
 *   'legacy' (default) — an existing installation that already declined the offer, i.e. the
 *   interface most tests describe; 'new' — the new navigation, intro already seen;
 *   'auto' — nothing is seeded, detection runs on `storage` as on a real device.
 *   An explicit `storage['medzo-navigation-v1']` always wins.
 * @param {object} [options.session]   sessionStorage entries set before any script runs
 */
async function bootApp(options = {}) {
  const { hash = '#/', storage = {}, phone = false, seenTour = true, seenSettingsHint = true, seenGift = true, seenNewAppearance = true, now, functions = {}, offline = false, reducedMotion = false, navigation = 'legacy', session = {} } = options;
  let onLine = !offline;
  const errors = [], calls = [];
  let reloadRequested = false;
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', (e) => {
    // jsdom does not implement navigation: remember location.reload() so the
    // test can continue in a fresh document (app.reloaded()).
    if (e.type === 'not-implemented' && /navigation/i.test(e.message)) { reloadRequested = true; return; }
    if (e.type !== 'not-implemented' && e.type !== 'css-parsing') errors.push(e.cause ? String(e.cause.stack || e.cause) : e.message);
  });
  virtualConsole.on('error', (...args) => errors.push(args.map(String).join(' ')));
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const dom = new JSDOM(html, {
    url: ORIGIN + '/' + hash,
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    virtualConsole,
    resources: { interceptors: [requestInterceptor((request) => (request.url.startsWith(ORIGIN) ? staticResponse(request.url) : new Response(null, { status: 204 })))] },
    beforeParse(window) {
      if (seenTour) window.localStorage.setItem('medzo-tour-seen-v1', '1');
      if (seenSettingsHint) window.localStorage.setItem('medzo-settings-tip-v1', 'hint');
      if (seenGift) window.localStorage.setItem('medzo-newyear-gift-v1', 'seen');
      if (seenNewAppearance) window.localStorage.setItem('medzo-new-appearance-v1', 'chess');
      if (now !== undefined) window.Date.now = () => now;
      const navState = NAVIGATION_SEEDS[navigation];
      if (navState) window.localStorage.setItem('medzo-navigation-v1', JSON.stringify(navState));
      for (const [key, value] of Object.entries(storage)) window.localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
      for (const [key, value] of Object.entries(session)) window.sessionStorage.setItem(key, String(value));
      const small = /max-width:\s*(\d+)px/;
      window.matchMedia = (query) => {
        const m = String(query).match(small);
        const matches = (reducedMotion && /prefers-reduced-motion:\s*reduce/.test(query)) || (phone ? (!!m && Number(m[1]) >= 390) || /coarse/.test(query) : false);
        return { matches, media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} };
      };
      // Browser APIs jsdom lacks but the app relies on (sync hashing, cloning).
      if (!window.crypto.subtle) Object.defineProperty(window.crypto, 'subtle', { value: require('node:crypto').webcrypto.subtle });
      if (!window.structuredClone) window.structuredClone = structuredClone;
      if (!window.Response) window.Response = Response;
      Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => onLine });
      window.fetch = functionsFetch(functions, calls);
      window.scrollTo = () => {};
      window.HTMLElement.prototype.scrollIntoView = function () {};
      window.HTMLDialogElement && (window.HTMLDialogElement.prototype.showModal ||= function () { this.open = true; });
    }
  });
  const { window } = dom;
  const app = {
    window, document: window.document, errors, calls,
    /** Let pending timers, microtasks and lazy script loads finish. */
    async settle(ms = 30) {
      for (let i = 0; i < 3; i++) await new Promise((resolve) => setTimeout(resolve, ms));
    },
    async go(next) {
      window.location.hash = next;
      await app.waitFor(() => window.AT && window.AT.route && window.location.hash === next);
      await app.settle();
    },
    async waitFor(predicate, { timeout = 4000, message = 'condition' } = {}) {
      const started = Date.now();
      for (;;) {
        let value;
        try { value = predicate(); } catch (_) { value = false; }
        if (value) return value;
        if (Date.now() - started > timeout) throw new Error('waitFor timed out: ' + message);
        await new Promise((resolve) => setTimeout(resolve, 15));
      }
    },
    get reloadRequested() { return reloadRequested; },
    /** Toggle the network and fire the matching window event. */
    setOnline(value) { onLine = !!value; window.dispatchEvent(new window.Event(value ? 'online' : 'offline')); },
    /** Same storage and address in a new document — what location.reload() does. */
    async reloaded() {
      const saved = {};
      for (let i = 0; i < window.localStorage.length; i++) { const key = window.localStorage.key(i); saved[key] = window.localStorage.getItem(key); }
      const next = window.location.hash || '#/';
      window.close();
      return bootApp({ ...options, hash: next, storage: saved, session: {}, seenTour: false, seenSettingsHint: false, seenGift: false, offline: !onLine });
    },
    $: (selector) => window.document.querySelector(selector),
    $$: (selector) => Array.from(window.document.querySelectorAll(selector)),
    text: (selector) => (window.document.querySelector(selector)?.textContent || '').replace(/\s+/g, ' ').trim(),
    click(selector) {
      const el = typeof selector === 'string' ? window.document.querySelector(selector) : selector;
      if (!el) throw new Error('no element ' + selector);
      el.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
    },
    close() { window.close(); }
  };
  await app.waitFor(() => window.AT && window.AT.route && window.document.querySelector('#app .view'), { message: 'app boot' });
  await app.settle();
  return app;
}

module.exports = { bootApp, ORIGIN };
