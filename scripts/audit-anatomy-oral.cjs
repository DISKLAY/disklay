/* Устная подготовка 1 коллоквиума сегодня — это конспект и билеты:
   карточек больше нет, старый адрес ?section=cards перенаправляет в конспект
   (js/app.js), а их сохранённые оценки не удаляются. Аудит проверяет живые
   сценарии: редирект старой ссылки, конспект (текст, краткое повторение,
   иллюстрации, «Развернуть всё», поиск), вход из «Теории», билеты из хаба
   «Учёба» (новая навигация), оценки пунктов и ответ в конспекте с возвратом. */
const { chromium } = require('./audit-browser.cjs');
const assert = require('node:assert/strict');
const base = process.env.AUDIT_BASE_URL || 'http://127.0.0.1:8001/';
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
  try {
    for (const width of [195, 320, 390, 768, 1440]) for (const theme of ['light', 'dark']) {
      const p = await b.newPage({ viewport: { width, height: 900 } }), errors = [];
      p.on('pageerror', (e) => errors.push(e.message));
      await p.addInitScript((theme) => {
        localStorage.setItem('anatomy-colloquium-theme', theme);
        if (!localStorage.getItem('anatomy-colloquium-selected')) localStorage.setItem('anatomy-colloquium-selected', '1');
        if (!localStorage.getItem('anatomy-oral-1-v1')) localStorage.setItem('anatomy-oral-1-v1', JSON.stringify({ tickets: { 1: { practical: { 1: 'known' }, theory: { 2: 'again' } } }, cards: { 3: 'known' } }));
      }, theme);

      // Старая ссылка на карточки ведёт в конспект, оценки карточек не теряются.
      await p.goto(base + '#/anatomy-oral?section=cards');
      await p.waitForSelector('.oral-list');
      assert.match(p.url(), /#\/anatomy-oral\?section=notes$/, 'старый адрес перенаправлен в конспект');
      assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem('anatomy-oral-1-v1')).cards['3']), 'known', 'сохранённая оценка карточки пережила редирект');

      // Конспект: 72 темы, исходный текст, краткое повторение, иллюстрации.
      assert.equal(await p.locator('[data-oral-note]').count(), 72);
      const first = p.locator('[data-oral-note]').first();
      await first.locator(':scope > summary').click();
      assert.match(await first.innerText(), /Кости черепа, такие как лобная, теменная, височная/);
      assert.ok(await first.locator('.oral-source-text strong').count() > 0);
      await first.locator('.oral-brief > summary').click();
      assert.match(await first.innerText(), /Примеры и ориентиры/);
      assert.match(await first.innerText(), /плечевые кости/);
      await first.locator('.oral-pages > summary').click();
      assert.ok(await first.locator('.oral-pages img').count() > 0);
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1));

      // «Развернуть всё / Свернуть всё» — настоящий интерактив конспекта.
      const expand = p.locator('[data-note-expand]');
      await expand.click();
      assert.equal(await expand.getAttribute('aria-pressed'), 'true');
      assert.equal(await p.evaluate(() => [...document.querySelectorAll('[data-oral-note]')].every((el) => el.open)), true, 'все темы раскрыты');
      await expand.click();
      assert.equal(await expand.getAttribute('aria-pressed'), 'false');
      assert.equal(await p.evaluate(() => [...document.querySelectorAll('[data-oral-note]')].every((el) => !el.open)), true, 'все темы свёрнуты');

      // Поиск по теории.
      await p.locator('[data-oral-search]').fill('периодонтом');
      assert.ok(await p.locator('[data-oral-note]:visible').count() > 0);
      await p.locator('[data-oral-search]').fill('медиальную клиновидную косточку');
      assert.equal(await p.locator('[data-oral-note]:visible').count(), 1);
      await p.locator('[data-oral-search]').fill('крестец');
      assert.ok(await p.locator('[data-oral-note]:visible').count() > 0);
      await p.locator('[data-oral-search]').fill('xxzzzz');
      assert.equal(await p.locator('[data-oral-empty]').isVisible(), true);
      await p.locator('[data-oral-search]').fill('');
      assert.equal(await p.locator('[data-oral-note]:visible').count(), 72);

      // Вход в конспект из «Теории».
      await p.goto(base + '#/theory?section=notes');
      await p.locator('#app a[href="#/anatomy-oral?section=notes"]').first().click();
      await p.waitForSelector('.oral-list');

      // Билеты — вход из хаба «Учёбы» (новая навигация), а не из ленты тренировок.
      await p.goto(base + '#/study');
      await p.locator('a[href="#/anatomy-tickets"]').first().click();
      await p.waitForSelector('.mt-grid');
      assert.equal(await p.locator('.mt-tile').count(), 35);
      await p.locator('.mt-tile').first().click();
      await p.waitForSelector('.mt-ticket');
      assert.equal(await p.locator('.mt-item').count(), 13);
      const item0 = p.locator('.mt-item').first();
      assert.match(await item0.innerText(), /Arcus anterior atlantis/);
      assert.equal(await item0.locator('[data-mt-rate="known"]').getAttribute('aria-pressed'), 'true', 'seed: практика 1 = знаю');
      assert.equal(await p.locator('.mt-item').nth(11).locator('[data-mt-rate="again"]').getAttribute('aria-pressed'), 'true', 'seed: теория 2 = повторить');
      await item0.locator('[data-mt="toggle"]').click();
      assert.equal(await item0.locator('[data-mt-hint]').isVisible(), false);
      await item0.locator('[data-mt="hint"]').click();
      assert.equal(await item0.locator('[data-mt-hint]').isVisible(), true);
      assert.match(await p.locator('.mt-item').nth(5).innerText(), /Foramen jugulare/);
      const pdf = p.locator('a.mt-source');
      assert.match(await pdf.getAttribute('href'), /colloquium-1-tickets\.pdf#page=1$/);
      const response = await p.request.get(base + 'assets/anatomy/tickets/35.webp');
      assert.equal(response.status(), 200);

      // Ответ в конспекте и возврат к тому же билету.
      const item11 = p.locator('.mt-item').nth(11);
      await item11.locator('[data-mt="toggle"]').click();
      await item11.locator('.mt-answers a').first().click();
      await p.waitForSelector('[data-ticket-return]');
      assert.equal(await p.locator('[data-topic="35"]').getAttribute('open'), '');
      await p.locator('[data-ticket-return]').click();
      await p.waitForSelector('.mt-ticket');
      assert.equal(await p.locator('.mt-item').nth(11).locator('.mt-item__body').isVisible(), true);
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1));
      assert.deepEqual(errors, []);
      await p.close();
      console.log(width, theme, 'OK');
    }
  } finally { await b.close(); }
})().catch((e) => { console.error(e); process.exitCode = 1; });
