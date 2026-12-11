/* Existing browser audits exercise a returning visitor; the first-visit flow
   has its own isolated audit-onboarding.cjs. */
const playwright = require(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const markTourSeen = () => { try { localStorage.setItem('medzo-tour-seen-v1', '1'); } catch (_) {} };
// Audits focused on study-sync predate the oral and myology sync services.
// Give every context in-memory defaults for them (and a stub for feedback) so
// unrelated audits never hit the real backend; an audit's own context.route()
// registered later wins.
const sideSync = {
  'medzo-oral-sync': () => ({revision: 0, snapshot: {schema: 1, tickets: {}, cards: {}}}),
  'medzo-myology-sync': () => ({revision: 0, snapshot: {schema: 1, skills: {}, questions: {}}})
};
async function mockSideSync(context) {
  for (const [name, empty] of Object.entries(sideSync)) {
    let cloud = empty();
    await context.route('**/functions/v1/' + name, (route) => {
      const headers = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'POST,OPTIONS'};
      if (route.request().method() === 'OPTIONS') return route.fulfill({status: 204, headers});
      const body = route.request().postDataJSON() || {};
      let out = {ok: true};
      if (body.action === 'get') out = cloud;
      if (body.action === 'put') { cloud = {revision: cloud.revision + 1, snapshot: body.snapshot}; out = {revision: cloud.revision}; }
      return route.fulfill({headers, contentType: 'application/json', body: JSON.stringify(out)});
    });
  }
  // Обратная связь: аудит никогда не должен писать в прод и слать уведомление админу.
  await context.route('**/functions/v1/medzo-feedback', (route) => {
    const headers = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'POST,OPTIONS'};
    if (route.request().method() === 'OPTIONS') return route.fulfill({status: 204, headers});
    const body = route.request().postDataJSON() || {};
    const out = body.action === 'list' ? {items: []} : body.action === 'submit' ? {ok: true, id: 1, notified: false} : {ok: true};
    return route.fulfill({headers, contentType: 'application/json', body: JSON.stringify(out)});
  });
}
const chromium = {
  async launch(...args) {
    const browser = await playwright.chromium.launch(...args);
    const newContext = browser.newContext.bind(browser);
    browser.newContext = async (...options) => {
      const context = await newContext(...options);
      await context.addInitScript(markTourSeen);
      await mockSideSync(context);
      return context;
    };
    const newPage = browser.newPage.bind(browser);
    browser.newPage = async (...options) => {
      const page = await newPage(...options);
      await page.addInitScript(markTourSeen);
      await mockSideSync(page);
      return page;
    };
    return browser;
  }
};
/* Раздел гистологии. На телефоне (до 700px) — вкладка в ленте .histo-nav,
   на ПК и планшете лента скрыта (PR #75), и тот же раздел открывается из
   боковой панели [data-histo-sidebar]. Кликаем то, что видно на этой ширине:
   так аудит проверяет настоящий путь пользователя, а не скрытый элемент. */
async function openHistologySection(page, section) {
  await page.locator(`.histo-nav [data-histo="section"][data-value="${section}"]:visible, [data-histo-sidebar="${section}"]:visible`).first().click();
}

module.exports = {chromium, openHistologySection};
