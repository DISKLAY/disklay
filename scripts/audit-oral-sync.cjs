/* Синхронизация оценок устной подготовки (medzo-oral-sync) на актуальном
   интерфейсе: записи меняются через кнопки самооценки в билетах
   (#/anatomy-tickets, data-mt-rate), а оценки старых карточек (cards)
   по-прежнему сохраняются, загружаются и защищены от перезаписи — карточек
   в UI больше нет, но контракт данных и синхронизации не менялся.
   Часы страниц подменены (clock.install): аудит перематывает их (later),
   чтобы срабатывали отложенные проверки синхронизации. */
const { chromium } = require('./audit-browser.cjs');
const assert = require('node:assert/strict');
const base = process.env.AUDIT_BASE_URL || 'http://127.0.0.1:8001/', key = 'anatomy-oral-1-v1', uid = 'p_12345678-1234-4234-8234-123456789abc';
const delay = (ms) => new Promise((r) => setTimeout(r, ms));
// Проверка облака при возвращении на вкладку — если прошла минута; своя
// отправка — после паузы. Перемотка часов заставляет таймеры сработать.
const FOCUS_GAP = 61000, WAKE = 5000;
async function until(fn, msg) { for (let i = 0; i < 250; i++) { if (await fn()) return; await delay(80); } throw Error('Timeout: ' + msg); }
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
  let oral = { revision: 0, snapshot: { schema: 1, tickets: {}, cards: {} } }, offlineB = false, errors = [];
  const later = (dev, ms) => dev.ctx.clock.fastForward(ms);
  const readLocal = (page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) || 'null'), key);
  // Открыть первый пункт билета №1 (если экран уже перерисовался — заново) и поставить оценку.
  async function markFirst(page, rate) {
    if (await page.locator('.mt-grid').count()) {
      await page.locator('.mt-tile').first().click();
      await page.waitForSelector('.mt-ticket');
    }
    const first = page.locator('.mt-item').first();
    if (!(await first.locator('.mt-item__body').isVisible())) await first.locator('[data-mt="toggle"]').click();
    await first.locator(`[data-mt-rate="${rate}"]`).click();
  }
  async function device(name, seed, owner, route, readySelector) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 850 } });
    await ctx.clock.install();
    await ctx.addInitScript(({ seed, key, uid, owner }) => {
      if (!localStorage.getItem('__oral_test_seeded')) {
        localStorage.setItem('__oral_test_seeded', '1');
        if (owner) localStorage.setItem('medzo-oral-sync-owner-v1', owner);
        localStorage.setItem('medzo-study-sync-session-v1', JSON.stringify({ session: 'test', userId: uid, expiresAt: Math.floor(Date.now() / 1000) + 86400 }));
        if (seed) localStorage.setItem(key, JSON.stringify(seed));
      }
    }, { seed, key, uid, owner });
    await ctx.route('**/functions/v1/medzo-credentials', async (route) => {
      const b = route.request().postDataJSON();
      let out = {};
      if (b.action === 'get') out = { revision: 1, snapshot: { schema: 2, records: {} } };
      else if (b.action === 'photo-get') out = { photo: null };
      else if (b.action === 'leaderboard-get') out = { leaders: [], member: null };
      else if (b.action === 'account-get') out = { displayName: 'Тест' };
      return route.fulfill({ headers: { 'Access-Control-Allow-Origin': '*' }, json: out });
    });
    await ctx.route('**/functions/v1/medzo-oral-sync', async (route) => {
      if (name === 'B' && offlineB) return route.abort();
      const b = route.request().postDataJSON();
      let out, status = 200;
      if (b.action === 'get') out = oral;
      else if (b.revision !== oral.revision) { status = 409; out = { error: 'changed' }; }
      else { oral = { revision: oral.revision + 1, snapshot: structuredClone(b.snapshot) }; out = { revision: oral.revision }; }
      return route.fulfill({ status, headers: { 'Access-Control-Allow-Origin': '*' }, json: out });
    });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(name + ': ' + e.message));
    await page.goto(base + route);
    await page.waitForSelector(readySelector);
    return { ctx, page };
  }
  try {
    // A: прежние оценки (билет + карточка) уходят в облако как есть.
    const a = await device('A', { tickets: { '1': { practical: { '1': 'known' } } }, cards: { '1': 'known' } }, null, '#/anatomy-tickets', '.mt-grid');
    await later(a, WAKE);
    await until(() => oral.snapshot.cards['1'] === 'known', 'first oral upload');
    assert.equal(oral.snapshot.tickets['1'].practical['1'], 'known');
    assert.equal(oral.snapshot.schema, 1);

    // B: скачивает и билетную оценку, и унаследованную карточную.
    const b = await device('B', null, null, '#/anatomy-tickets', '.mt-grid');
    await later(b, WAKE);
    await until(async () => (await readLocal(b.page))?.tickets?.['1']?.practical?.['1'] === 'known' && (await readLocal(b.page))?.cards?.['1'] === 'known', 'second device download');

    // A меняет оценку через актуальный UI билетов; карточка в снимке сохраняется.
    await markFirst(a.page, 'again');
    await later(a, WAKE);
    await until(() => oral.snapshot.tickets['1'].practical['1'] === 'again', 'ticket mark uploaded');
    assert.equal(oral.snapshot.cards['1'], 'known');

    // B возвращается на вкладку после паузы — подтягивает чужое изменение.
    await later(b, FOCUS_GAP);
    await b.page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await later(b, WAKE);
    await until(async () => (await readLocal(b.page))?.tickets?.['1']?.practical?.['1'] === 'again', 'other device updates');

    // B офлайн меняет оценку; A в это время снимает свою (повторный клик — снять).
    offlineB = true;
    await markFirst(b.page, 'known');
    assert.equal((await readLocal(b.page)).tickets['1'].practical['1'], 'known', 'offline mark is local only');
    await later(b, WAKE);
    await markFirst(a.page, 'again');
    await later(a, WAKE);
    await until(() => !oral.snapshot.tickets['1']?.practical?.['1'], 'removal uploaded');
    assert.equal(oral.snapshot.cards['1'], 'known', 'legacy card untouched by ticket edits');

    // B снова в сети: конфликт не перезаписывается молча, выбор — за пользователем.
    offlineB = false;
    await b.page.evaluate(() => window.dispatchEvent(new Event('online')));
    await later(b, WAKE);
    await b.page.goto(base + '#/profile');
    await b.page.waitForSelector('[data-sync="oral-push"]');
    assert.equal((await readLocal(b.page)).tickets['1'].practical['1'], 'known', 'local copy not overwritten');
    assert.equal(oral.snapshot.tickets['1'].practical['1'], undefined, 'cloud not overwritten before choice');
    assert.equal(oral.snapshot.cards['1'], 'known');
    await b.page.evaluate(() => { window.AT.ui.confirmDialog = async () => true; });
    await b.page.locator('[data-sync="oral-push"]').click();
    await until(() => oral.snapshot.tickets['1'].practical['1'] === 'known', 'conflict resolved explicitly');

    // C: устройство без базовой точки, со своими прежними оценками — тоже конфликт, ничего не затёрто.
    const c = await device('C', { tickets: {}, cards: { '72': 'again' } }, null, '#/anatomy-oral?section=notes', '.oral-list');
    await later(c, WAKE);
    await c.page.goto(base + '#/profile');
    await c.page.waitForSelector('[data-sync="oral-push"]');
    assert.equal((await readLocal(c.page)).cards['72'], 'again');
    assert.equal(oral.snapshot.cards['1'], 'known');

    // D: чужие оценки на устройстве + пустое облако — ничего не уходит без выбора, в узкой ширине не ломается.
    oral = { revision: 0, snapshot: { schema: 1, tickets: {}, cards: {} } };
    const d = await device('D', { tickets: { '1': { theory: { '1': 'again' } } }, cards: { '4': 'known' } }, '987654321', '#/anatomy-oral?section=notes', '.oral-list');
    await d.page.setViewportSize({ width: 195, height: 850 });
    await later(d, WAKE);
    await d.page.goto(base + '#/profile');
    await d.page.waitForSelector('[data-sync="oral-push"]');
    assert.equal(await d.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true, 'conflict controls do not overflow narrow screens');
    assert.equal(oral.revision, 0);
    const dLocal = await readLocal(d.page);
    assert.equal(dLocal.cards['4'], 'known');
    assert.equal(dLocal.tickets['1'].theory['1'], 'again');

    assert.deepEqual(errors, []);
    await Promise.all([a.ctx.close(), b.ctx.close(), c.ctx.close(), d.ctx.close()]);
    console.log('Oral sync browser audit passed: legacy cards preserved, ticket marks upload/download, focus refresh, removal, offline conflict and explicit choice.');
  } finally { await browser.close(); }
})().catch((e) => { console.error(e); process.exitCode = 1; });
