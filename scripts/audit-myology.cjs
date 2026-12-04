/* No real account calls. Browser audit for the myology notes (#/myology):
   question list, search, self-assessment persistence and isolation from the
   anatomy rating/base. Skills training lives in the shared hub and is covered
   by audit-anatomy-skills.cjs. */
const {chromium}=require('./audit-browser.cjs'),assert=require('node:assert/strict');
const base=process.env.AUDIT_BASE_URL||'http://127.0.0.1:8001/';
(async()=>{const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});
try {for(const width of [195,390,1440])for(const theme of ['light','dark']){
 const ctx=await browser.newContext({viewport:{width,height:900},reducedMotion:'reduce'}),errors=[];
 await ctx.addInitScript(theme=>{localStorage.setItem('anatomy-colloquium-theme',theme);localStorage.setItem('anatomy-oral-1-v1',JSON.stringify({tickets:{},cards:{1:'known'}}));},theme);
 const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));
 await page.goto(base+'#/myology');await page.locator('.myo-view [data-question="1"]').waitFor();
 const beforeRating=await page.evaluate(()=>AT.game.totalRating()),beforeBase=await page.evaluate(()=>AT.colloquium.id);
 assert.equal(await page.locator('[data-question]').count(),66);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1),`${width}/${theme} overflow`);
 // Reading the notes is a focus screen with a way back to «Теория».
 if(await page.locator('#focusExit').isVisible())assert.match(await page.locator('#focusExit').innerText(),/К теории/);
 await page.locator('[data-myo-question-search]').fill('фасции шеи');
 assert.ok(await page.locator('[data-question="14"]').isVisible());assert.ok(await page.locator('[data-question="1"]').isHidden());
 await page.locator('[data-myo-question-search]').fill('несуществующий запрос xyz');assert.ok(await page.locator('[data-myo-question-empty]').isVisible());
 await page.locator('[data-myo-question-search]').fill('');assert.ok(await page.locator('[data-question="1"]').isVisible());
 const q=page.locator('[data-question="14"]');await q.locator(':scope > summary').click();
 assert.ok((await q.locator('.myo-question-source').innerText()).trim().length>20,'question body should show the source text');
 await q.locator('[data-myo-rate="14"][data-value="again"]').click();assert.equal(await q.locator('[data-value="again"]').getAttribute('aria-pressed'),'true');
 await page.reload();await page.locator('[data-question="14"] > summary').click();
 assert.equal(await page.locator('[data-question="14"] [data-value="again"]').getAttribute('aria-pressed'),'true');
 // Toggle off again: a second press clears the mark.
 await page.locator('[data-question="14"] [data-value="again"]').click();assert.equal(await page.locator('[data-question="14"] [data-value="again"]').getAttribute('aria-pressed'),'false');
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('anatomy-oral-1-v1')).cards['1']),'known');
 assert.equal(await page.evaluate(()=>AT.game.totalRating()),beforeRating);assert.equal(await page.evaluate(()=>AT.colloquium.id),beforeBase);
 assert.deepEqual(errors,[]);await ctx.close();console.log(`${width}/${theme}: myology notes OK`);
}}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
