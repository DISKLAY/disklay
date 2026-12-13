/* Serve the repository and set PLAYWRIGHT_MODULE / CHROMIUM_PATH.
   Training strip («Базы · Тесты · Экзамен · Навыки · Билеты»): which
   tabs a base shows, that each tab opens its screen and is marked current,
   that theory pages are outside the strip, that old «Ошибки» links open the
   «Только ошибки» mode in «Тесты», and that sidebars have no duplicate icons. */
const {chromium}=require('./audit-browser.cjs');
const assert=require('node:assert/strict');
const base=process.env.AUDIT_BASE_URL||'http://127.0.0.1:8001/';
const NAV='Разделы тренировки по анатомии';
const SCREENS={'Базы':'.test-groups','Тесты':'[data-topic-picker]','Экзамен':'.exam-plan','Навыки':'.ps-builder','Билеты':'.oral-rating'};
// Materials per base (AT.baseMaterials): base 1 has skills 1 + tickets,
// base 2 has skills 2, no tickets and no exam.
const BASES={'1':['Базы','Тесты','Экзамен','Навыки','Билеты'],'2':['Базы','Тесты','Экзамен','Навыки']};
(async()=>{const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});try{
 for(const width of [195,390,768,1440])for(const theme of ['light','dark']){
  const p=await browser.newPage({viewport:{width,height:850}}),errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.addInitScript(theme=>{localStorage.setItem('anatomy-colloquium-theme',theme);if(!localStorage.getItem('anatomy-oral-1-v1'))localStorage.setItem('anatomy-oral-1-v1',JSON.stringify({tickets:{1:{practical:{1:'known'}}},cards:{1:'again'}}));},theme);
  await p.emulateMedia({reducedMotion:'reduce'});
  // includeHidden: in focus mode (phones) the strip stays in the DOM but is hidden.
  const strip=()=>p.getByRole('navigation',{name:NAV,includeHidden:true});
  const tab=label=>strip().getByRole('link',{name:label,exact:true,includeHidden:true});
  const overflow=async()=>assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1),`${width} ${theme}: overflow at ${p.url()}`);
  for(const [id,labels] of Object.entries(BASES)){
   await p.goto(base+'#/tests');await p.waitForSelector('.test-groups');
   assert.equal(await p.locator('#anatomySidebar [data-sidebar-route]').count(),7,'anatomy sidebar pages');
   await p.locator('[data-test-base="'+id+'"]').click();await p.waitForFunction(id=>localStorage.getItem('anatomy-colloquium-selected')===id,id);await p.waitForSelector('[data-topic-picker]');
   assert.deepEqual(await strip().locator('a').allInnerTexts(),labels,`base ${id} tabs`);
   for(const label of labels.slice(1).concat('Базы')){
    // A focus screen (tickets on phones) hides the strip; leave it via the exit bar.
    if(await p.locator('#focusExit').isVisible()){await p.locator('#focusExit').click();await p.waitForSelector('.anatomy-training-nav:visible');}
    await tab(label).click();await p.waitForSelector(SCREENS[label]);await overflow();
    assert.equal(await tab(label).getAttribute('aria-current'),'page',`${label} current`);
    assert.equal(await p.locator('#anatomySidebar [data-sidebar-route="tests"]').getAttribute('aria-current'),'page');
    if(label==='Билеты')assert.equal(await p.locator('[data-ticket-rate="practical"][data-index="1"][data-value="known"]').getAttribute('aria-pressed'),'true');
   }
  }
  // The separate «Ошибки» page is gone: old links open «Только ошибки» in «Тесты».
  await p.goto(base+'#/mistakes');await p.waitForFunction(()=>location.hash==='#/train?scope=wrong');await p.waitForSelector('[data-scope="wrong"].is-active');
  assert.equal(await tab('Тесты').getAttribute('aria-current'),'page');
  // Theory pages are reference material: no training strip, «Теория» is current.
  for(const hash of ['#/anatomy-oral?section=notes','#/anatomy-oral?section=cards','#/anatomy-oral?section=tickets&from=theory','#/anatomy-skills?colloquium=2&from=theory','#/myology']){
   await p.goto(base+hash);await p.waitForSelector('.view');await overflow();
   assert.equal(await p.locator('.anatomy-training-nav').count(),0,hash+' has no training strip');
   assert.equal(await p.locator('#anatomySidebar [data-sidebar-route="theory"]').getAttribute('aria-current'),'page',hash+' marks theory');
  }
  // Phones read theory in focus mode: the bottom bar is hidden, the exit is shown.
  if(width<=700){await p.goto(base+'#/anatomy-oral?section=notes');await p.waitForSelector('.oral-list');assert.equal(await p.locator('.mobile-nav').isVisible(),false);assert.equal(await p.locator('#focusExit').isVisible(),true);}
  // No duplicate icons in either visible subject-specific sidebar.
  await p.goto(base+'#/tests');await p.waitForSelector('.test-groups');
  const sidebarIcons=async()=>p.evaluate(()=>Array.from(document.querySelectorAll('#courseSidebar [data-nav-icon]')).filter(el=>el.getClientRects().length).map(el=>el.dataset.navIcon));
  if(width<=700)await p.locator('#courseToggle').click();
  let icons=await sidebarIcons();assert.equal(new Set(icons).size,icons.length,icons.join(','));
  await p.locator('[data-subject-link="histology"]').click();await p.waitForSelector('.histo-setup');if(width<=1100)await p.locator('#courseToggle').click();
  icons=await sidebarIcons();assert.equal(new Set(icons).size,icons.length,icons.join(','));assert.equal(await p.locator('[data-histo-sidebar="setup"]').getAttribute('data-nav-icon'),'slide');
  await overflow();assert.deepEqual(errors,[]);await p.close();console.log(width,theme,'OK');
 }
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
