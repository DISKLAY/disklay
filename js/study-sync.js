/* Automatic account sync with conflict detection and local recovery backups. */
(function () {
  'use strict';
  const endpoint='https://pgkimwwxoxizlmncdevq.supabase.co/functions/v1/medzo-study-sync';
  const passwordEndpoint='https://pgkimwwxoxizlmncdevq.supabase.co/functions/v1/medzo-credentials';
  const oralEndpoint='https://pgkimwwxoxizlmncdevq.supabase.co/functions/v1/medzo-oral-sync';
  const myoEndpoint='https://pgkimwwxoxizlmncdevq.supabase.co/functions/v1/medzo-myology-sync';
  // Частая синхронизация (get/put учёбы, устных билетов, миологии) идёт напрямую
  // в базу — функции medzo_sync_get/put через REST API с публичным ключом, без
  // вызова Edge Function. Остальные действия — по-прежнему через функции.
  const restEndpoint='https://pgkimwwxoxizlmncdevq.supabase.co/rest/v1/rpc/';
  const PUBLIC_KEY='sb_publishable_tcu08GCVD_Qbm82aOSa53Q_JmPLiqFH';
  const SESSION='medzo-study-sync-session-v1';
  const S=window.MedzoStudySnapshot, E=window.MedzoSyncEngine, J=window.MedzoStudyMerge;
  // Слияние по вопросам: сводка переживает перезагрузку, хранится одна резервная копия слияния.
  const MERGE_NOTE='medzo-study-sync-merged-v1', MERGE_BACKUP='medzo-study-sync-merge-backup-v1';
  const combine=(local,remote)=>J.merge(local,remote);
  function mergeText(summary){
    const n=summary&&summary.fromCloud||0;
    const words=n%10===1&&n%100!==11?'вопросу':'вопросам';
    return 'Прогресс устройства и облака объединён'+(n?': из облака добавлены ответы по '+n+' '+words:'')+'. Ничего не потеряно.';
  }
  function afterMerge(result,willReload){
    try{
      const previous=localStorage.getItem(MERGE_BACKUP);
      if(result.backup&&result.backup.backupKey){
        if(previous&&previous!==result.backup.backupKey)localStorage.removeItem(previous);
        localStorage.setItem(MERGE_BACKUP,result.backup.backupKey);
      }
    }catch(_){/* копии останутся — это безопасно */}
    if(willReload){try{sessionStorage.setItem(MERGE_NOTE,JSON.stringify(result.summary||{}));}catch(_){/* без уведомления */}}
  }
  // Прогресс пришёл извне (облако, объединение, копия): после перезагрузки
  // новая установка предложит вернуть прежнюю навигацию (js/navigation-rollout.js).
  function cloudData(){try{if(window.MedzoNav&&window.MedzoNav.markCloudData)window.MedzoNav.markCloudData();}catch(_){/* без плашки */}}
  // Уведомление после перезагрузки, которой закончилось слияние.
  (function(){
    let note=null;try{note=JSON.parse(sessionStorage.getItem(MERGE_NOTE)||'null');sessionStorage.removeItem(MERGE_NOTE);}catch(_){note=null;}
    if(!note)return;
    const show=()=>{if(window.AT&&window.AT.ui&&typeof window.AT.ui.toast==='function')window.AT.ui.toast(mergeText(note));};
    if(document.readyState==='complete')setTimeout(show,600);else window.addEventListener('load',()=>setTimeout(show,600));
  })();
  // Several widgets (profile, leaderboard, dev panel, visibility) can be mounted
  // on one page; each registers its own listener so none overwrites another.
  const listeners=new Set();
  function listen(fn){listeners.add(fn);window.AT.onCleanup(()=>{listeners.delete(fn);});return fn;}
  let auth=null, engine=null, plan=null, busy=false, message='', challenge=null, config=null;
  let miniLoaded=false, miniFailed=false, loginLoaded=false, remember=true, authStorage=null;
  let photo=null, photoStatus='', photoVersion=0, accountName='',lastPhotoCheck=0;
  let bootstrap=false, bootstrapHash=Promise.resolve(null), syncAlert='', autoTimer=null, retryDelay=5000;
  const O=window.MedzoOralSnapshot, ORAL_META='medzo-oral-sync-meta-v1', ORAL_OWNER='medzo-oral-sync-owner-v1';
  let oralEngine=null,oralPlan=null,oralBusy=false,oralAlert='',oralTimer=null,oralRetry=5000,oralPreviousOwner=null;
  const M=window.MedzoMyologySnapshot, MYO_META='medzo-myology-sync-meta-v1', MYO_OWNER='medzo-myology-sync-owner-v1';
  let myoEngine=null,myoPlan=null,myoBusy=false,myoAlert='',myoTimer=null,myoRetry=5000,myoPreviousOwner=null;
  const MEMBER_KEY='medzo-leaderboard-member';
  let memberKnownFor=null, memberCheckedFor=null;
  let leaders=[], member=null, leaderStatus='', leaderVersion=0, leaderNeedsForm=true, leaderDirty=false, leaderMutating=false;
  // Режим разработчика: виден только указанным Telegram ID
  let devOverview=null, devLeaders=[], devAllRatings=[], devActivity=null, devActivityUsers=null, devStatus='', devVersion=0, devLoading=false;
  // Права разработчика сообщает сервер при входе (флаг dev); список ID хранится
  // только в секрете MEDZO_DEV_IDS. Сервер всё равно проверяет каждое действие.
  function isDev(){ return !!auth && auth.dev===true; }
  // Офлайн-режим: синхронизируемый прогресс не читается и не пишется (см. js/offline-mode.js),
  // автоматические и ручные операции с облаком блокируем целиком.
  // pendingReload: офлайн-старт, сеть вернулась, но страница ещё не перезагружена — синхронизируемые
  // ключи по-прежнему читаются пустыми, и синхронизация отправила бы в облако пустое состояние.
  const offlineScratch=()=>!!(window.MedzoOffline&&(window.MedzoOffline.active||window.MedzoOffline.pendingReload));
  const offlineScratchAlert='Нет подключения: офлайн-режим, прогресс не сохраняется. Когда появится сеть, обновите страницу — данные загрузятся из облака.';
  const offlineLocalAlert='Нет подключения. Прогресс сохраняется на устройстве и отправится в облако, когда появится сеть.';
  const offlinePendingAlert='Сеть появилась. Обновите страницу, чтобы загрузить прогресс из облака; до этого синхронизация приостановлена.';
  const offlineText=()=>{const M=window.MedzoOffline;if(M&&M.pendingReload&&!M.active)return offlinePendingAlert;return M&&M.scratch===false?offlineLocalAlert:offlineScratchAlert;};
  function updateHeader(){
    if(typeof document.getElementById!=='function')return;
    const image=document.getElementById('topbarProfilePhoto'),fallback=document.getElementById('topbarProfilePlaceholder');
    if(!image||!fallback)return;
    const show=!!auth&&auth.expiresAt>Date.now()/1000&&typeof photo==='string'&&photo.length<=90000&&/^[A-Za-z0-9+/]*={0,2}$/.test(photo);
    image.hidden=!show;fallback.toggleAttribute('hidden',show);
    if(show){const src='data:image/jpeg;base64,'+photo;if(image.getAttribute('src')!==src)image.src=src;}else image.removeAttribute('src');
  }
  let adminAccess=false;
  function notify() {
    updateHeader();
    // Пункт «Админ-панель» в меню живёт вне страниц: сообщаем о смене прав событием.
    if(isDev()!==adminAccess){adminAccess=isDev();try{window.dispatchEvent(new Event('medzo-admin-access'));}catch(_){/* старые браузеры */}}
    const alert=typeof document.getElementById==='function'?document.getElementById('syncAlert'):null;
    if(alert){alert.hidden=!auth||!(syncAlert||oralAlert||myoAlert);alert.textContent=syncAlert||oralAlert||myoAlert;}
    listeners.forEach(fn=>{try{fn();}catch(e){console.error(e);}});
  }
  // A shared Web Lock represents each open Medzo tab. Avoid automatic cloud
  // restores while another tab may still hold older, unsaved in-memory state.
  const locks=window.navigator?.locks;
  let tabReady=Promise.resolve(false);
  if(locks&&typeof locks.request==='function'&&typeof locks.query==='function'){
    tabReady=new Promise(resolve=>{
      try{locks.request('medzo-open-tab',{mode:'shared'},()=>{resolve(true);return new Promise(()=>{});}).catch(()=>resolve(false));}catch(_){resolve(false);}
    });
  }
  async function otherTabsOpen(){
    if(!await tabReady)return false;
    try{const state=await locks.query();return state.held.filter(x=>x.name==='medzo-open-tab').length>1;}catch(_){return false;}
  }
  function flushPending(){return !window.AT || typeof window.AT.flushPending!=='function' || window.AT.flushPending();}
  /* Частота обращений к облаку. Каждый вызов функции Supabase тратит лимиты
     бесплатного плана (вызовы, трафик, логи), поэтому:
     — свои изменения отправляются сразу после паузы, но не чаще раза в UPLOAD_GAP;
       при уходе со вкладки несохранённое отправляется немедленно;
     — изменения с других устройств проверяются при возвращении на вкладку
       (если с прошлой проверки прошло FOCUS_GAP) и раз в POLL_GAP, пока вкладку видно;
     — оценки устных билетов и миологии — так же, но только когда открыт их раздел;
     — фото профиля — при входе и при возвращении на вкладку раз в PHOTO_GAP. */
  const UPLOAD_DELAY=3000, UPLOAD_GAP=20000, FOCUS_GAP=60000, POLL_GAP=300000, PHOTO_GAP=1800000;
  /* Ответ 402 — Supabase ограничил проект из-за превышения квот (наши функции 402
     не возвращают). Повторять раз в минуту бессмысленно: автоматические проверки
     ждут RESTRICTED_GAP; возвращение на вкладку — повтор, если с 402 прошла минута. */
  const RESTRICTED_GAP=900000;
  let restrictedAt=0;
  const restrictedWait=()=>restrictedAt?Math.max(0,restrictedAt+RESTRICTED_GAP-Date.now()):0;
  let autoDue=0, lastUpload=0, lastCheck=0, lastOralCheck=0, lastMyoCheck=0, dirty=false;
  function schedule(delay=1500){
    if(!auth)return;
    delay=Math.max(delay,restrictedWait());
    if(autoTimer!==null)clearTimeout(autoTimer);
    autoDue=Date.now()+delay;
    autoTimer=setTimeout(()=>{autoTimer=null;if(!auth)return;if(busy){schedule(1500);return;}inspect(true);},delay);
  }
  // Локальное изменение: отправка через UPLOAD_DELAY, но не раньше UPLOAD_GAP после
  // прошлой отправки. Уже назначенную более раннюю проверку не откладываем —
  // иначе при непрерывных ответах отправка не наступила бы никогда.
  function changed(){
    if(!auth)return;
    dirty=true;
    const delay=Math.max(UPLOAD_DELAY,lastUpload+UPLOAD_GAP-Date.now());
    if(autoTimer!==null&&autoDue<=Date.now()+delay)return;
    schedule(delay);
  }
  const inSection=prefix=>typeof location!=='undefined'&&String(location.hash||'').startsWith(prefix);
  // Миология открывается и сама, и внутри хаба «Практические навыки» (#/anatomy-skills).
  const oralOpen=()=>inSection('#/anatomy-oral')||inSection('#/anatomy-tickets'), myoOpen=()=>inSection('#/myology')||inSection('#/anatomy-skills');
  // Проверка облака, если с прошлой прошло не меньше gap; оценки — только в своём разделе.
  function refresh(gap){
    if(!auth)return;
    const now=Date.now();
    if(now-lastCheck>=gap)schedule(0);
    if(oralOpen()&&now-lastOralCheck>=gap)scheduleOral(0);
    if(myoOpen()&&now-lastMyoCheck>=gap)scheduleMyo(0);
  }

  function scheduleOral(delay=UPLOAD_DELAY){
    if(!auth||!oralEngine)return;
    delay=Math.max(delay,restrictedWait());
    if(oralTimer!==null)clearTimeout(oralTimer);
    oralTimer=setTimeout(()=>{oralTimer=null;inspectOral();},delay);
  }
  function scheduleMyo(delay=UPLOAD_DELAY){
    if(!auth||!myoEngine)return;
    delay=Math.max(delay,restrictedWait());
    if(myoTimer!==null)clearTimeout(myoTimer);
    myoTimer=setTimeout(()=>{myoTimer=null;inspectMyo();},delay);
  }
  // Коды ответа Edge Functions: 400 — запрос отклонён (ошибка клиента/данных),
  // 401 — сессия недействительна (для входа — подпись не принята), 403 — нет прав,
  // 409 — данные изменились, 413 — слишком большой запрос, 429 — лимит,
  // 502/503 — сервис или Telegram временно недоступны. Без ответа — 'network'.
  function failure(response,authenticated){
    const status=response.status;
    if(status===402){restrictedAt=Date.now();return Error('restricted');}
    if(status===409)return Error('changed');
    if(status===401)return Error(authenticated?'auth':'rejected');
    if(status===400)return Error('invalid');
    if(status===403)return Error('forbidden');
    if(status===413)return Error('too_large');
    if(status===429)return Error('rate_limited');
    if(status===502||status===503||status===504)return Error('unavailable');
    if(status>=500)return Error('server');
    return Error('network');
  }
  const retryable=(e)=>['network','unavailable','server'].includes(String(e&&e.message));
  async function functionCall(url,body,expected){
    if(!expected||expected!==auth)throw Error('changed');
    const response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+expected.session},body:JSON.stringify(body),cache:'no-store'});
    // Статус важнее тела: ответ платформы (например, 402) может прийти не в JSON.
    let result;try{result=await response.json();}catch(_){throw response.ok?Error('network'):failure(response,true);}
    if(!response.ok)throw failure(response,true);
    restrictedAt=0;return result;
  }
  // Прямой путь закрыт до перезагрузки, если база его не принимает (миграция не
  // применена, ключ не подходит); для одной сессии — если база её не узнала.
  let directBroken=false,directRejected=null;
  // В базе проверяется только сессия с sid; старые токены без sid — через функции.
  function hasSid(session){
    try{const data=JSON.parse(atob(String(session).split('.')[0].replace(/-/g,'+').replace(/_/g,'/')));return !!data&&typeof data.sid==='string';}
    catch(_){return false;}
  }
  async function syncCall(kind,body,expected){
    if(!expected||expected!==auth)throw Error('changed');
    // Старые функции не знают ревизию клиента в get — отправляем им прежний запрос.
    const plain=body.action==='get'?{action:'get'}:body;
    const viaFunction=()=>kind==='study'?call(plain,true,expected):functionCall(kind==='oral'?oralEndpoint:myoEndpoint,plain,expected);
    if(directBroken||directRejected===expected.session||!hasSid(expected.session))return viaFunction();
    const get=body.action==='get';
    const args=get?{p_token:expected.session,p_kind:kind,p_known:Number.isSafeInteger(body.revision)?body.revision:null}
      :{p_token:expected.session,p_kind:kind,p_expected:body.revision,p_snapshot:body.snapshot};
    const response=await fetch(restEndpoint+(get?'medzo_sync_get':'medzo_sync_put'),{method:'POST',headers:{'Content-Type':'application/json',apikey:PUBLIC_KEY},body:JSON.stringify(args),cache:'no-store'});
    // 4xx самого REST API (кроме лимитов и размера) — не повод выходить из
    // аккаунта: до перезагрузки работаем через функции, как раньше.
    if(response.status>=400&&response.status<500&&![402,413,429].includes(response.status)){directBroken=true;return viaFunction();}
    let result;try{result=await response.json();}catch(_){throw response.ok?Error('network'):failure(response,true);}
    if(!response.ok)throw failure(response,true);
    restrictedAt=0;
    // База не узнала сессию — перепроверяет функция: при отозванной сессии она
    // ответит 401, и клиент выйдет из аккаунта, как и раньше.
    if(result&&result.error==='auth'){directRejected=expected.session;return viaFunction();}
    if(!result||result.error)throw Error('invalid');
    if(result.conflict)throw Error('changed');
    return result;
  }
  function loadScript(src) {
    return new Promise((resolve,reject)=>{
      const el=document.createElement('script');el.src=src;el.async=true;
      el.onload=resolve;el.onerror=()=>reject(Error('script'));document.head.appendChild(el);
    });
  }
  // Mini App integration is optional: offline use does not wait for Telegram.
  if(window.MedzoTelegramLaunch) loadScript('https://telegram.org/js/telegram-web-app.js').then(()=>{
    miniLoaded=true;
    const app=window.Telegram && window.Telegram.WebApp;
    if(app && app.initData) { app.ready(); app.expand(); document.documentElement.classList.add('telegram-mini-app'); if(window.MedzoFullscreen)window.MedzoFullscreen.telegramReady(app); }
    notify();
  }).catch(()=>{miniFailed=true;notify();});
  async function call(body, authenticated=true, expected=auth) {
    const headers={'Content-Type':'application/json'};
    if(authenticated && (!expected || expected!==auth))throw Error('changed');
    if(authenticated) headers.Authorization='Bearer '+expected.session;
    const response=await fetch(authenticated && expected && String(expected.userId).startsWith('p_')?passwordEndpoint:endpoint,{method:'POST',headers,body:JSON.stringify(body),cache:'no-store'});
    let result;try { result=await response.json(); } catch (_) { throw response.ok?Error('network'):failure(response,authenticated); }
    if(!response.ok) throw failure(response,authenticated);
    restrictedAt=0;return result;
  }
  function validAuth(data) {
    return data && /^(?:[1-9][0-9]{0,19}|p_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/.test(String(data.userId)) && typeof data.session==='string' && Number.isSafeInteger(data.expiresAt) && data.expiresAt>Date.now()/1000+5;
  }
  function connect(data, storageName, persist=true) {
    if(!validAuth(data))throw Error('auth');
    if(persist) {
      const target=storageName==='local'?localStorage:sessionStorage;
      target.setItem(SESSION,JSON.stringify(data));
      // A tab-only login must not erase a remembered login belonging to another tab.
      if(storageName==='local')sessionStorage.removeItem(SESSION);
    }
    try{const saved=JSON.parse(localStorage.getItem(E.META||'medzo-study-sync-meta-v1')||'null');oralPreviousOwner=localStorage.getItem(ORAL_OWNER)||(saved&&saved.userId)||null;myoPreviousOwner=localStorage.getItem(MYO_OWNER)||(saved&&saved.userId)||null;}catch(_){oralPreviousOwner=null;myoPreviousOwner=null;}
    auth=data;authStorage=storageName;bootstrap=true;syncAlert='';retryDelay=5000;lastPhotoCheck=0;accountName='';
    // Persist the original first-contact fingerprint, even across reloads/offline
    // use. A missing or interrupted fingerprint fails safely to manual conflict.
    const marker='medzo-sync-bootstrap-v1-'+String(data.userId);
    bootstrapHash=Promise.resolve(null);
    try{
      const existing=localStorage.getItem(marker);
      if(existing!==null){const saved=JSON.parse(existing);bootstrapHash=Promise.resolve(typeof saved.hash==='string'?saved.hash:null);}
      else if(flushPending()){
        const initial=S.capture(localStorage),pending=JSON.stringify({pending:true});
        localStorage.setItem(marker,pending);
        bootstrapHash=E.digest(initial).then(hash=>{
          if(auth!==data||!bootstrap||localStorage.getItem(marker)!==pending)return null;
          localStorage.setItem(marker,JSON.stringify({hash}));return hash;
        }).catch(()=>null);
      }
    }catch(_){}photo=null;photoStatus='';photoVersion++;leaders=[];member=null;memberKnownFor=null;memberCheckedFor=null;leaderStatus='';leaderVersion++;leaderNeedsForm=true;leaderDirty=false;
    engine=E.makeEngine({store:localStorage,snapshot:S,request:body=>syncCall('study',body,data),userId:String(data.userId),isActive:()=>auth===data});
    oralPlan=null;oralAlert='';oralRetry=5000;
    oralEngine=O?E.makeEngine({store:localStorage,snapshot:O,request:body=>syncCall('oral',body,data),userId:String(data.userId),isActive:()=>auth===data,metaKey:ORAL_META}):null;
    wake(O,ORAL_META,oralEmpty,oralOpen,scheduleOral);
    myoPlan=null;myoAlert='';myoRetry=5000;
    myoEngine=M?E.makeEngine({store:localStorage,snapshot:M,request:body=>syncCall('myology',body,data),userId:String(data.userId),isActive:()=>auth===data,metaKey:MYO_META}):null;
    wake(M,MYO_META,myoEmpty,myoOpen,scheduleMyo);
  }
  // Оценки устных билетов и миологии при входе: сразу — если открыт их раздел или
  // на устройстве есть неотправленные изменения; иначе — когда раздел откроют.
  function wake(api,metaKey,empty,open,run){
    if(!api||!auth)return;
    if(open()){run(0);return;}
    const active=auth;
    (async()=>{
      const meta=JSON.parse(localStorage.getItem(metaKey)||'null'),local=api.capture(localStorage);
      if(!meta||meta.userId!==String(active.userId))return !empty(local);
      return meta.hash!==await E.digest(local);
    })().catch(()=>true).then(pending=>{if(pending&&auth===active)run(0);});
  }
  function clearAuth() {if(myoTimer!==null)clearTimeout(myoTimer);myoTimer=null;myoEngine=null;myoPlan=null;myoAlert='';if(oralTimer!==null)clearTimeout(oralTimer);oralTimer=null;oralEngine=null;oralPlan=null;oralAlert='';if(autoTimer!==null)clearTimeout(autoTimer);autoTimer=null;bootstrap=false;bootstrapHash=Promise.resolve(null);syncAlert='';accountName='';auth=null;engine=null;plan=null;authStorage=null;photo=null;photoStatus='';photoVersion++;leaders=[];member=null;memberKnownFor=null;memberCheckedFor=null;leaderStatus='';leaderVersion++;leaderNeedsForm=true;leaderDirty=false;}
  function clearCurrentSession() {
    const store=authStorage==='local'?localStorage:authStorage==='session'?sessionStorage:null;
    // Never erase a newer session written by another tab while logout was in flight.
    if(store) {try {const stored=JSON.parse(store.getItem(SESSION)||'null');if(stored && auth && stored.session===auth.session)store.removeItem(SESSION);} catch (_) { /* leave unknown storage untouched */ }}
    clearAuth();
  }
  async function logout() {
    if(!auth||busy)return;const active=auth;
    // Give recent writes a chance to reach the account before revoking the session.
    const outcome=await inspect(true);
    if(outcome==='reloading'||auth!==active||busy)return;
    if(oralBusy){oralAlert='Дождитесь завершения синхронизации оценок и повторите выход.';notify();return;}
    if(oralEngine)await inspectOral();
    if(auth!==active||busy||oralBusy)return;
    if(myoBusy){myoAlert='Дождитесь синхронизации оценок миологии и повторите выход.';notify();return;}
    if(myoEngine)await inspectMyo();
    if(auth!==active||busy||oralBusy||myoBusy)return;
    if(syncAlert || oralAlert || myoAlert || (plan && plan.state!=='equal') || (oralPlan && oralPlan.state!=='equal') || (myoPlan && myoPlan.state!=='equal')){
      if(!window.AT?.ui?.confirmDialog)return;
      const confirmed=await window.AT.ui.confirmDialog({title:'Выйти без синхронизации?',text:'Последние изменения могут остаться только на этом устройстве. Если они нужны на других устройствах, сначала завершите синхронизацию в профиле.',confirm:'Выйти',danger:true});
      if(!confirmed||auth!==active||busy)return;
    }
    busy=true;notify();
    try { await call({action:'logout'});if(auth===active){clearCurrentSession();message='Вы вышли. Локальные учебные данные не изменены.';} }
    catch (e) { if(e.message==='auth' && auth===active){clearCurrentSession();message='Сессия завершена. Учебные данные на устройстве не изменены.';}else if(auth===active)message='Не удалось выйти. Проверьте интернет и повторите.'; }
    finally { busy=false;notify(); }
  }
  // Do not silently turn a tab-only session into a persistent one.
  for(const [name,store] of [['session',sessionStorage],['local',localStorage]]) {
    try {const saved=JSON.parse(store.getItem(SESSION)||'null');if(validAuth(saved)){connect(saved,name,false);break;}if(saved)store.removeItem(SESSION);} catch (_) { /* ignore unavailable or malformed storage */ }
  }
  window.addEventListener('storage',e=>{
    if(auth && e.key && (Object.hasOwn(S.keys||{},e.key)||e.key==='anatomy-colloquium-rewards-shared-v1'))changed();
    if(auth && O && e.key===O.KEY)scheduleOral();
    if(e.key!==SESSION || e.storageArea!==localStorage || authStorage==='session')return;
    if(!e.newValue){if(authStorage==='local'){clearAuth();message='Вход завершён в другой вкладке.';notify();}return;}
    try{const next=JSON.parse(e.newValue);if(validAuth(next)&&(!auth||next.session!==auth.session)){connect(next,'local',false);plan=null;message='';notify();loadPhoto();loadLeaderboard();loadAccount();schedule(0);}}catch(_){}
  });
  let preparePromise=null;
  function decodeTgAuthResult(raw){
    if(typeof raw!=='string' || !raw) return null;
    try{
      // base64url -> base64
      let b64=raw.replace(/-/g,'+').replace(/_/g,'/');
      b64 += '='.repeat((4 - b64.length%4)%4);
      const bin=atob(b64);
      // bin is UTF-8 JSON, decode correctly
      try{
        const bytes=Uint8Array.from(bin, c=>c.charCodeAt(0));
        const text=new TextDecoder().decode(bytes);
        return JSON.parse(text);
      }catch{
        return JSON.parse(bin);
      }
    }catch{
      return null;
    }
  }
  async function consumeTelegramAuthResult(){
    const raw=window.MedzoTelegramAuthResult;
    if(!raw || auth) return false;
    const data=decodeTgAuthResult(raw);
    if(!data || typeof data!=='object' || !data.hash) return false;
    // prevent double-submit: clear early, but keep in sessionStorage until success to allow retry on network error
    busy=true; message='Завершаем вход через Telegram…'; notify();
    try{
      const res=await call({action:'login', widgetData:data}, false);
      connect(res, remember?'local':'session');
      try{ sessionStorage.removeItem('__telegram__authResult'); }catch(_){}
      window.MedzoTelegramAuthResult=null;
      window.MedzoTelegramAuthResultRaw=null;
      message='';
      busy=false; notify();
      if(engine) await Promise.all([inspect(true), loadPhoto(), loadLeaderboard(), loadAccount()]);
      return true;
    }catch(e){
      busy=false;
      message='Не удалось войти по данным Telegram. Попробуйте ещё раз.';
      notify();
      return false;
    }
  }
  async function prepareLogin() {
    if(auth || window.MedzoTelegramLaunch)return;
    if(preparePromise) return preparePromise;
    preparePromise=(async()=>{
      try {
        if(!loginLoaded) { await loadScript('https://telegram.org/js/telegram-login.js');loginLoaded=true; }
        const values=await Promise.all([call({action:'config'},false),call({action:'challenge'},false)]);
        if(!/^\d+$/.test(String(values[0].botId)) || typeof values[1].nonce!=='string')throw Error('config');
        config=values[0];challenge={nonce:values[1].nonce,at:Date.now()};notify();
      } catch (_) { message='Не удалось подготовить вход. Проверьте интернет и нажмите «Войти» ещё раз.';notify(); }
      finally{ preparePromise=null; }
    })();
    return preparePromise;
  }
  function clearBootstrap(active){
    try{if(active)localStorage.removeItem('medzo-sync-bootstrap-v1-'+String(active.userId));}catch(_){}
    bootstrap=false;
  }
  async function inspect(auto=false) {
    if(offlineScratch()){syncAlert=offlineText();notify();return;}
    if(!engine||busy){if(auto&&auth)schedule(1500);return;}
    const active=auth,selectedEngine=engine;
    const stillCurrent=()=>auth===active&&engine===selectedEngine;
    const guard=()=>stillCurrent()&&flushPending();
    busy=true;notify();
    try {
      if(!guard())throw Error('local_save');
      const result=await selectedEngine.inspect();
      if(!stillCurrent())return;
      plan=result;lastCheck=Date.now();
      if(result.state==='equal')dirty=false;
      if(auto && (result.state==='initial'||result.state==='local-changed')) {
        const sent=await selectedEngine.push(result,guard);
        if(!stillCurrent())return;
        plan=selectedEngine.pushed(result,sent);lastUpload=Date.now();dirty=false;clearBootstrap(active);syncAlert='';retryDelay=5000;message='';refreshLeaderboard();
      } else if(auto && (result.state==='remote-changed'||(bootstrap&&result.state==='conflict'&&!result.hasBaseline&&(await bootstrapHash)===result.localHash))) {
        // A schema-1 cloud copy cannot describe rewards; require an explicit choice.
        if(result.remote.snapshot.schema===1){
          syncAlert='Старая облачная копия не содержит наград. Откройте профиль и выберите, какие данные сохранить.';
        } else if(await otherTabsOpen()){
          syncAlert='Облако обновилось. Закройте другие вкладки Medzo, чтобы безопасно загрузить данные.';
          schedule(10000);
        } else {
          const beforeApply=async()=>!(await otherTabsOpen())&&guard();
          await selectedEngine.pull(result,beforeApply,{ephemeralBackup:result.state==='remote-changed'});
          if(!stillCurrent())return;
          clearBootstrap(active);syncAlert='';cloudData();location.reload();return 'reloading';
        }
      } else if(auto && result.state==='conflict' && result.hasBaseline && J){
        // Оба места менялись с последней синхронизации этого аккаунта на этом
        // устройстве — сливаем по вопросам, ничего не спрашивая.
        if(await otherTabsOpen()){
          syncAlert='На устройстве и в облаке разные изменения. Закройте другие вкладки Medzo — прогресс объединится автоматически.';
          schedule(10000);
        } else {
          const beforeApply=async()=>!(await otherTabsOpen())&&guard();
          const merged=await selectedEngine.merge(result,combine,beforeApply);
          afterMerge(merged,merged.applied);
          if(merged.applied){syncAlert='';cloudData();location.reload();return 'reloading';}
          if(!stillCurrent())return;
          plan=await selectedEngine.inspect();lastUpload=Date.now();dirty=false;clearBootstrap(active);syncAlert='';retryDelay=5000;message=mergeText(merged.summary);refreshLeaderboard();
        }
      } else if(result.state==='conflict'){
        bootstrap=false;
        syncAlert='На устройстве и в облаке разные данные. Откройте профиль: их можно объединить или выбрать одну версию.';
      } else {clearBootstrap(active);syncAlert='';retryDelay=5000;message='';}
    } catch(e) {
      if(!stillCurrent())return;
      if(e.message==='changed'){syncAlert='Данные изменились во время синхронизации. Повторяем проверку.';schedule(1500);}
      else if(e.message==='invalid_merge'){syncAlert='Не удалось автоматически объединить данные. Откройте профиль и выберите, какую версию сохранить.';}
      else if(e.message==='local_save'||e.message==='metadata_storage'){syncAlert='Не удалось сохранить данные на устройстве. Синхронизация остановлена.';schedule(10000);}
      else if(e.message==='invalid'||e.message==='too_large'){syncAlert='Сервер отклонил учебные данные. Они остаются на устройстве; сохраните резервную копию в профиле и сообщите разработчику.';schedule(300000);}
      else if(e.message==='restricted'){syncAlert='Облако временно ограничено. Данные остаются на устройстве; синхронизация возобновится автоматически.';schedule(RESTRICTED_GAP);}
      else if(e.message==='unavailable'||e.message==='server'){syncAlert='Облако временно недоступно. Данные остаются на устройстве; повторим синхронизацию.';schedule(retryDelay);retryDelay=Math.min(retryDelay*2,60000);}
      else {syncAlert=e.message==='auth'?'Не удалось подтвердить вход. Откройте профиль.':'Нет связи с облаком. Данные остаются на устройстве; повторим синхронизацию.';schedule(retryDelay);retryDelay=Math.min(retryDelay*2,60000);}
    } finally {busy=false;notify();}
  }
  function oralEmpty(x){return !Object.keys(x.cards).length&&!Object.values(x.tickets).some(t=>Object.values(t).some(g=>Object.keys(g).length));}
  function oralOwner(){try{return localStorage.getItem(ORAL_OWNER)||oralPreviousOwner;}catch(_){return oralPreviousOwner;}}
  function setOralOwner(active){try{if(auth===active){localStorage.setItem(ORAL_OWNER,String(active.userId));oralPreviousOwner=String(active.userId);}}catch(_){/* unavailable: next contact requires confirmation */}}
  function redrawOral(){if((location.hash.startsWith('#/anatomy-oral')||location.hash.startsWith('#/anatomy-tickets'))&&window.AT&&typeof window.AT.rerender==='function')window.AT.rerender();}
  async function inspectOral(){
    if(offlineScratch()){oralAlert=offlineText();notify();return;}
    if(!oralEngine||!auth)return;
    if(oralBusy){scheduleOral(1500);return;}
    const active=auth,selected=oralEngine,current=()=>auth===active&&oralEngine===selected;
    oralBusy=true;notify();
    try{
      const result=await selected.inspect();if(!current())return;oralPlan=result;lastOralCheck=Date.now();
      const differentOwner=oralOwner()!==null&&oralOwner()!==String(active.userId);
      if(result.state==='initial'&&(!differentOwner||oralEmpty(result.local)) || result.state==='local-changed'){
        const sent=await selected.push(result,current);if(!current())return;oralPlan=selected.pushed(result,sent);setOralOwner(active);oralAlert='';oralRetry=5000;
      }else if(result.state==='remote-changed'||result.state==='conflict'&&!result.hasBaseline&&oralEmpty(result.local)){
        if(await otherTabsOpen()){oralAlert='Оценки обновились в облаке. Закройте другие вкладки Medzo для загрузки.';scheduleOral(10000);}
        else{await selected.pull(result,async()=>current()&&!(await otherTabsOpen()),{ephemeralBackup:result.state==='remote-changed'});if(!current())return;oralPlan=await selected.inspect();setOralOwner(active);oralAlert='';oralRetry=5000;redrawOral();}
      }else if(result.state==='conflict'||result.state==='initial'){
        oralAlert='Оценки карточек и билетов требуют выбора версии в профиле. Автоматической перезаписи не будет.';
      }else{setOralOwner(active);oralAlert='';oralRetry=5000;}
    }catch(e){if(!current())return;
      if(e.message==='changed'){oralAlert='Оценки изменились во время синхронизации. Повторяем проверку.';scheduleOral(1500);}
      else if(e.message==='restricted'){oralAlert='Облако временно ограничено. Оценки карточек и билетов сохранены на устройстве.';scheduleOral(RESTRICTED_GAP);}
      else{oralAlert='Не удалось синхронизировать оценки карточек и билетов. Они сохранены на устройстве.';scheduleOral(oralRetry);oralRetry=Math.min(oralRetry*2,60000);}
    }finally{oralBusy=false;notify();}
  }
  async function chooseOral(direction){
    if(offlineScratch()){oralAlert=offlineText();notify();return;}
    if(!oralPlan||!oralEngine||!auth||oralBusy)return;
    const selected=oralEngine,active=auth,selection=oralPlan;
    if(!window.AT?.ui?.confirmDialog)return;
    const ok=await window.AT.ui.confirmDialog({title:direction==='pull'?'Загрузить оценки из облака?':'Сохранить оценки этого устройства?',text:direction==='pull'?'Текущие оценки на устройстве будут заменены; их резервная копия останется в браузере.':'Оценки в облаке будут заменены оценками этого устройства. Предыдущая облачная версия сохранится в истории.',confirm:direction==='pull'?'Загрузить':'Сохранить'});
    if(!ok||auth!==active||selected!==oralEngine||oralBusy)return;
    oralBusy=true;notify();
    try{
      if(direction==='pull'){await selected.pull(selection,()=>auth===active&&selected===oralEngine);if(auth===active){setOralOwner(active);redrawOral();}}
      else{await selected.push(selection,()=>auth===active&&selected===oralEngine);if(auth===active)setOralOwner(active);}
      if(auth===active){oralPlan=await selected.inspect();oralAlert='';}
    }catch(_){if(auth===active){oralAlert='Оценки изменились или нет связи. Повторите проверку перед выбором.';scheduleOral(1500);}}
    finally{oralBusy=false;notify();}
  }
  function myoEmpty(x){return !Object.keys(x.skills).length&&!Object.keys(x.questions).length;}
  function myoOwner(){try{return localStorage.getItem(MYO_OWNER)||myoPreviousOwner;}catch(_){return myoPreviousOwner;}}
  function setMyoOwner(active){try{if(auth===active){localStorage.setItem(MYO_OWNER,String(active.userId));myoPreviousOwner=String(active.userId);}}catch(_){/* require confirmation on next contact */}}
  function redrawMyo(){window.dispatchEvent(new Event('medzo-myology-updated'));}
  async function inspectMyo(){
    if(offlineScratch()){myoAlert=offlineText();notify();return;}
    if(!myoEngine||!auth)return;
    if(myoBusy){scheduleMyo(1500);return;}
    const active=auth,selected=myoEngine,current=()=>auth===active&&myoEngine===selected;
    myoBusy=true;notify();
    try{
      const result=await selected.inspect();if(!current())return;myoPlan=result;lastMyoCheck=Date.now();
      const differentOwner=myoOwner()!==null&&myoOwner()!==String(active.userId);
      if(result.state==='initial'&&(!differentOwner||myoEmpty(result.local)) || result.state==='local-changed'){
        const sent=await selected.push(result,current);if(!current())return;myoPlan=selected.pushed(result,sent);setMyoOwner(active);myoAlert='';myoRetry=5000;
      }else if(result.state==='remote-changed'||result.state==='conflict'&&!result.hasBaseline&&myoEmpty(result.local)){
        if(await otherTabsOpen()){myoAlert='Оценки миологии обновились в облаке. Закройте другие вкладки Medzo для загрузки.';scheduleMyo(10000);}
        else{await selected.pull(result,async()=>current()&&!(await otherTabsOpen()),{ephemeralBackup:result.state==='remote-changed'});if(!current())return;myoPlan=await selected.inspect();setMyoOwner(active);myoAlert='';myoRetry=5000;redrawMyo();}
      }else if(result.state==='conflict'||result.state==='initial'){
        myoAlert='Оценки миологии требуют выбора версии в профиле. Автоматической перезаписи не будет.';
      }else{setMyoOwner(active);myoAlert='';myoRetry=5000;}
    }catch(e){if(!current())return;
      if(e.message==='changed'){myoAlert='Оценки миологии изменились во время синхронизации. Повторяем проверку.';scheduleMyo(1500);}
      else if(e.message==='restricted'){myoAlert='Облако временно ограничено. Оценки миологии сохранены на устройстве.';scheduleMyo(RESTRICTED_GAP);}
      else{myoAlert='Не удалось синхронизировать оценки миологии. Они сохранены на устройстве.';scheduleMyo(myoRetry);myoRetry=Math.min(myoRetry*2,60000);}
    }finally{myoBusy=false;notify();}
  }
  async function chooseMyo(direction){
    if(offlineScratch()){myoAlert=offlineText();notify();return;}
    if(!myoPlan||!myoEngine||!auth||myoBusy)return;
    const selected=myoEngine,active=auth,selection=myoPlan;
    if(!window.AT?.ui?.confirmDialog)return;
    const ok=await window.AT.ui.confirmDialog({title:direction==='pull'?'Загрузить оценки миологии из облака?':'Сохранить оценки миологии этого устройства?',text:direction==='pull'?'Текущие оценки будут заменены; резервная копия останется в браузере. Закройте другие вкладки Medzo.':'Оценки в облаке будут заменены; предыдущая версия сохранится в истории.',confirm:direction==='pull'?'Загрузить':'Сохранить'});
    if(!ok||auth!==active||selected!==myoEngine||myoBusy)return;
    myoBusy=true;notify();
    try{
      if(direction==='pull'){await selected.pull(selection,async()=>auth===active&&selected===myoEngine&&!(await otherTabsOpen()));if(auth===active){setMyoOwner(active);redrawMyo();}}
      else{await selected.push(selection,()=>auth===active&&selected===myoEngine);if(auth===active)setMyoOwner(active);}
      if(auth===active){myoPlan=await selected.inspect();myoAlert='';}
    }catch(_){if(auth===active){myoAlert='Оценки миологии изменились, открыта другая вкладка или нет связи. Повторите проверку.';scheduleMyo(1500);}}
    finally{myoBusy=false;notify();}
  }
  async function passwordSubmit(form,registration) {
    if(auth||busy)return;
    const username=form.elements.username.value,nickname=registration?form.elements.nickname.value:'',password=form.elements.password.value;
    if(registration&&password!==form.elements.confirmation.value){message='Пароли не совпадают.';notify();return;}
    busy=true;message='';notify();let created=false;
    try {
      async function credentials(data){
        const response=await fetch(passwordEndpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),cache:'no-store'});
        let result;try{result=await response.json();}catch(_){throw Error('unavailable');}
        if(!response.ok)throw Error(result.error||'unavailable');return result;
      }
      if(registration){await credentials({action:'register',username,nickname,password});created=true;}
      const result=await credentials({action:'login',username,password});
      connect(result,remember?'local':'session');form.reset();message='';
    } catch(e) {
      message=created?'Аккаунт создан, но войти сразу не удалось. Войдите по логину и паролю ещё раз.':({username_taken:'Этот логин уже занят.',invalid_input:'Проверьте логин, имя и пароль. Пароль должен содержать от 10 символов и не более 72 байт.',invalid_credentials:'Неверный логин или пароль.',rate_limited:'Слишком много попыток. Подождите и попробуйте снова.',unavailable:'Не удалось связаться с сервисом регистрации. Попробуйте позже.'})[e.message]||'Не удалось выполнить вход. Проверьте интернет и попробуйте снова.';
    } finally {busy=false;notify();}
    if(engine)await Promise.all([inspect(true),loadPhoto(),loadLeaderboard(),loadAccount()]);
  }
  async function loginMini(initData,rememberLogin) {
    busy=true;notify();
    try { connect(await call({action:'login',initData},false),rememberLogin?'local':'session');message=''; }
    catch (_) { message='Не удалось войти через Telegram. Закройте и снова откройте приложение из бота.'; }
    finally { busy=false;notify(); }
    if(engine){await Promise.all([inspect(true),loadPhoto(),loadLeaderboard(),loadAccount()]);}
  }
  async function login() {
    if(busy) return;
    const rememberLogin=remember;
    const mini=window.Telegram && window.Telegram.WebApp;
    if(mini && mini.initData){loginMini(mini.initData,rememberLogin);return;}
    if(window.MedzoTelegramLaunch && !miniLoaded){message=miniFailed?'Не удалось загрузить Telegram. Проверьте интернет и откройте приложение заново.':'Ожидаем загрузки Telegram. Попробуйте ещё раз через несколько секунд.';notify();return;}
    if(window.MedzoTelegramLaunch){message='Данные Telegram недоступны. Откройте Medzo заново из бота.';notify();return;}
    // If we already have a redirected tgAuthResult, consume it instead of opening popup
    if(window.MedzoTelegramAuthResult){
      consumeTelegramAuthResult();
      return;
    }
    if(!loginLoaded||!config||!challenge||Date.now()-challenge.at>100000||!window.Telegram || !window.Telegram.Login) {
      message='Подготавливаем вход…'; notify();
      await prepareLogin();
      if(!loginLoaded||!config||!challenge||Date.now()-challenge.at>100000||!window.Telegram || !window.Telegram.Login){
        message='Не удалось подготовить вход. Проверьте интернет и нажмите «Войти» ещё раз.'; notify();
        return;
      }
    }
    const nonce=challenge.nonce;
    // Do not clear challenge yet — keep it until login succeeds or is proven invalid
    try {
      // Keep this call in the click handler so the browser permits the popup.
      window.Telegram.Login.auth({client_id:Number(config.botId),scope:['profile'],lang:'ru',nonce},async result=>{
        if(!result){
          message='Вход отменён или не завершён. Попробуйте ещё раз.';
          notify();
          return;
        }
        if(result.error){
          if(result.error==='popup_closed'){
            message='Окно входа закрыто. Попробуйте ещё раз.';
            notify();
            return;
          }
          message='Вход не завершён: '+String(result.error);
          notify();
          prepareLogin();
          return;
        }
        // Widget-style fallback: Telegram may return a full user object with hash instead of id_token
        if(result.hash && result.id && !result.id_token){
          busy=true; notify();
          try{
            const res=await call({action:'login', widgetData:result}, false);
            connect(res, rememberLogin?'local':'session'); message=''; challenge=null;
            try{ sessionStorage.removeItem('__telegram__authResult'); }catch(_){}
          }catch(e){
            message='Вход не удалось проверить. Попробуйте ещё раз.';
            // do not clear challenge on network error — allow retry with same nonce
            if(!retryable(e)) challenge=null;
            prepareLogin();
          }finally{ busy=false; notify(); }
          if(engine){ await Promise.all([inspect(true),loadPhoto(),loadLeaderboard(),loadAccount()]); }
          return;
        }
        if(!result.id_token){
          message='Вход отменён или не завершён. Попробуйте ещё раз.';notify();
          return;
        }
        busy=true;notify();
        try {
          const res=await call({action:'login',idToken:result.id_token,nonce},false);
          connect(res,rememberLogin?'local':'session');message=''; challenge=null;
          try{ sessionStorage.removeItem('__telegram__authResult'); }catch(_){}
        }
        catch (e) {
          // 401 -> likely nonce expired/invalid; clear challenge so next attempt fetches fresh one
          // network -> keep challenge for retry
          const msg=String(e.message);
          if(retryable(e)){
            message=msg==='network'?'Нет связи с сервером. Проверьте интернет и попробуйте ещё раз.':'Сервер входа или Telegram временно недоступен. Попробуйте ещё раз через минуту.';
          } else {
            message='Вход не удалось проверить. Попробуйте ещё раз.';
            challenge=null;
            prepareLogin();
          }
        }
        finally { busy=false;notify(); }
        if(engine){await Promise.all([inspect(true),loadPhoto(),loadLeaderboard(),loadAccount()]);}
      });
    } catch (_) { message='Не удалось открыть Telegram. Разрешите всплывающие окна и повторите.';notify();prepareLogin(); }
  }
  async function choose(direction) {
    if(offlineScratch()){syncAlert=offlineText();notify();return;}
    if(!plan||!engine||busy)return;
    const selection=plan, selectedEngine=engine;
    const text=direction==='pull'
      ?(selection.remote.snapshot.schema===1?'Учебные данные будут заменены старой облачной копией. В ней нет наград: кошелёк, достижения и оформления останутся на устройстве. ':'Учебные данные, кошелёк, достижения и оформления на этом устройстве будут заменены облачной копией. ')+'Текущие сессии останутся на устройстве. Перед заменой создаётся локальная резервная копия. Закройте другие вкладки Medzo и продолжайте только если готовы заменить данные.'
      :'Учебные данные, кошелёк, достижения и оформления в облаке будут заменены данными этого устройства. Предыдущая облачная версия будет сохранена в истории. Продолжить?';
    busy=true;notify();
    const confirmed=await window.AT.ui.confirmDialog({title:direction==='pull'?'Загрузить из облака?':'Сохранить в облако?',text,confirm:direction==='pull'?'Загрузить':'Сохранить',danger:true});
    if(!confirmed || selectedEngine!==engine){busy=false;notify();return;}
    // Finish pending in-memory anatomy saves before comparing and replacing.
    if(direction==='pull' && !window.AT.save(true)){busy=false;message='Не удалось сохранить текущие данные. Загрузка отменена.';notify();return;}
    busy=true;notify();
    try {
      if(direction==='pull') { await selectedEngine.pull(selection,()=>selectedEngine===engine&&flushPending());clearBootstrap(auth);cloudData();location.reload();return; }
      await selectedEngine.push(selection);plan=await selectedEngine.inspect();clearBootstrap(auth);syncAlert='';message='Данные сохранены в облаке.';loadLeaderboard();
    } catch(e) { plan=null;message=e.message==='changed'?'Данные изменились после проверки. Ничего не заменено — проверьте ещё раз.':'Не удалось завершить операцию. Проверьте подключение и повторите проверку.'; }
    finally { busy=false;notify(); }
  }
  async function chooseMerge() {
    if(offlineScratch()){syncAlert=offlineText();notify();return;}
    if(!plan||!engine||busy||!J)return;
    const selection=plan, selectedEngine=engine;
    busy=true;notify();
    const confirmed=await window.AT.ui.confirmDialog({title:'Объединить данные?',text:'По каждому вопросу останется самый свежий ответ — с этого устройства или из облака. Закладки, комментарии и история тренировок объединятся. Кошелёк и покупки берутся из версии с бо́льшим рейтингом. Перед изменением создаётся резервная копия; закройте другие вкладки Medzo.',confirm:'Объединить'});
    if(!confirmed || selectedEngine!==engine){busy=false;notify();return;}
    if(!window.AT.save(true)){busy=false;message='Не удалось сохранить текущие данные. Объединение отменено.';notify();return;}
    try {
      const merged=await selectedEngine.merge(selection,combine,async()=>selectedEngine===engine&&!(await otherTabsOpen())&&flushPending());
      afterMerge(merged,merged.applied);clearBootstrap(auth);
      if(merged.applied){cloudData();location.reload();return;}
      plan=await selectedEngine.inspect();syncAlert='';message=mergeText(merged.summary);loadLeaderboard();
    } catch(e) { plan=null;message=e.message==='changed'?'Данные изменились или открыта другая вкладка Medzo. Закройте её и проверьте ещё раз.':'Не удалось объединить данные. Проверьте подключение и повторите проверку.'; }
    finally { busy=false;notify(); }
  }
  function backup() {
    if(offlineScratch()){message=offlineText();notify();return;}
    try {
      const blob=new Blob([JSON.stringify(S.capture(localStorage),null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');
      a.href=url;a.download='medzo-study-backup.json';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);
    } catch (_) { message='Не удалось скачать учебную копию.';notify(); }
  }
  async function restore(file) {
    if(offlineScratch()){message=offlineText();notify();return;}
    if(!file)return;
    if(file.size>1040000){message='Файл слишком большой.';notify();return;}
    let data;try{data=JSON.parse(await file.text());if(!S.validate(data))throw Error();}catch(_){message='Это не учебная копия Medzo или файл повреждён.';notify();return;}
    if(!await window.AT.ui.confirmDialog({title:'Восстановить учебную копию?',text:data.schema===1?'Учебные данные будут заменены. Старая копия не содержит наград, поэтому кошелёк, достижения и оформления останутся на устройстве. Текущие сессии останутся без изменений. Закройте другие вкладки Medzo.':'Учебные данные, кошелёк, достижения и оформления будут заменены данными из файла. Текущие сессии останутся на устройстве. Будет создана резервная копия. Закройте другие вкладки Medzo.',confirm:'Восстановить',danger:true}))return;
    if(!window.AT.save(true)){message='Не удалось сохранить текущие данные. Восстановление отменено.';notify();return;}
    try { localStorage.removeItem(E.META);S.apply(localStorage,data);cloudData();location.reload(); }
    catch(_){message='Не удалось восстановить данные. Проверьте свободное место в браузере.';notify();}
  }
  async function loadPhoto() {
    if(!auth)return;
    lastPhotoCheck=Date.now();const active=auth,version=++photoVersion;
    try {const result=await call({action:'photo-get'});if(auth===active&&version===photoVersion){photo=typeof result.photo==='string'?result.photo:null;photoStatus='';}}
    catch (_){if(auth===active&&version===photoVersion)photoStatus='Не удалось загрузить фото. Проверьте интернет.';}
    notify();
  }
  async function changePhoto(file) {
    if(!auth||busy||!file)return;
    const active=auth,version=++photoVersion;busy=true;photoStatus='Подготавливаем фото…';notify();
    try{
      const encoded=await window.MedzoProfilePhoto.prepare(file);
      if(auth!==active||version!==photoVersion)return;
      await call({action:'photo-put',photo:encoded});
      if(auth===active&&version===photoVersion){photo=encoded;photoStatus='Фото сохранено в аккаунте.';if(member?.showPhoto)loadLeaderboard();}
    }catch(_){if(auth===active&&version===photoVersion)photoStatus='Не удалось сохранить фото. Выберите JPG, PNG или WebP до 8 МБ и проверьте интернет.';}
    finally{busy=false;notify();}
  }
  async function deletePhoto(){
    if(!auth||busy||!photo)return;
    const active=auth,version=++photoVersion;busy=true;photoStatus='Удаляем фото…';notify();
    try{await call({action:'photo-delete'});if(auth===active&&version===photoVersion){photo=null;photoStatus='Фото удалено.';if(member?.showPhoto)loadLeaderboard();}}
    catch(_){if(auth===active&&version===photoVersion)photoStatus='Не удалось удалить фото. Проверьте интернет.';}
    finally{busy=false;notify();}
  }
  // Самостоятельное удаление облачных данных (GDPR, ст. 17): снимки и история,
  // оценки, фото, участие в рейтинге, все сессии; для логина с паролем — сам
  // аккаунт. Данные на этом устройстве не трогаем.
  async function deleteCloudData(){
    if(!auth||busy||oralBusy||myoBusy||!window.AT?.ui?.confirmDialog)return;
    const active=auth,password=String(active.userId).startsWith('p_');
    const confirmed=await window.AT.ui.confirmDialog({title:'Удалить данные из облака?',
      text:(password?'Аккаунт с паролем будет удалён без возможности восстановления. ':'')+'С сервера будут удалены прогресс, история версий, оценки карточек, билетов и миологии, фото и участие в рейтинге; все устройства выйдут из аккаунта. Отправленные сообщения об ошибках останутся, но без связи с аккаунтом. Данные на этом устройстве останутся — перед удалением можно скачать учебную копию.',
      confirm:password?'Удалить аккаунт':'Удалить данные',danger:true});
    if(!confirmed||auth!==active||busy)return;
    busy=true;message='Удаляем данные из облака…';notify();
    try{
      await call({action:'account-delete'});
      if(auth===active){
        const id=String(active.userId);
        for(const key of [E.META||'medzo-study-sync-meta-v1',ORAL_META,MYO_META]){try{const meta=JSON.parse(localStorage.getItem(key)||'null');if(meta&&String(meta.userId)===id)localStorage.removeItem(key);}catch(_){}}
        for(const key of [ORAL_OWNER,MYO_OWNER]){try{if(localStorage.getItem(key)===id)localStorage.removeItem(key);}catch(_){}}
        try{localStorage.removeItem('medzo-sync-bootstrap-v1-'+id);}catch(_){}
        clearCurrentSession();
        message=password?'Аккаунт и его облачные данные удалены. Учебные данные на устройстве не изменены.':'Облачные данные удалены, вы вышли из аккаунта. Учебные данные на устройстве не изменены.';
      }
    }catch(e){
      if(auth===active)message=e.message==='auth'?'Сессия устарела. Войдите снова и повторите удаление.':'Не удалось удалить данные. Проверьте интернет и повторите — частично ничего не удаляется без подтверждения сервера.';
    }finally{busy=false;notify();}
  }
  async function loadAccount(){
    if(!auth||!String(auth.userId).startsWith('p_'))return;
    const active=auth;try{const data=await call({action:'account-get'});if(auth===active&&typeof data.displayName==='string'&&data.displayName.length<=48)accountName=data.displayName;}catch(_){}notify();
  }
  // После отправки рейтинг обновляем, только если он сейчас на экране:
  // при следующем показе он и так загрузится заново.
  const leaderboardNodes=new Set();
  function refreshLeaderboard(){
    leaderboardNodes.forEach(node=>{if(!node.isConnected)leaderboardNodes.delete(node);});
    if(leaderboardNodes.size)loadLeaderboard();
  }
  async function loadLeaderboard(force=false){
    if(!auth || (leaderMutating&&!force))return;const active=auth,version=++leaderVersion;
    try{const data=await call({action:'leaderboard-get'});if(auth===active&&version===leaderVersion){leaders=Array.isArray(data.leaders)?data.leaders:[];member=data.member||null;rememberMember(active);leaderNeedsForm=true;leaderStatus='';}}
    catch(_){if(auth===active&&version===leaderVersion)leaderStatus='Не удалось загрузить рейтинг. Проверьте интернет.';}
    notify();
  }
  async function joinLeaderboard(form){
    if(!auth||busy)return;const active=auth,version=++leaderVersion;
    const name=form.elements['leaderboard-name'].value,showPhoto=form.elements['leaderboard-photo'].checked;
    leaderMutating=true;busy=true;leaderStatus='Сохраняем…';notify();
    try{await call({action:'leaderboard-join',name,showPhoto});if(auth===active&&version===leaderVersion){if(form.elements['leaderboard-name'].value===name&&form.elements['leaderboard-photo'].checked===showPhoto)leaderDirty=false;await loadLeaderboard(true);leaderStatus='Настройки рейтинга сохранены.';}}
    catch(_){if(auth===active&&version===leaderVersion)leaderStatus='Не удалось сохранить. Проверьте имя и подключение.';}
    finally{leaderMutating=false;busy=false;notify();}
  }
  async function leaveLeaderboard(){
    if(!auth||busy||!member)return;const active=auth,version=++leaderVersion;leaderMutating=true;busy=true;leaderStatus='Удаляем из рейтинга…';notify();
    try{await call({action:'leaderboard-leave'});if(auth===active&&version===leaderVersion){await loadLeaderboard(true);leaderStatus='Вы больше не участвуете в рейтинге.';}}
    catch(_){if(auth===active&&version===leaderVersion)leaderStatus='Не удалось выйти из рейтинга. Проверьте подключение.';}
    finally{leaderMutating=false;busy=false;notify();}
  }
  async function loadDevStats(force=false){
    if(!isDev() || (devLoading && !force)) return;
    const active=auth, version=++devVersion;
    devLoading=true; devStatus='Загружаем статистику…'; notify();
    try{
      // Ряд активности по дням — отдельным запросом: до миграции на сервере
      // его нет (null), остальная статистика при этом работает.
      const [data,activity]=await Promise.all([call({action:'dev-stats'}),call({action:'dev-activity'}).catch(()=>null)]);
      if(auth===active && version===devVersion){
        devActivity=activity&&Array.isArray(activity.days)?activity.days:null;
        devActivityUsers=activity&&Array.isArray(activity.users)?activity.users:null;
        devOverview=data.overview||null;
        devLeaders=Array.isArray(data.leaders)?data.leaders:[];
        devAllRatings=Array.isArray(data.allRatings)?data.allRatings:[];
        devStatus='';
        // Кэш лидеров как общий — чтобы статистика совпадала с рейтингом
        if(devLeaders.length){ leaders=devLeaders.slice(); }
      }
    } catch(e){
      if(auth===active && version===devVersion){
        devStatus = retryable(e) ? 'Не удалось загрузить. Проверьте интернет или повторите позже.' : 'Доступ только для разработчика.';
      }
    } finally{
      if(auth===active && version===devVersion) devLoading=false;
      notify();
    }
  }
  function renderLeaderboard(node){
    const form=node.querySelector('[data-leaderboard-form]'),list=node.querySelector('[data-leaderboard-list]'),status=node.querySelector('[data-leaderboard-status]');
    if(!form||!form.elements||!list||!list.replaceChildren)return;
    if(leaderNeedsForm&&!leaderDirty){form.elements['leaderboard-name'].value=member?.name||'';form.elements['leaderboard-photo'].checked=!!member?.showPhoto;leaderNeedsForm=false;}
    const save=node.querySelector('[data-leaderboard-save]'),leave=node.querySelector('[data-leaderboard-leave]');
    if(save){save.textContent=member?'Сохранить':'Участвовать';save.disabled=busy;}
    if(leave){leave.hidden=!member;leave.disabled=busy;}
    if(status)status.textContent=leaderStatus;
    list.replaceChildren();
    leaders.slice(0,100).forEach((row,index)=>{
      const li=document.createElement('li'),number=document.createElement('span'),name=document.createElement('strong'),score=document.createElement('span');
      number.className='leaderboard__place';number.textContent=String(index+1);
      if(typeof row.photo==='string'&&row.photo.length<=90000&&/^[A-Za-z0-9+/]*={0,2}$/.test(row.photo)){
        const image=document.createElement('img');image.className='leaderboard__avatar';image.alt='';image.src='data:image/jpeg;base64,'+row.photo;li.append(number,image);
      }else li.append(number);
      name.textContent=typeof row.display_name==='string'?row.display_name:'Участник';score.className='leaderboard__score';score.textContent=Number.isSafeInteger(row.score)&&row.score>=0?row.score.toLocaleString('ru-RU'):'0';
      li.append(name,score);list.append(li);
    });
  }
  function mount(node) {
    const listener=listen(()=>{
      if(!node.isConnected){listeners.delete(listener);return;}
      const status=node.querySelector('[data-sync-status]'),actions=node.querySelector('[data-sync-actions]');
      const account=node.querySelector('[data-sync-account]');
      if(account){account.hidden=!auth;account.textContent=auth?(String(auth.userId).startsWith('p_')?(accountName?'Аккаунт: '+accountName:'Аккаунт с паролем'):'Telegram подключён'):'';}
      const view=node.closest('.view');
      if(view)view.querySelectorAll('[data-if-signed-out]').forEach(el=>{el.hidden=!!auth && auth.expiresAt>Date.now()/1000;});
      if(view)view.querySelectorAll('[data-if-signed-in]').forEach(el=>{el.hidden=!auth || auth.expiresAt<=Date.now()/1000;});
      const photoImage=node.querySelector('[data-profile-photo]'),placeholder=node.querySelector('[data-profile-placeholder]'),photoText=node.querySelector('[data-profile-status]'),photoDelete=node.querySelector('[data-profile-delete]');
      if(photoImage && photoImage.tagName==='IMG'){photoImage.hidden=!photo;if(photo)photoImage.src='data:image/jpeg;base64,'+photo;else photoImage.removeAttribute('src');}
      if(placeholder)placeholder.hidden=!!photo;
      if(photoText)photoText.textContent=photoStatus;
      if(photoDelete){photoDelete.hidden=!photo;photoDelete.disabled=busy;}

      renderLeaderboard(node);
      let text=auth&&syncAlert?syncAlert:message;
      if(!text && busy)text='Проверяем…';
      if(!text && !auth)text='Войдите через Telegram или по логину и паролю.';
      if(!text && syncAlert)text=syncAlert;
      if(!text && auth && !plan)text='Синхронизация выполняется автоматически.';
      if(!text && plan)text=({equal:'Учебные данные совпадают.',initial:'Готовим первое сохранение в облако.', 'local-changed':'Сохраняем изменения с устройства.','remote-changed':'Загружаем обновления из облака.','conflict':'На устройстве и в облаке разные учебные данные. Объедините их — по каждому вопросу останется самый свежий ответ — или выберите одну версию.'})[plan.state];
      status.textContent=text;
      let html=auth?'<button type="button" class="btn btn--ghost" data-sync="check">Проверить</button><button type="button" class="btn btn--ghost" data-sync="logout">Выйти</button><button type="button" class="btn btn--danger-ghost" data-sync="account-delete">Удалить данные из облака</button>':'<button type="button" class="btn btn--primary" data-sync="login">Войти через Telegram</button>';
      if(auth && plan && plan.state!=='equal') {
        if(J && plan.state==='conflict' && plan.remote.revision>0)html+='<button type="button" class="btn btn--primary" data-sync="merge">Объединить (рекомендуется)</button>';
        html+='<button type="button" class="btn btn--ghost" data-sync="push">Сохранить данные устройства в облако</button>';
        if(plan.remote.revision>0)html+='<button type="button" class="btn btn--ghost" data-sync="pull">Загрузить данные из облака</button>';
      }
      if(auth && O){html+='<div class="small muted" style="flex-basis:100%">'+(oralAlert|| (oralBusy?'Синхронизируем оценки карточек и билетов…':'Оценки карточек и билетов синхронизируются отдельно.'))+'</div>';if(oralPlan && (oralPlan.state==='conflict'||oralPlan.state==='initial') && oralAlert){html+='<button type="button" class="btn btn--ghost" data-sync="oral-push">Сохранить оценки устройства</button>';html+='<button type="button" class="btn btn--ghost" data-sync="oral-pull">Загрузить оценки из облака</button>';}}
      if(auth && M){html+='<div class="small muted" style="flex-basis:100%">'+(myoAlert||(myoBusy?'Синхронизируем оценки миологии…':'Оценки миологии синхронизируются отдельно.'))+'</div>';if(myoPlan && (myoPlan.state==='conflict'||myoPlan.state==='initial') && myoAlert){html+='<button type="button" class="btn btn--ghost" data-sync="myo-push">Сохранить оценки миологии устройства</button>';if(myoPlan.remote.revision>0)html+='<button type="button" class="btn btn--ghost" data-sync="myo-pull">Загрузить оценки миологии из облака</button>';}}
      actions.innerHTML=html;actions.querySelectorAll('button').forEach(b=>{b.disabled=busy||oralBusy||myoBusy;});
    });
    node.addEventListener('click',e=>{const b=e.target.closest('[data-sync]');if(!b)return;const a=b.dataset.sync;if(a==='login')login();if(a==='logout')logout();if(a==='check'){inspect(true);inspectOral();inspectMyo();}if(a==='oral-push')chooseOral('push');if(a==='oral-pull')chooseOral('pull');if(a==='myo-push')chooseMyo('push');if(a==='myo-pull')chooseMyo('pull');if(a==='push'||a==='pull')choose(a);if(a==='merge')chooseMerge();if(a==='backup')backup();if(a==='photo-delete')deletePhoto();if(a==='leaderboard-leave')leaveLeaderboard();if(a==='account-delete')deleteCloudData();});
    node.addEventListener('input',e=>{if(e.target.closest&&e.target.closest('[data-leaderboard-form]'))leaderDirty=true;});
    node.addEventListener('submit',e=>{if(e.target.matches('[data-leaderboard-form]')){e.preventDefault();joinLeaderboard(e.target);}else if(e.target.matches('[data-password-login], [data-password-register]')){e.preventDefault();passwordSubmit(e.target,e.target.matches('[data-password-register]'));}});
    node.addEventListener('change',e=>{if(e.target.closest&&e.target.closest('[data-leaderboard-form]'))leaderDirty=true;if(e.target.matches('[data-profile-file]')){const file=e.target.files[0];e.target.value='';changePhoto(file);}if(e.target.matches('[data-sync-remember]'))remember=e.target.checked;if(e.target.matches('[data-sync-file]')){const file=e.target.files[0];e.target.value='';restore(file);}});
    const checkbox=node.querySelector('[data-sync-remember]');if(checkbox)checkbox.checked=remember;
    notify();
    // Профиль: облако — если давно не проверяли, фото — раз в PHOTO_GAP (своё фото
    // меняется здесь же), рейтинг — каждый раз: он на экране и меняется чужими ответами.
    if(auth){refresh(FOCUS_GAP);refreshPhoto();loadLeaderboard();loadAccount();}else {
      prepareLogin();
      // If we landed here via Telegram redirect, try to finish the login automatically
      if(window.MedzoTelegramAuthResult){
        // delay a tick so UI mounts before busy state
        setTimeout(()=>{ consumeTelegramAuthResult(); }, 300);
      }
    }
  }
  function mountLeaderboard(node) {
    if(!node)return;
    leaderboardNodes.add(node);
    leaderNeedsForm=true;leaderDirty=false;
    const listener=listen(()=>{
      if(!node.isConnected){listeners.delete(listener);return;}
      const signedIn=!!auth && auth.expiresAt>Date.now()/1000;
      node.querySelector('[data-leaderboard-signed-in]').hidden=!signedIn;
      node.querySelector('[data-leaderboard-signed-out]').hidden=signedIn;
      renderLeaderboard(node);
    });
    node.addEventListener('input',e=>{if(e.target.closest('[data-leaderboard-form]'))leaderDirty=true;});
    node.addEventListener('change',e=>{if(e.target.closest('[data-leaderboard-form]'))leaderDirty=true;});
    node.addEventListener('submit',e=>{if(e.target.matches('[data-leaderboard-form]')){e.preventDefault();joinLeaderboard(e.target);}});
    node.addEventListener('click',e=>{if(e.target.closest('[data-leaderboard-leave]'))leaveLeaderboard();});
    notify();if(auth)loadLeaderboard();
  }
  /* Участие в рейтинге: после leaderboard-get знаем точно; до него — по
     последнему известному ответу для этого аккаунта (localStorage), чтобы
     приглашение на главной не мигало у тех, кто уже участвует. */
  function isLeaderboardMember(){
    if(!auth)return false;
    if(memberKnownFor===auth)return !!member;
    try{return localStorage.getItem(MEMBER_KEY)===String(auth.userId);}catch(_){return false;}
  }
  function rememberMember(active){
    memberKnownFor=active;
    try{
      const id=String(active.userId);
      if(member)localStorage.setItem(MEMBER_KEY,id);
      else if(localStorage.getItem(MEMBER_KEY)===id)localStorage.removeItem(MEMBER_KEY);
    }catch(_){/* хранилище недоступно: узнаем снова в следующий раз */}
  }
  function mountVisibility(view) {
    if(!view)return;
    const listener=listen(()=>{
      if(!view.isConnected){listeners.delete(listener);return;}
      const signedIn=!!auth && auth.expiresAt>Date.now()/1000;
      view.querySelectorAll('[data-if-signed-out]').forEach(el=>{el.hidden=signedIn;});
      view.querySelectorAll('[data-if-signed-in]').forEach(el=>{el.hidden=!signedIn;});
      // Приглашение в рейтинг больше не нужно тому, кто в нём уже участвует.
      const invites=view.matches&&view.matches('[data-rating-invite]')?[view]:Array.from(view.querySelectorAll('[data-rating-invite]'));
      invites.forEach(el=>{el.hidden=signedIn&&isLeaderboardMember();});
      // Один раз за вход уточняем участие у сервера (например, вступили на другом устройстве).
      if(invites.length&&signedIn&&memberKnownFor!==auth&&memberCheckedFor!==auth){memberCheckedFor=auth;loadLeaderboard();}
    });
    notify();
  }
  function refreshPhoto(){if(auth && Date.now()-lastPhotoCheck>=PHOTO_GAP)loadPhoto();}
  // Раз в минуту только сверяемся с часами; в сеть — если пора (POLL_GAP, с допуском
  // в полтика, чтобы период был 5 минут, а не 6).
  setInterval(()=>{if(auth && !document.hidden)refresh(POLL_GAP-30000);},60000);
  // Сеть вернулась: прогресс — сразу; оценки — если открыт их раздел (неотправленные
  // оценки и так повторяются своим таймером после ошибки).
  window.addEventListener('online',()=>{schedule(0);if(oralOpen())scheduleOral(0);if(myoOpen())scheduleMyo(0);});
  const comeBack=()=>{if(restrictedAt&&Date.now()-restrictedAt>=FOCUS_GAP)restrictedAt=0;refresh(FOCUS_GAP);refreshPhoto();};
  window.addEventListener('focus',comeBack);
  // Уходя со вкладки, отправляем несохранённое сразу — она может больше не открыться.
  const leave=()=>{if(auth&&dirty)schedule(0);};
  window.addEventListener('pagehide',leave);
  if(typeof document.addEventListener==='function')document.addEventListener('visibilitychange',()=>{if(document.hidden)leave();else comeBack();});
  // Открыли раздел устных билетов или миологии — подтягиваем их оценки, если давно не проверяли.
  window.addEventListener('hashchange',()=>{if(!auth)return;const now=Date.now();if(oralOpen()&&now-lastOralCheck>=FOCUS_GAP)scheduleOral(0);if(myoOpen()&&now-lastMyoCheck>=FOCUS_GAP)scheduleMyo(0);});
  window.MedzoStudySync={mount,mountLeaderboard,mountVisibility,changed,oralChanged:()=>scheduleOral(),myologyChanged:()=>scheduleMyo(),
    isDev, onChange:fn=>listen(fn), getDevOverview:()=>devOverview, getDevLeaders:()=>devLeaders, getDevAllRatings:()=>devAllRatings, getDevActivity:()=>devActivity, getDevActivityUsers:()=>devActivityUsers, getDevStatus:()=>devStatus, loadDevStats, get isDevLoading(){return devLoading;}};
  notify();
  if(auth){loadPhoto();schedule(0);}
})();
