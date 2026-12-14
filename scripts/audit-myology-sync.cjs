const {chromium}=require('./audit-browser.cjs'),assert=require('node:assert/strict');
const base=process.env.AUDIT_BASE_URL||'http://127.0.0.1:8001/',key='medzo-myology-practice-v1',uid='p_12345678-1234-4234-8234-123456789abc';
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn,msg){for(let i=0;i<250;i++){if(await fn())return;await delay(80);}throw Error('Timeout: '+msg);}
// Оценка навыка так, как её записывает тренировка: в снимок синхронизации + сигнал клиенту.
const mark=(page,id,value)=>page.evaluate(({key,id,value})=>{const x=JSON.parse(localStorage.getItem(key)||'{}');x.skills=x.skills||{};if(value)x.skills[id]=value;else delete x.skills[id];localStorage.setItem(key,JSON.stringify(x));window.MedzoStudySync.myologyChanged();},{key,id,value});
const local=(page)=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)||'{}'),key);
(async()=>{const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});let cloud={revision:0,snapshot:{schema:1,skills:{},questions:{}}},offline=false,errors=[];
 async function device(name,seed,owner){const ctx=await browser.newContext({viewport:{width:390,height:850}});
 await ctx.addInitScript(({seed,owner,key,uid})=>{if(!localStorage.getItem('__myo_seeded')){localStorage.setItem('__myo_seeded','1');if(owner)localStorage.setItem('medzo-myology-sync-owner-v1',owner);localStorage.setItem('medzo-study-sync-session-v1',JSON.stringify({session:'test',userId:uid,expiresAt:Math.floor(Date.now()/1000)+86400}));if(seed)localStorage.setItem(key,JSON.stringify(seed));}}, {seed,owner,key,uid});
 await ctx.route('**/functions/v1/medzo-credentials',r=>{const b=r.request().postDataJSON();let out={};if(b.action==='get')out={revision:1,snapshot:{schema:2,records:{}}};else if(b.action==='photo-get')out={photo:null};else if(b.action==='leaderboard-get')out={leaders:[],member:null};else if(b.action==='account-get')out={displayName:'Тест'};return r.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json:out});});
 let oral={revision:0,snapshot:{schema:1,tickets:{},cards:{}}};await ctx.route('**/functions/v1/medzo-oral-sync',r=>{const b=r.request().postDataJSON();if(b.action==='put')oral={revision:b.revision+1,snapshot:b.snapshot};return r.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json:b.action==='put'?{revision:oral.revision}:oral});});
 await ctx.route('**/functions/v1/medzo-myology-sync',r=>{if(name==='B'&&offline)return r.abort();const b=r.request().postDataJSON();let out,status=200;if(b.action==='get')out=cloud;else if(b.revision!==cloud.revision){status=409;out={error:'changed'};}else{cloud={revision:cloud.revision+1,snapshot:structuredClone(b.snapshot)};out={revision:cloud.revision};}return r.fulfill({status,headers:{'Access-Control-Allow-Origin':'*'},json:out});});
 const page=await ctx.newPage();page.on('pageerror',e=>errors.push(name+': '+e.message));await page.goto(base+'#/myology?section=questions');await page.waitForSelector('.myo-question');return {ctx,page};}
 try{
 const a=await device('A',{skills:{1:'known'},questions:{1:'known'}});await until(()=>cloud.snapshot.skills[1]==='known','first upload');
 const b=await device('B');await until(async()=>(await local(b.page)).skills?.[1]==='known','second device pull');
 assert.equal((await local(b.page)).questions[1],'known','старые оценки вопросов сохраняются');
 await mark(a.page,1,'again');await until(()=>cloud.snapshot.skills[1]==='again','mark upload');
 await b.page.reload();await until(async()=>(await local(b.page)).skills?.[1]==='again','remote update');
 offline=true;await mark(b.page,1,'known');await mark(a.page,1,'');await until(()=>!cloud.snapshot.skills[1],'removal upload');offline=false;
 await b.page.evaluate(()=>window.dispatchEvent(new Event('online')));await b.page.goto(base+'#/profile');await b.page.waitForSelector('[data-sync="myo-push"]');assert.equal(cloud.snapshot.skills[1],undefined);assert.equal((await local(b.page)).skills[1],'known');
 await b.page.evaluate(()=>{window.AT.ui.confirmDialog=async()=>true;});await b.page.locator('[data-sync="myo-push"]').click();await until(()=>cloud.snapshot.skills[1]==='known','explicit conflict choice');
 cloud={revision:0,snapshot:{schema:1,skills:{},questions:{}}};const d=await device('D',{skills:{4:'known'},questions:{}},'987654321');await d.page.setViewportSize({width:195,height:850});await d.page.goto(base+'#/profile');await d.page.waitForSelector('[data-sync="myo-push"]');assert.equal(cloud.revision,0);assert.ok(await d.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 assert.deepEqual(errors,[]);await Promise.all([a.ctx.close(),b.ctx.close(),d.ctx.close()]);console.log('Myology sync browser audit passed: two devices, conflicts, preservation and explicit choice.');
 }finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1});
