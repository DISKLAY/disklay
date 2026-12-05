/* Animated intro (MP4): once, covering a cropped part of the hero, disabled on
   mobile and with reduced motion, removed when it ends or the screen narrows. */
const {chromium} = require('./audit-browser.cjs');
const assert = require('node:assert/strict');
const base = process.env.AUDIT_BASE_URL || 'http://127.0.0.1:8001/';
const CLIP = 'patriotic-baikal-intro.mp4';
const unlock = () => localStorage.setItem('anatomy-colloquium-rewards-shared-v1', JSON.stringify({appearance: 'patriotic', appearances: {patriotic: true}}));
(async () => {
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required']});
  try {
    for (const [width, reduced] of [[1440, false], [390, false], [1440, true]]) {
      const page = await browser.newPage({viewport: {width, height: 900}}), requests = [], errors = [];
      page.on('request', r => { if (r.url().includes(CLIP)) requests.push(r.url()); });
      page.on('pageerror', e => errors.push(e.message));
      await page.addInitScript(unlock);
      if (reduced) await page.emulateMedia({reducedMotion: 'reduce'});
      await page.goto(base); await page.waitForSelector('.hero');
      if (width > 760 && !reduced) {
        await page.waitForSelector('.hero__patriotic-intro.is-playing');
        assert.ok(requests.length >= 1, 'clip requested');
        const video = page.locator('.hero__patriotic-intro video');
        assert.equal(await video.evaluate(el => el.muted && el.playsInline), true, 'muted inline autoplay');
        assert.equal(await video.evaluate(el => getComputedStyle(el).objectFit), 'cover');
        const [heroBox, clipBox] = await Promise.all([page.locator('.hero').boundingBox(), video.boundingBox()]);
        assert.ok(clipBox.width < heroBox.width * 0.4 && clipBox.width > heroBox.width * 0.15 && Math.abs(clipBox.height - heroBox.height) <= 2, 'video uses a smaller crop');
        assert.match(await page.locator('.hero__patriotic-intro').evaluate(el => getComputedStyle(el, '::after').backgroundImage), /linear-gradient/);
        assert.equal(await page.locator('.hero').evaluate(el => el.classList.contains('hero--patriotic-playing')), true);
        // Narrowing to a phone stops the intro and restores the static hero.
        await page.setViewportSize({width: 390, height: 900});
        await page.waitForFunction(() => !document.querySelector('.hero__patriotic-intro'));
        assert.equal(await page.locator('.hero').evaluate(el => el.classList.contains('hero--patriotic-playing')), false);
        assert.ok(await page.locator('.hero').evaluate(el => getComputedStyle(el).backgroundImage.includes('patriotic-shaman')));
      } else {
        await page.waitForTimeout(800);
        assert.equal(requests.length, 0, 'no clip download on mobile / reduced motion');
        assert.equal(await page.locator('.hero__patriotic-intro').count(), 0);
      }
      assert.deepEqual(errors, []); await page.close(); console.log(width, reduced ? 'reduced' : 'normal', 'OK');
    }
    const page = await browser.newPage({viewport: {width: 1440, height: 900}});
    await page.addInitScript(unlock);
    await page.goto(base); await page.waitForSelector('.hero__patriotic-intro.is-playing');
    await page.waitForFunction(() => !document.querySelector('.hero__patriotic-intro'), null, {timeout: 15000});
    assert.ok(await page.locator('.hero').evaluate(el => getComputedStyle(el).backgroundImage.includes('patriotic-shaman')));
    await page.goto(base + '#/tests'); await page.goto(base + '#/'); await page.waitForTimeout(400);
    assert.equal(await page.locator('.hero__patriotic-intro').count(), 0, 'plays once per visit');
    console.log('intro completes and plays once: OK'); await page.close();
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
