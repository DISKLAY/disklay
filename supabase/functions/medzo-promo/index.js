/* Secret promo verification only; appearances remain on the device. */
// <medzo-shared>
// Сгенерировано из supabase/functions/_shared/medzo-common.js (npm run build:functions). Не редактировать здесь.
/* Общий код Edge Functions Medzo — единственный источник истины.
 * Supabase разворачивает каждую функцию одним файлом, поэтому этот блок
 * встраивается в index.js функций командой `npm run build:functions`
 * между маркерами `<medzo-shared>` … `</medzo-shared>`. Тест
 * tests/functions-shared.test.js падает, если встроенная копия устарела.
 * Не редактируйте встроенные копии вручную. */
const MEDZO_SITE='https://disklay.github.io';
const enc=new TextEncoder();
const TELEGRAM_ID=/^[1-9][0-9]{0,19}$/;
const PASSWORD_ID=/^p_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SESSION_PURPOSE={telegram:'medzo-study-sync/signing/v1',password:'medzo-password-session/signing/v1'};
const b64u=bytes=>btoa(String.fromCharCode(...bytes)).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');
const unb64=s=>{
  if(typeof s!=='string'||!/^[A-Za-z0-9_-]+$/.test(s))throw new Error('encoding');
  try{return Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-s.length%4)%4)),c=>c.charCodeAt(0));}
  catch(_){throw new Error('encoding');}
};
const hmac=async(key,msg)=>new Uint8Array(await crypto.subtle.sign('HMAC',await crypto.subtle.importKey('raw',typeof key==='string'?enc.encode(key):key,{name:'HMAC',hash:'SHA-256'},false,['sign']),enc.encode(msg)));
function equal(a,b){if(!a||!b||a.length!==b.length)return false;let x=0;for(let i=0;i<a.length;i++)x|=a[i]^b[i];return x===0;}
function equalText(a,b){if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;let n=0;for(let i=0;i<a.length;i++)n|=a.charCodeAt(i)^b.charCodeAt(i);return n===0;}
async function sha256Hex(text){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(text))),x=>x.toString(16).padStart(2,'0')).join('');}

/* Ошибка с HTTP-статусом: 4xx — проблема запроса, остальное мапит errorResponse. */
class HttpError extends Error{constructor(status,code){super(code);this.status=status;this.code=code;}}
const AUTH_ERRORS=new Set(['session','signature','expired','token','encoding','user','revoked','nonce_used','claims','subject','algorithm','hash','data','duplicate','account']);
/* 400 — неверный запрос, 401 — только проблемы входа/сессии, 502 — внешний
 * сервис (Telegram), 503 — база недоступна, 500 — ошибка в коде функции. */
function errorResponse(error,reply){
  if(error instanceof HttpError)return reply(error.status,{error:error.code});
  if(error&&error.message==='database')return reply(503,{error:'unavailable'});
  if(error instanceof SyntaxError)return reply(400,{error:'invalid_request'});
  if(error&&AUTH_ERRORS.has(error.message))return reply(401,{error:'request_failed'});
  if(error&&(error.message==='jwks'||error.message==='upstream'))return reply(502,{error:'upstream_failed'});
  try{console.error('medzo: internal error',error&&error.name,error&&error.message);}catch(_){}
  return reply(500,{error:'internal_error'});
}

/* Тело запроса читается потоком с жёстким лимитом, даже без Content-Length. */
async function readBody(req,limit){
  if(Number(req.headers.get('content-length')||0)>limit)throw new HttpError(413,'too_large');
  const reader=req.body&&req.body.getReader?req.body.getReader():null,chunks=[];let size=0;
  if(reader)for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>limit){try{await reader.cancel();}catch(_){}throw new HttpError(413,'too_large');}chunks.push(value);}
  const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
  try{return new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch(_){throw new HttpError(400,'invalid_input');}
}
async function readJson(req,limit){
  const raw=await readBody(req,limit);
  try{return {raw,body:JSON.parse(raw||'{}')};}catch(_){throw new HttpError(400,'invalid_input');}
}

/* Права разработчика: только ID из секрета MEDZO_DEV_IDS. Без секрета — ни у кого. */
function isDev(id,env){
  const raw=env.get('MEDZO_DEV_IDS')||'';
  return raw.split(',').map(s=>s.trim()).filter(Boolean).includes(String(id));
}

/* Ключи подписи сессий. Если задан MEDZO_SESSION_SECRET (≥32 символов),
 * новые сессии подписываются им, а старые, подписанные ключом из
 * TELEGRAM_BOT_TOKEN, принимаются до MEDZO_SESSION_LEGACY=off.
 * Без секрета поведение прежнее: ключ выводится из токена бота. */
async function sessionKeys(env,purpose){
  const bot=env.get('TELEGRAM_BOT_TOKEN')||'',secret=env.get('MEDZO_SESSION_SECRET')||'';
  const legacy=bot?await hmac(bot,purpose):null;
  if(secret.length>=32){
    const current=await hmac(secret,purpose),verify=[current];
    if(legacy&&env.get('MEDZO_SESSION_LEGACY')!=='off')verify.push(legacy);
    return {sign:current,verify};
  }
  if(!legacy)throw new HttpError(503,'not_configured');
  return {sign:legacy,verify:[legacy]};
}
async function signObject(payload,key){const data=b64u(enc.encode(JSON.stringify(payload)));return data+'.'+b64u(await hmac(key,data));}
async function verifyObject(token,keys,kind,now){
  if(typeof token!=='string'||token.length>4096)throw new Error('token');
  const parts=token.split('.');if(parts.length!==2)throw new Error('token');
  const signature=unb64(parts[1]);let valid=false;
  for(const key of Array.isArray(keys)?keys:[keys])if(equal(await hmac(key,parts[0]),signature))valid=true;
  if(!valid)throw new Error('signature');
  let data;try{data=JSON.parse(new TextDecoder().decode(unb64(parts[0])));}catch(_){throw new Error('token');}
  if(!data||data.kind!==kind||!Number.isSafeInteger(data.exp)||data.exp<=now||data.exp>now+(kind==='challenge'?180:(data.sid?90*86400:28800)))throw new Error('expired');
  return data;
}

/* Проверка сессии: подпись (ключ по типу аккаунта), срок, sid.
 * types — допустимые типы аккаунтов: 'telegram' и/или 'password'.
 * legacyWithoutSid — старые 8-часовые Telegram-сессии без sid. */
async function verifySession(token,env,now,{types,legacyWithoutSid=false}){
  let result;
  try{
    if(typeof token!=='string'||token.length>4096)throw 0;
    const parts=token.split('.');if(parts.length!==2)throw 0;
    const claimed=JSON.parse(new TextDecoder().decode(unb64(parts[0])));
    const type=claimed&&typeof claimed.id==='string'?(PASSWORD_ID.test(claimed.id)?'password':TELEGRAM_ID.test(claimed.id)?'telegram':null):null;
    if(!type||!types.includes(type))throw 0;
    const data=await verifyObject(token,(await sessionKeys(env,SESSION_PURPOSE[type])).verify,'session',now);
    if(data.sid===undefined){
      if(!legacyWithoutSid||type!=='telegram')throw 0;
      result={id:data.id,type,sid:null,hash:null};
    }else{
      if(typeof data.sid!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(data.sid))throw 0;
      result={id:data.id,type,sid:data.sid,hash:await sha256Hex(data.sid)};
    }
  }catch(_){throw new HttpError(401,'request_failed');}
  return result;
}
function sessionPath(session){return 'medzo_study_sessions?session_hash=eq.'+session.hash+'&user_id=eq.'+encodeURIComponent(session.id);}
/* Сессия с sid должна существовать в базе: так работает отзыв при выходе. */
async function requireLiveSession(db,session){
  if(!session.sid)return;
  const rows=await db(sessionPath(session)+'&select=expires_at');
  const expires=Array.isArray(rows)&&rows.length?Date.parse(rows[0].expires_at):NaN;
  if(!Number.isFinite(expires)||expires<=Date.now())throw new HttpError(401,'request_failed');
}

/* Обезличенный ключ клиента для лимитов: хэш IP, сам IP не хранится. */
async function clientKey(req){
  const forwarded=(req.headers.get('x-forwarded-for')||'').split(',')[0].trim();
  const ip=forwarded||req.headers.get('cf-connecting-ip')||req.headers.get('x-real-ip')||'unknown';
  return (await sha256Hex('medzo-client/v1:'+ip)).slice(0,32);
}
function corsHeaders(origin,allowHeaders){
  return origin===MEDZO_SITE?{'Access-Control-Allow-Origin':origin,'Vary':'Origin','Access-Control-Allow-Headers':allowHeaders,'Access-Control-Allow-Methods':'POST, OPTIONS'}:{};
}
// </medzo-shared>
const SITE=MEDZO_SITE;
function createHandler(env) { return async req=>{
  const origin=req.headers.get('origin');
  const cors=origin===SITE?{'Access-Control-Allow-Origin':origin,'Vary':'Origin','Access-Control-Allow-Headers':'content-type','Access-Control-Allow-Methods':'POST, OPTIONS'}:{};
  const respond=(status,body)=>new Response(JSON.stringify(body),{status,headers:{...cors,'Content-Type':'application/json','Cache-Control':'no-store'}});
  if(req.method==='OPTIONS')return origin===SITE?new Response(null,{status:204,headers:cors}):respond(403,{error:'forbidden'});
  if(req.method!=='POST'||(origin&&origin!==SITE))return respond(403,{error:'forbidden'});
  const secret=env.get('MEDZO_PRIVATE_PROMO')||'';
  const future=env.get('MEDZO_FUTURE_PROMO')||'';
  const validLegacy=/^[A-Z2-7]{5}(?:-[A-Z2-7]{5}){3}$/.test(secret);
  const validFuture=/^[A-Z2-9]{5}(?:-[A-Z2-9]{5}){3}$/.test(future);
  if(!validLegacy&&!validFuture)return respond(503,{error:'unavailable'});
  try {
    const {body:data}=await readJson(req,1024);
    const code=data&&typeof data.code==='string'?data.code.trim().toUpperCase():'';
    if(validFuture && equalText(code,future))return respond(200,{reward:'all-appearances-future'});
    if(validLegacy && equalText(code,secret))return respond(200,{reward:'all-appearances'});
    return respond(404,{error:'not_found'});
  } catch (error) { return error instanceof HttpError&&error.status===413?respond(413,{error:'too_large'}):respond(400,{error:'invalid_request'}); }
};}
if(typeof Deno!=='undefined')Deno.serve(createHandler(Deno.env));
if(typeof module!=='undefined'&&module.exports)module.exports={createHandler};
