/* Optional browser audit: menu, base choice, mobile bar, and the tickets PDF. */
const {chromium}=require('./audit-browser.cjs');
const assert=require('node:assert/strict');
const base=process.env.AUDIT_BASE_URL||'http://127.0.0.1:8001/';
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});
 try{for(const width of [195,320,390,700,768,1440])for(const theme of ['light','dark']){
  const p=await browser.newPage({viewport:{width,height:850}}),errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.addInitScript(theme=>localStorage.setItem('anatomy-colloquium-theme',theme),theme);
  await p.goto(base);await p.waitForSelector('.hero');
  assert.equal(await p.locator('.mobile-nav').isVisible(),width<=700);
  if(width<=700){
   assert.equal(await p.locator('#courseSidebarContents').isVisible(),false);
   assert.equal(await p.locator('#courseToggle').isVisible(),true);
   assert.equal(await p.locator('.mobile-nav a').count(),4);
   await p.locator('#courseToggle').click();assert.equal(await p.locator('#courseSidebarContents').isVisible(),true);
   await p.keyboard.press('Escape');assert.equal(await p.locator('#courseSidebarContents').isVisible(),false);
   await p.locator('[data-mobile-nav="study"]').click();await p.waitForSelector('.test-groups');
  }else{await p.goto(base+'#/tests');await p.waitForSelector('.test-groups');}
  // The only PDF left in the app: the original tickets, opened at the ticket's page.
  await p.goto(base+'#/anatomy-tickets?n=3');await p.waitForSelector('.mt-ticket');
  const pdf=p.locator('a.mt-source[href*="colloquium-1-tickets.pdf"]');assert.equal(await pdf.count(),1);assert.match(await pdf.getAttribute('href'),/#page=3$/);
  const response=await p.request.get(new URL((await pdf.getAttribute('href')).split('#')[0],base).href);assert.equal(response.status(),200);assert.match(response.headers()['content-type'],/pdf/);
  await p.goto(base+'#/tests');await p.waitForSelector('.test-groups');await p.locator('[data-test-base="2"]').click();await p.waitForFunction(()=>localStorage.getItem('anatomy-colloquium-selected')==='2');await p.waitForSelector('[data-topic-picker]');assert.equal(await p.evaluate(()=>AT.colloquium.id),'2');
  if(width<=700){await p.locator('#courseToggle').click();await p.locator('[data-subject-link="histology"]').click();await p.waitForSelector('.histo-setup');assert.deepEqual(await p.locator('[data-mobile-nav]:visible span').allInnerTexts(),['Главная','Учёба','Прогресс','Профиль']);assert.equal(await p.locator('[data-mobile-nav="study"]').getAttribute('href'),'#/histology?section=setup');await p.locator('#courseToggle').click();await p.locator('[data-histo-sidebar="atlas"]').click();await p.waitForSelector('#atlasSearch');await p.locator('#courseToggle').click();await p.locator('[data-histo-sidebar="structures"]').click();await p.waitForSelector('[data-histo="structure-start"]');await p.locator('#courseToggle').click();await p.locator('[data-histo-sidebar="theory"]').click();await p.waitForSelector('[data-histo="theory-start"]');assert.equal(await p.locator('#app nav[aria-label="Разделы гистологии"]').count(),0);}
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1),`${width}/${theme} overflow`);
  assert.deepEqual(errors,[]);await p.close();console.log(`${width}/${theme}: OK`);
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
