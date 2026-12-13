/* Кнопки «Назад» / «Далее» / «К итогам» в навыках (остеология и миология):
   высота от 52px и цель от 48×48px; на телефоне (до 700px) — две кнопки
   в один ряд на всю ширину, на ПК — крупные, но не растянутые; без
   горизонтальной прокрутки от 320px. Состояния — общие для .btn. */
const {chromium}=require('./audit-browser.cjs');
const assert=require('node:assert/strict');
const base=process.env.AUDIT_BASE_URL||'http://127.0.0.1:8001/';

const measure=page=>page.evaluate(()=>{
  const box=document.querySelector('.ps-pagination').getBoundingClientRect(),gap=parseFloat(getComputedStyle(document.querySelector('.ps-pagination')).columnGap)||0;
  return {box:box.width,gap,overflow:document.documentElement.scrollWidth-innerWidth,buttons:[...document.querySelectorAll('.ps-pagination .btn')].map(b=>{const r=b.getBoundingClientRect(),text=b.querySelector('.btn-text');return {ps:b.dataset.ps,width:r.width,height:r.height,top:r.top,label:b.getAttribute('aria-label'),textVisible:!!text&&text.getClientRects().length>0};})};
});

(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});
 try {
  for(const colloquium of ['1','2']) for(const width of [320,390,700,701,1024,1400]) {
   const where=`навыки ${colloquium}, ${width}px`;
   const page=await browser.newPage({viewport:{width,height:820}}),errors=[];
   page.on('pageerror',error=>errors.push(error.message));
   await page.emulateMedia({reducedMotion:'reduce'});
   await page.goto(base+'#/anatomy-skills?colloquium='+colloquium+'&from=theory');
   await page.locator('[data-ps="start"]').click();await page.waitForSelector('.ps-pagination');
   // Второй навык: обе кнопки активны.
   await page.locator('[data-ps="next"]').click();await page.waitForFunction(()=>!document.querySelector('[data-ps="prev"]').disabled);
   // После «Далее» вид в requestAnimationFrame переводит фокус на термин (jumpTop):
   // ждём его, иначе на медленной машине он перехватит фокус посреди проверки ниже.
   await page.waitForFunction(()=>document.activeElement&&document.activeElement.classList.contains('ps-term'));
   const m=await measure(page),phone=width<=700;
   assert.ok(m.overflow<=0,`${where}: горизонтальная прокрутка ${m.overflow}px`);
   assert.deepEqual(m.buttons.map(b=>b.ps),['prev','next'],where);
   assert.deepEqual(m.buttons.map(b=>b.label),['Назад','Далее'],`${where}: у кнопок-стрелок есть подписи для скринридера`);
   for(const b of m.buttons){
    assert.ok(b.height>=52,`${where}: ${b.ps} высотой ${b.height}px`);
    assert.ok(b.width>=48,`${where}: ${b.ps} шириной ${b.width}px`);
    assert.equal(b.textVisible,!phone,`${where}: подпись «${b.ps}» ${phone?'скрыта, остаётся стрелка':'видна'}`);
   }
   assert.ok(Math.abs(m.buttons[0].top-m.buttons[1].top)<=2,`${where}: кнопки в одном ряду`);
   if(phone) for(const b of m.buttons) assert.ok(Math.abs(b.width-(m.box-m.gap)/2)<=1,`${where}: ${b.ps} делит ряд пополам (${b.width} из ${m.box})`);
   else for(const b of m.buttons) assert.ok(b.width<m.box/3,`${where}: ${b.ps} не растянута (${b.width} из ${m.box})`);

   // Состояния — те же, что у остальных кнопок: кольцо фокуса с клавиатуры,
   // выключенная «Назад» на первом навыке полупрозрачна и не нажимается.
   // До «Назад» — обычными Tab от термина, как человек с клавиатуры.
   for(let i=0;i<40&&!(await page.evaluate(()=>document.activeElement&&document.activeElement.dataset.ps==='prev'));i++)await page.keyboard.press('Tab');
   const ring=await page.evaluate(()=>{const el=document.activeElement,s=getComputedStyle(el);return {ps:el.dataset.ps,visible:el.matches(':focus-visible'),style:s.outlineStyle,width:s.outlineWidth};});
   assert.deepEqual(ring,{ps:'prev',visible:true,style:'solid',width:'2px'},`${where}: видимый фокус (${JSON.stringify(ring)})`);
   await page.locator('[data-ps="prev"]').click();await page.waitForFunction(()=>document.querySelector('[data-ps="prev"]').disabled);
   const disabled=await page.evaluate(()=>{const s=getComputedStyle(document.querySelector('[data-ps="prev"]'));return {opacity:s.opacity,events:s.pointerEvents};});
   assert.deepEqual(disabled,{opacity:'0.45',events:'none'},`${where}: выключенная «Назад»`);

   // Последний навык: «К итогам» такого же размера.
   const total=await page.evaluate(()=>document.querySelector('.ps-progress').getAttribute('aria-valuemax'));
   await page.evaluate(n=>{for(let i=1;i<n;i++)document.querySelector('[data-ps="next"]').click();},Number(total));
   await page.waitForSelector('[data-ps="finish"]');
   const last=await measure(page),finish=last.buttons[1];
   assert.equal(finish.ps,'finish',where);
   assert.ok(finish.height>=52&&finish.width>=48,`${where}: «К итогам» ${finish.width}×${finish.height}`);
   assert.ok(last.overflow<=0,`${where}: горизонтальная прокрутка на последнем навыке`);
   assert.deepEqual(errors,[],where);
   await page.close();
  }
  console.log('Кнопки листания навыков: размеры, ряд, состояния — OK');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1});
