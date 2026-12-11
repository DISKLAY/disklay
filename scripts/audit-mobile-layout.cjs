/* Optional browser layout audit. Start the static site first; see README. */
const { chromium, openHistologySection } = require('./audit-browser.cjs');
const BASE_URL = process.env.AUDIT_BASE_URL || 'http://127.0.0.1:8001/';
const cases = process.env.AUDIT_ZOOM_ONLY ? [{width:390, zoom:2}] : [195, 240, 320, 375, 768, 1001, 1024, 1100, 1101, 1280, 1600].map(width => ({ width, zoom: 1 }));
if (!process.env.AUDIT_ZOOM_ONLY) cases.push({ width: 390, zoom: 2 });
const routes = ['', 'tests', 'train', 'exam', 'mistakes', 'theory', 'portfolio', 'stats', 'rewards', 'profile', 'settings?section=key', 'settings', 'histology'];

(async () => {
  const browser = await chromium.launch({
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
    args: ['--no-sandbox'],
  });
  const failures = [];
  try {
    for (const { width, zoom } of cases) {
      const page = await browser.newPage({ viewport: { width, height: 850 } });
      page.on('pageerror', error => failures.push(`${width}px (zoom ${zoom}): ${error.message}`));
      if (zoom !== 1) await page.addInitScript(zoom => {
        document.addEventListener('DOMContentLoaded', () => { document.documentElement.style.zoom = String(zoom); });
      }, zoom);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(BASE_URL);
      async function route(name) {
        await page.evaluate(name => { location.hash = '#/' + name; }, name);
        await page.waitForFunction(name => window.AT && AT.route() === (name.split('?')[0] || 'dashboard'), name);
        if (name === 'histology') await page.waitForSelector('.histo-setup');
      }
      // Restarting over an unfinished histology session asks for confirmation.
      async function startHisto(selector) {
        await page.locator(selector).click();
        const ok = page.locator('.modal [data-modal="ok"]');
        // Курсор остался там, где был прошлый клик. Если он попал на нижний край
        // кнопки окна, .btn:hover (translateY(-1px)) дёргает её туда-обратно
        // бесконечно, и Playwright ждёт «стабильности» до таймаута. Уводим курсор.
        await ok.waitFor({ timeout: 700 }).then(async () => { await page.mouse.move(0, 0); await ok.click(); }, () => {});
      }
      async function scan(label) {
        await page.waitForTimeout(100);
        const issues = await page.evaluate(() => {
          const viewport = document.documentElement.clientWidth, found = [], seen = new Set();
          if (document.documentElement.scrollWidth > viewport + 1) found.push('страница шире окна');
          for (const el of document.querySelectorAll('body *')) {
            if (el.closest('svg, .germ-squad-flight, .skip-link')) continue;
            const horizontalRail = el.closest('.course-sidebar:not(.is-expanded) #courseSidebarContents');
            if (horizontalRail && getComputedStyle(horizontalRail).overflowX === 'auto') continue;
            // Screen-reader-only text is 1×1 px with clipped overflow by design.
            if (el.closest('.visually-hidden')) continue;
            // Tab strips (training strip, histology tabs) scroll horizontally on
            // phones: items past the edge are reachable by scrolling the strip.
            let rail = el.parentElement, inRail = false;
            while (rail && rail !== document.body) { const ox = getComputedStyle(rail).overflowX; if (ox === 'auto' || ox === 'scroll') { inRail = true; break; } rail = rail.parentElement; }
            if (inRail) continue;
            const style = getComputedStyle(el), rect = el.getBoundingClientRect();
            if (style.display === 'none' || style.visibility === 'hidden' || rect.width < 1 || rect.height < 1) continue;
            // These are deliberately scrollable, or use ellipsis/native input rendering.
            if (el.closest('.code-hint, .course-toggle__current') || el.tagName === 'INPUT') continue;
            // Обрезка многоточием задумана (бейдж базы в строке пути и т. п.): ширину проверяем по рамке выше.
            const ellipsis = style.textOverflow === 'ellipsis' && style.overflowX === 'hidden';
            const name = `${el.tagName}.${String(el.className).replace(/\s+/g, '.')}`;
            const sidebar = el.closest('.course-sidebar');
            const sidebarRect = sidebar && sidebar.getBoundingClientRect();
            const clippedBySidebar = sidebar && el !== sidebar && (rect.left < sidebarRect.left - 1 || rect.right > sidebarRect.right + 1);
            if ((rect.left < -1 || rect.right > viewport + 1 || clippedBySidebar) && !seen.has('x' + name)) {
              seen.add('x' + name); found.push(`${name}: за границей экрана`);
            }
            // In the image viewer the stage and its overlay may contain markers that
            // protrude past the picture; the viewport deliberately scrolls/clips them.
            const viewerStage = el.matches('.histo-viewer__stage, .histo-viewer__markers, .histo-structure-image, .histo-markers');
            // Marker numbers intentionally sit outside their rings; page overflow is checked separately.
            if (!viewerStage && !ellipsis && !el.classList.contains('histo-marker') && el.clientWidth && el.scrollWidth > el.clientWidth + 2 &&
                style.overflowX !== 'auto' && style.overflowX !== 'scroll' &&
                !['HTML', 'BODY'].includes(el.tagName) && !seen.has('s' + name)) {
              seen.add('s' + name); found.push(`${name}: содержимое шире блока`);
            }
          }
          return found;
        });
        if (issues.length) failures.push(`${width}px (zoom ${zoom}), ${label}: ${issues.join('; ')}`);
      }
      for (const name of routes) {
        await route(name);
        await scan(name || 'dashboard');
        if (name === 'settings?section=key') {
          await page.locator('.key-advanced').evaluate(el => { el.open = true; });
          await scan('key-import');
        }
        if (name === 'histology') {
          await page.locator('#courseToggle').click();
          await scan('histology-sidebar');
          await page.locator('#courseToggle').click();
          await startHisto('[data-histo="start"]');
          await page.waitForSelector('.histo-image img');
          await scan('histology-choice');
          await page.locator('.histo-image__open').click();
          await page.waitForSelector('.histo-image-dialog[open]');
          await scan('histology-image-dialog');
          await page.locator('[data-zoom-toggle]').click();
          await page.locator('[data-zoom-close]').click();
          await page.waitForSelector('.histo-image-dialog', {state: 'detached'});
          await page.locator('[data-histo="select"]').first().click();
          await page.locator('[data-histo="check"]').click();
          await scan('histology-feedback');
          if (await page.locator('.histo-review').count()) {
            await page.locator('.histo-review summary').click();
            await scan('histology-annotated');
          }
          await page.locator('[data-histo="setup"]:visible, #focusExit:visible').first().click();
          await page.locator('[data-histo="mode"][data-value="text"]').click();
          await startHisto('[data-histo="start"]');
          await scan('histology-input');
          await page.locator('#histoAnswer').fill('Неоднозначный ответ');
          await page.locator('[data-histo-form] button[type="submit"]').click();
          await scan('histology-self-check');
          await page.locator('[data-histo="setup"]:visible, #focusExit:visible').first().click();
          for (const tab of ['errors', 'stats', 'atlas', 'structures']) {
            await openHistologySection(page, tab);
            await scan('histology-' + tab);
            if (tab === 'atlas') {
              await page.locator('#atlasSearch').fill('трахея');
              await page.locator('[data-atlas-item]:visible > summary').first().click();
              await scan('histology-atlas-open');
              await page.locator('[data-histo="atlas-photo"]:visible').first().click();
              await page.waitForSelector('.histo-image-dialog[open]');
              await scan('histology-atlas-viewer');
              await page.locator('[data-zoom-close]').click();
              await page.waitForSelector('.histo-image-dialog', {state: 'detached'});
            }
          }
          await startHisto('[data-histo="structure-start"]');
          await page.waitForSelector('.histo-structure-image img');
          await scan('histology-structure-point');
          await page.locator('[data-histo="structure-zoom"]').click();
          await page.waitForSelector('.histo-image-dialog[open]');
          await scan('histology-structure-viewer');
          await page.locator('[data-zoom-close]').click();
          await page.waitForSelector('.histo-image-dialog', {state: 'detached'});
          await page.locator('.histo-marker-choice').first().click();
          await page.locator('[data-histo="structure-check"]').click();
          await scan('histology-structure-feedback');
          await page.locator('[data-histo="structure-setup"]:visible, #focusExit:visible').first().click();
          await page.locator('[data-histo="structure-mode"][data-value="name"]').click();
          await startHisto('[data-histo="structure-start"]');
          await scan('histology-structure-name');
          await page.locator('[data-histo="structure-option"]').first().click();
          await page.locator('[data-histo="structure-check"]').click();
          await scan('histology-structure-name-feedback');
          // The run is a focus screen on phones: leave it before switching sections.
          await page.locator('[data-histo="structure-setup"]:visible, #focusExit:visible').first().click();
          await openHistologySection(page, 'theory');
          await page.waitForSelector('[data-theory-filter]');
          await scan('histology-theory-setup');
          await startHisto('[data-histo="theory-start"]');
          await scan('histology-theory-question');
          await page.locator('[data-histo="theory-select"]').first().click();
          await page.locator('[data-histo="theory-check"]').click();
          await scan('histology-theory-feedback');
        }
      }
      await page.evaluate(() => {
        const questions = AT.dataset.questions;
        const long = questions.filter(q => q.options.join(' ').length > 500).slice(0, 2);
        AT.startSession({ mode: 'train', ids: (long.length ? long : questions.slice(0, 2)).map(q => q.id) });
      });
      await route('run');
      await page.waitForSelector('.option');
      await scan('training-question');
      // Move off controls from prior screens so hover transforms cannot oscillate at a border.
      await page.mouse.move(0, 0);
      await page.locator('.option').first().click();
      await page.locator('[data-action="check"]').click();
      await scan('training-feedback');
      await page.evaluate(() => AT.startSession({ mode: 'exam', ids: AT.dataset.questions.slice(0, 20).map(q => q.id) }));
      await route('');
      await route('run');
      await page.waitForSelector('.dot-grid');
      await scan('exam-run');
      await route('');
      await page.locator('#courseToggle').click();
      await page.locator('#courseSidebar').evaluate(panel => { panel.querySelectorAll('.course-sidebar__group').forEach(group => { group.open = true; }); });
      await scan('sidebar');
      const sidebarFits = await page.evaluate(() => {
        const r = document.querySelector('#courseSidebar').getBoundingClientRect();
        const close = document.querySelector('#courseToggle').getBoundingClientRect();
        return r.left >= -1 && r.right <= innerWidth + 1 && close.left >= 0 && close.right <= innerWidth;
      });
      if (!sidebarFits) failures.push(`${width}px (zoom ${zoom}): боковая панель или её кнопка закрытия за экраном`);
      await page.locator('#courseToggle').click();
      if (width === 1024 && zoom === 1) {
        for (const destination of ['theory', 'portfolio', 'stats']) {
          await page.locator('#courseToggle').click();
          await page.locator(`#anatomySidebar [data-sidebar-route="${destination}"]`).click();
          await page.waitForFunction(name => AT.route() === name, destination);
          const active = await page.locator(`#anatomySidebar [data-sidebar-route="${destination}"]`).getAttribute('aria-current');
          if (active !== 'page') failures.push(`Меню: не отмечен текущий раздел ${destination}`);
          if (await page.locator('#courseToggle').getAttribute('aria-expanded') !== 'false') failures.push(`Панель должна сворачиваться после перехода в ${destination}`);
        }
      }
      await page.evaluate(() => AT.ui.toast('Длинное уведомление с важной информацией для пользователя'));
      await scan('toast');
      await page.evaluate(() => { AT.ui.confirmDialog({ title: 'Подтверждение действия', text: 'Длинное сообщение для проверки размещения диалога на узком экране. '.repeat(3) }); });
      await page.waitForSelector('.modal.is-open');
      await scan('confirmation-dialog');
      await page.locator('[data-modal="cancel"]').last().click();
      await page.waitForSelector('.modal', {state: 'detached'});
      for (const bank of ['1', '2', '3', '4', '5', '6', '7', 'credit-1', 'credit-2', 'stom-2', 'stom-3']) {
        await page.evaluate(bank => { localStorage.setItem('anatomy-colloquium-selected', bank); location.hash = '#/key'; }, bank);
        await page.reload();
        await page.waitForSelector('.key-list');
        await scan('key-bank-' + bank);
      }
      if (width === 320 && zoom === 1) {
        for (const theme of ['light', 'dark']) for (const accent of ['default', 'anime', 'rickmorty', 'breakingbad']) {
          await route('');
          await page.evaluate(({theme, accent}) => {
            document.documentElement.dataset.theme = theme;
            document.documentElement.dataset.accent = accent;
          }, {theme, accent});
          await scan(`dashboard-${theme}-${accent}`);
        }
        await page.evaluate(() => {
          const q = AT.dataset.questions[0];
          AT.annotations.toggleFavorite(q.id);
          AT.annotations.setComment(q.id, 'ДлиннаяЗаметкаБезПробелов'.repeat(6));
          AT.recordAttempt(q, false, [1]);
          AT.save(true);
        });
        for (const name of ['portfolio', 'mistakes', 'stats']) {
          await route(name);
          await scan(name + '-populated');
        }
      }
      await page.close();
      console.log(`Проверена ширина ${width}px, масштаб ${zoom}×`);
    }
  } finally {
    await browser.close();
  }
  if (failures.length) {
    console.error(failures.join('\n'));
    process.exitCode = 1;
  } else console.log('Переполнений в проверенных состояниях не найдено.');
})().catch(error => { console.error(error); process.exitCode = 1; });
