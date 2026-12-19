/* Standalone Supabase Edge Function. No secret is sent to clients or written to logs. */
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

/* Адрес из заголовка: IPv4 как есть, IPv6 — сеть /64 (у одного абонента обычно
 * целая /64, иначе смена адреса внутри неё давала бы новые лимиты), IPv4 в IPv6
 * (::ffff:1.2.3.4) — как IPv4. Мусор — null. */
function v4(text){
  const m=/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(text);
  return m&&m.slice(1).every(n=>Number(n)<=255)?m.slice(1).map(Number).join('.'):null;
}
function parseIp(raw){
  let text=String(raw||'').trim();
  if(!text||text.length>64)return null;
  const port=/^(\d{1,3}(?:\.\d{1,3}){3}):\d+$/.exec(text)||/^\[([^\]]+)\](?::\d+)?$/.exec(text);
  if(port)text=port[1];
  if(v4(text))return v4(text);
  text=text.replace(/%.*$/,'').toLowerCase();
  if(!text.includes(':')||!/^[0-9a-f:.]+$/.test(text))return null;
  const halves=text.split('::');if(halves.length>2)return null;
  const head=halves[0]?halves[0].split(':'):[],tail=halves.length===2&&halves[1]?halves[1].split(':'):[];
  const groups=halves.length===2?tail:head,last=groups[groups.length-1];
  if(last&&last.includes('.')){
    const four=v4(last);if(!four)return null;
    const b=four.split('.').map(Number);
    groups.splice(groups.length-1,1,((b[0]<<8)|b[1]).toString(16),((b[2]<<8)|b[3]).toString(16));
  }
  let full;
  if(halves.length===2){if(head.length+tail.length>7)return null;full=[...head,...Array(8-head.length-tail.length).fill('0'),...tail];}
  else{if(head.length!==8)return null;full=head;}
  if(!full.every(g=>/^[0-9a-f]{1,4}$/.test(g)))return null;
  const n=full.map(g=>parseInt(g,16));
  if(n.slice(0,5).every(x=>x===0)&&n[5]===0xffff)return [n[6]>>8,n[6]&255,n[7]>>8,n[7]&255].join('.');
  return n.slice(0,4).map(x=>x.toString(16)).join(':')+'::/64';
}
/* Адрес клиента для лимитов. Перед Supabase стоит Cloudflare: cf-connecting-ip он
 * ставит сам и подделать его клиент не может. Первый адрес x-forwarded-for клиент
 * задаёт сам (Cloudflare дописывает настоящий в конец) — это лишь запасной путь,
 * если cf-connecting-ip нет; так работало раньше, поэтому хуже не станет. */
function clientIp(req){
  return parseIp(req.headers.get('cf-connecting-ip'))
    ||parseIp((req.headers.get('x-forwarded-for')||'').split(',')[0])
    ||parseIp(req.headers.get('x-real-ip'))
    ||'unknown';
}
/* Обезличенный ключ клиента для лимитов: хэш IP, сам IP не хранится.
 * Для IPv4 ключ тот же, что и раньше, — счётчики не сбрасываются. */
async function clientKey(req){
  return (await sha256Hex('medzo-client/v1:'+clientIp(req))).slice(0,32);
}
function corsHeaders(origin,allowHeaders){
  return origin===MEDZO_SITE?{'Access-Control-Allow-Origin':origin,'Vary':'Origin','Access-Control-Allow-Headers':allowHeaders,'Access-Control-Allow-Methods':'POST, OPTIONS'}:{};
}
// </medzo-shared>
const ISSUER='https://oauth.telegram.org';
const SITE=MEDZO_SITE;
const parse=s=>{try{return JSON.parse(new TextDecoder().decode(unb64(s)));}catch(_){throw new Error('token');}};
function userId(value){const id=String(value);if(!TELEGRAM_ID.test(id))throw new Error('user');return id;}
async function verifyInitData(init,botToken,now){
  if(typeof init!=='string'||init.length>12000)throw new Error('data');
  const params=new URLSearchParams(init),entries=[...params];if(new Set(entries.map(x=>x[0])).size!==entries.length)throw new Error('duplicate');
  const hash=params.get('hash');if(!hash||!/^[a-f0-9]{64}$/i.test(hash))throw new Error('hash');
  const check=entries.filter(([key])=>key!=='hash').sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,v])=>k+'='+v).join('\n');
  const secret=await hmac('WebAppData',botToken),received=Uint8Array.from(hash.match(/../g),x=>parseInt(x,16));
  if(!equal(await hmac(secret,check),received))throw new Error('signature');
  const date=Number(params.get('auth_date'));if(!Number.isSafeInteger(date)||date>now+30||now-date>3600)throw new Error('expired');
  let user;try{user=JSON.parse(params.get('user')||'{}');}catch(_){throw new Error('data');}
  return userId(user&&user.id);
}
// Поля Login Widget Telegram; лишние ключи и вложенные объекты отклоняются.
const WIDGET_FIELDS=new Set(['id','first_name','last_name','username','photo_url','auth_date','hash']);
async function verifyWidgetData(data,botToken,now){
  if(!data || typeof data!=='object' || Array.isArray(data)) throw new Error('data');
  const keys=Object.keys(data);
  if(!keys.length||keys.length>WIDGET_FIELDS.size||keys.some(k=>!WIDGET_FIELDS.has(k)))throw new Error('data');
  if(keys.some(k=>!['string','number'].includes(typeof data[k])||String(data[k]).length>512))throw new Error('data');
  const hash=data.hash;
  if(typeof hash!=='string' || !/^[a-f0-9]{64}$/i.test(hash)) throw new Error('hash');
  const authDate=Number(data.auth_date);
  if(!Number.isSafeInteger(authDate) || authDate>now+30 || now - authDate > 86400) throw new Error('expired');
  // data_check_string: отсортированные ключи, кроме hash, в виде "key=value"
  const check=Object.entries(data).filter(([k])=>k!=='hash').sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,v])=>k+'='+String(v)).join('\n');
  const secret=new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(botToken)));
  const received=Uint8Array.from(hash.match(/../g), x=>parseInt(x,16));
  if(!equal(await hmac(secret, check), received)) throw new Error('signature');
  return userId(data.id);
}
// Модульный кэш JWKS Telegram: при тёплом старте не ходим за ключами
// на каждый логин. TTL 5 минут; при ненайденном kid принудительно обновляем
// один раз (ключи Telegram ротируются).
let jwksCache={at:0,keys:null};
async function fetchJwks(fetchFn,force){
  const nowMs=Date.now();
  if(!force&&jwksCache.keys&&nowMs-jwksCache.at<300000)return jwksCache.keys;
  let keys;
  try{const response=await fetchFn(ISSUER+'/.well-known/jwks.json');if(!response.ok)throw 0;const jwks=await response.json();keys=Array.isArray(jwks.keys)?jwks.keys:[];}
  catch(_){throw new Error('upstream');}
  jwksCache={at:nowMs,keys};return keys;
}
const findJwk=(keys,kid)=>keys.find(k=>k.kid===kid&&k.kty==='RSA'&&(!k.alg||k.alg==='RS256'));
async function verifyOidc(token,nonce,botId,fetchFn,now){
  if(typeof token!=='string'||token.length>12000)throw new Error('token');const p=token.split('.');if(p.length!==3)throw new Error('token');
  const header=parse(p[0]),claims=parse(p[1]);if(!header||header.alg!=='RS256'||typeof header.kid!=='string')throw new Error('algorithm');
  if(!claims||claims.iss!==ISSUER||!(claims.aud===botId||(Array.isArray(claims.aud)&&claims.aud.includes(botId)))||!Number.isSafeInteger(claims.exp)||claims.exp<now||!Number.isSafeInteger(claims.iat)||claims.iat>now+30||now-claims.iat>300||claims.nonce!==nonce)throw new Error('claims');
  let jwk=findJwk(await fetchJwks(fetchFn,false),header.kid);if(!jwk)jwk=findJwk(await fetchJwks(fetchFn,true),header.kid);if(!jwk)throw new Error('signature');
  const key=await crypto.subtle.importKey('jwk',jwk,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
  if(!await crypto.subtle.verify('RSASSA-PKCS1-v1_5',key,unb64(p[2]),enc.encode(p[0]+'.'+p[1])))throw new Error('signature');
  // Telegram OIDC's sub is opaque and need not equal the numeric profile id.
  // Require profile scope so website and Mini App map to the same Telegram user id.
  if(typeof claims.sub!=='string'||!claims.sub||claims.id==null)throw new Error('subject');return userId(claims.id);
}
// Only JPEG image bytes can be saved. Clients re-encode into a small image,
// dropping EXIF; the server still limits and validates the untrusted payload.
function validPhoto(value){
  if(typeof value!=='string'||value.length<16||value.length>90000||value.length%4!==0||!/^[A-Za-z0-9+/]*={0,2}$/.test(value))return false;
  try {const data=atob(value);return data.length<=65536 && data.charCodeAt(0)===255 && data.charCodeAt(1)===216 && data.charCodeAt(2)===255 && data.charCodeAt(data.length-2)===255 && data.charCodeAt(data.length-1)===217;}catch(_){return false;}
}
// Правки меток гистологии: координаты в процентах кадра, ограниченные размеры.
const SLIDE_ID=/^[a-z0-9_-]{1,64}$/i;
const percent=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=100;
function validHistologyPoints(points){
  if(!Array.isArray(points) || points.length>50) return false;
  for(const p of points){
    if(!p || typeof p!=='object' || Array.isArray(p)) return false;
    if(Object.keys(p).some(k=>!['id','name','aliases','x','y','extent'].includes(k))) return false;
    if(typeof p.id!=='string' || !p.id || p.id.length>64) return false;
    if(typeof p.name!=='string' || !p.name.trim() || p.name.length>120) return false;
    if(!Array.isArray(p.aliases) || p.aliases.length>20 || p.aliases.some(a=>typeof a!=='string' || !a.trim() || a.length>120)) return false;
    if(!percent(p.x) || !percent(p.y)) return false;
    if(p.extent!==undefined && p.extent!==null){
      if(!Array.isArray(p.extent) || p.extent.length!==2) return false;
      for(const seg of p.extent) if(!Array.isArray(seg) || seg.length!==2 || !seg.every(percent)) return false;
    }
  }
  return new Set(points.map(p=>p.id)).size===points.length;
}
const moduleIds=['1','2','3','4','5','6','7','credit-1','credit-2','stom-2','stom-3'];
const anatomyFields=['key','keyMeta','progress','favorites','comments','sessions','seen'];
const allowed=Object.fromEntries(moduleIds.map(id=>[id==='1'?'anatomy-colloquium-v1':'anatomy-colloquium-v1-'+id,anatomyFields]).concat(Object.entries({'histology-prototype-v1':['stats','favorites','imageStats'],'histology-structures-v1':['stats'],'histology-theory-v1':['stats'],'anatomy-practical-skills-1-v1':['favorites','stats','notes']})));
const rewardFields=['coins','rating','verified','achievements','cosmeticSpentApplied','appearanceReceipts','inventory'];
const legacyBoosts=['hint-train','hint-exam','double-train','double-exam'];
const sharedKey='anatomy-colloquium-rewards-shared-v1',sharedFields=['achievements','appearances','cosmeticSpent','walletSpent','appearance'];
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const anatomyKeys=moduleIds.map(id=>id==='1'?'anatomy-colloquium-v1':'anatomy-colloquium-v1-'+id);
function validSnapshot(x){
  if(!object(x)||(x.schema!==1&&x.schema!==2)||!object(x.records)||Object.keys(x).some(k=>k!=='schema'&&k!=='records'))return false;
  return Object.entries(x.records).every(([k,v])=>{
    if(!object(v))return false;
    if(k===sharedKey)return x.schema===2&&Object.keys(v).every(f=>sharedFields.includes(f));
    if(!Object.hasOwn(allowed,k))return false;
    return Object.keys(v).every(f=>{
      if(allowed[k].includes(f))return true;
      if(f!=='game'||x.schema!==2||!anatomyKeys.includes(k)||!object(v.game))return false;
      return Object.keys(v.game).every(g=>rewardFields.includes(g)&&(g!=='inventory'||(object(v.game.inventory)&&Object.keys(v.game.inventory).every(i=>legacyBoosts.includes(i)))));
    });
  });
}

// Лидерборд считается по jsonb-снимкам всех участников; кэшируем результат
// на 30 секунд (собственная карточка пользователя остаётся живой).
let leadersCache={at:0,rows:null};
async function cachedLeaders(db){
  const now=Date.now();
  if(leadersCache.rows&&now-leadersCache.at<30000)return leadersCache.rows;
  const rows=await db('rpc/medzo_leaderboard_top',{method:'POST',body:'{}'});leadersCache={at:now,rows};return rows;
}
// Просроченные сессии удаляем при логине, чтобы таблица не пухла
// (одна DELETE по индексу на medzo_study_sessions.expires_at).
async function purgeExpiredSessions(db){
  try{await db('medzo_study_sessions?expires_at=lt.'+new Date().toISOString(),{method:'DELETE'});}catch(_){/* не мешаем логину */}
}
// Активность по дням (medzo_activity_days): одна строка на аккаунт и день по
// Москве (UTC+3, без перехода на летнее время). Пишется при первой успешной
// синхронизации за день; повторные — ни одной записи (on conflict do nothing),
// а в пределах одного экземпляра функции — даже без запроса к базе.
const activityDay=(t=Date.now())=>new Date(t+3*3600000).toISOString().slice(0,10);
let activitySeen={day:'',ids:new Set()};
async function touchActivity(db,id){
  const day=activityDay();
  if(activitySeen.day!==day||activitySeen.ids.size>=100000)activitySeen={day,ids:new Set()};
  if(activitySeen.ids.has(id))return;
  // Без таблицы (миграция ещё не применена) синхронизация работает как раньше.
  try{await db('medzo_activity_days?on_conflict=user_id,day',{method:'POST',headers:{Prefer:'resolution=ignore-duplicates,return=representation'},body:JSON.stringify({user_id:id,day})});activitySeen.ids.add(id);}
  catch(_){/* не мешаем синхронизации */}
}
// Общие для medzo-study-sync и medzo-credentials действия с сессией пользователя.
async function accountActions(body,id,db,env,reply){
  const pathId=encodeURIComponent(id);
  if(body.action==='get'){
    const rows=await db('medzo_study_sync?user_id=eq.'+pathId+'&select=revision,snapshot,updated_at');
    return reply(200,rows.length?{revision:rows[0].revision,snapshot:rows[0].snapshot,updatedAt:rows[0].updated_at}:{revision:0,snapshot:{schema:1,records:{}}});
  }
  if(body.action==='put'){
    if(!Number.isSafeInteger(body.revision)||body.revision<0||!validSnapshot(body.snapshot)||enc.encode(JSON.stringify(body.snapshot)).length>1040000)return reply(400,{error:'invalid_snapshot'});
    const result=await db('rpc/medzo_study_sync_put',{method:'POST',body:JSON.stringify({p_user_id:id,p_expected:body.revision,p_snapshot:body.snapshot})});
    if(!result.conflict)await touchActivity(db,id);
    return reply(result.conflict?409:200,result);
  }
  if(body.action==='photo-get'){const rows=await db('medzo_profile_photos?user_id=eq.'+pathId+'&select=jpeg_base64');return reply(200,{photo:rows.length?rows[0].jpeg_base64:null});}
  if(body.action==='photo-put'){
    if(!validPhoto(body.photo))return reply(400,{error:'invalid_photo'});
    await db('medzo_profile_photos?on_conflict=user_id',{method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=representation'},body:JSON.stringify({user_id:id,jpeg_base64:body.photo,updated_at:new Date().toISOString()})});
    return reply(200,{ok:true});
  }
  if(body.action==='photo-delete'){await db('medzo_profile_photos?user_id=eq.'+pathId,{method:'DELETE',headers:{Prefer:'return=representation'}});return reply(200,{ok:true});}
  if(body.action==='leaderboard-get'){
    const leaders=await cachedLeaders(db),own=await db('medzo_leaderboard_members?user_id=eq.'+pathId+'&select=display_name,show_photo');
    return reply(200,{leaders,member:own.length?{name:own[0].display_name,showPhoto:own[0].show_photo}:null});
  }
  if(body.action==='leaderboard-join'){
    if(typeof body.name!=='string'||typeof body.showPhoto!=='boolean')return reply(400,{error:'invalid_profile'});
    const name=body.name.trim().normalize('NFC');
    if(!name||name.length>48||/[\u0000-\u001f\u007f]/.test(name))return reply(400,{error:'invalid_profile'});
    await db('medzo_leaderboard_members?on_conflict=user_id',{method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=representation'},body:JSON.stringify({user_id:id,display_name:name,show_photo:body.showPhoto})});
    leadersCache={at:0,rows:null};
    return reply(200,{ok:true});
  }
  if(body.action==='leaderboard-leave'){await db('medzo_leaderboard_members?user_id=eq.'+pathId,{method:'DELETE',headers:{Prefer:'return=representation'}});leadersCache={at:0,rows:null};return reply(200,{ok:true});}
  if(body.action==='dev-stats'){
    if(!isDev(id,env))return reply(403,{error:'forbidden'});
    const overview=await db('rpc/medzo_dev_overview',{method:'POST',body:'{}'}),leaders=await cachedLeaders(db);
    let allRatings=null;try{allRatings=await db('rpc/medzo_dev_all_ratings',{method:'POST',body:'{}'});}catch(_){allRatings=null;}
    return reply(200,{overview,leaders,allRatings,now:new Date().toISOString(),devId:id});
  }
  if(body.action==='dev-activity'){
    // Ряд за 30 дней: сколько аккаунтов синхронизировали прогресс в каждый день.
    if(!isDev(id,env))return reply(403,{error:'forbidden'});
    const rows=await db('rpc/medzo_dev_activity_days',{method:'POST',body:JSON.stringify({p_days:30})});
    const days=(Array.isArray(rows)?rows:[]).filter(r=>r&&/^\d{4}-\d{2}-\d{2}$/.test(String(r.day))).map(r=>({day:String(r.day),active:Math.max(0,Number(r.active)||0)}));
    // Дни каждого человека — для списка «Активность по дням»; до миграции
    // medzo_activity_users поле null, ряд при этом работает.
    let users=null;
    try{
      const list=await db('rpc/medzo_dev_activity_users',{method:'POST',body:JSON.stringify({p_days:30})});
      users=(Array.isArray(list)?list:[]).filter(r=>r&&/^u_[0-9a-f]{10}$/.test(String(r.account_ref))&&Array.isArray(r.days)).map(r=>({account_ref:r.account_ref,days:r.days.map(String).filter(d=>/^\d{4}-\d{2}-\d{2}$/.test(d))}));
    }catch(_){users=null;}
    return reply(200,{days,users,timezone:'Europe/Moscow'});
  }
  return null;
}
/* API для medzo-credentials (сборка bundle.js) и тестов. */
const MedzoSyncApi={hmac,b64u,unb64,sha256Hex,signObject,verifyObject,verifySession,requireLiveSession,sessionPath,sessionKeys,SESSION_PURPOSE,readBody,readJson,errorResponse,HttpError,isDev,clientKey,clientIp,parseIp,corsHeaders,validSnapshot,validPhoto,accountActions,MEDZO_SITE};
function createHandler(env,fetchFn=fetch){return async function(req){
  const origin=req.headers.get('origin');const cors=corsHeaders(origin,'content-type, authorization, apikey, x-client-info');
  const response=(status,body)=>new Response(JSON.stringify(body),{status,headers:{...cors,'Content-Type':'application/json','Cache-Control':'no-store'}});
  if(req.method==='OPTIONS')return origin===SITE?new Response(null,{status:204,headers:cors}):new Response(null,{status:403});
  if(req.method!=='POST'||(origin&&origin!==SITE))return response(403,{error:'forbidden'});
  const bot=env.get('TELEGRAM_BOT_TOKEN')||'',match=/^([1-9][0-9]{2,19}):[^\s]+$/.exec(bot);if(!match)return response(503,{error:'not_configured'});
  const secret=env.get('SUPABASE_SERVICE_ROLE_KEY')||'',base=env.get('SUPABASE_URL')||'';if(!secret||!base)return response(503,{error:'not_configured'});
  const now=Math.floor(Date.now()/1000);
  const db=async(path,options={})=>{const r=await fetchFn(base+'/rest/v1/'+path,{...options,headers:{apikey:secret,Authorization:'Bearer '+secret,'Content-Type':'application/json',...(options.headers||{})}});if(!r.ok)throw new Error('database');return r.json();};
  try{
    const {body}=await readJson(req,1100000);
    if(!object(body)||typeof body.action!=='string')return response(400,{error:'invalid_action'});
    if(body.action==='config')return response(200,{botId:match[1]});
    const keys=await sessionKeys(env,SESSION_PURPOSE.telegram);
    if(body.action==='challenge'){const random=crypto.getRandomValues(new Uint8Array(24));const nonce=await signObject({kind:'challenge',exp:now+120,random:b64u(random)},keys.sign);return response(200,{nonce});}
    if(body.action==='histology-get'){
      // Публично: все видят актуальные правки меток, даже без логина
      try{return response(200,{overrides:await db('rpc/medzo_histology_get_overrides',{method:'POST',body:'{}'})});}
      catch(_){return response(200,{overrides:{}});}
    }
    if(body.action==='login'){
      let id;
      if(body.widgetData) id=await verifyWidgetData(body.widgetData, bot, now);
      else if(body.initData)id=await verifyInitData(body.initData,bot,now);
      else{const challenge=await verifyObject(body.nonce,keys.verify,'challenge',now);id=await verifyOidc(body.idToken,body.nonce,match[1],fetchFn,now);const digest=await sha256Hex(body.nonce);const claimed=await db('rpc/medzo_study_claim_nonce',{method:'POST',body:JSON.stringify({p_hash:digest,p_expires:challenge.exp})});if(claimed!==true)throw new Error('nonce_used');}
      const sid=b64u(crypto.getRandomValues(new Uint8Array(32))),expiresAt=now+90*86400;
      await db('medzo_study_sessions',{method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify({session_hash:await sha256Hex(sid),user_id:id,expires_at:new Date(expiresAt*1000).toISOString()})});
      await purgeExpiredSessions(db);
      return response(200,{session:await signObject({kind:'session',id,sid,exp:expiresAt},keys.sign),userId:id,expiresAt,...(isDev(id,env)?{dev:true}:{})});
    }
    const auth=req.headers.get('authorization')||'';if(!auth.startsWith('Bearer '))return response(401,{error:'unauthorized'});
    const session=await verifySession(auth.slice(7),env,now,{types:['telegram'],legacyWithoutSid:true});const id=session.id;
    if(body.action==='logout'){if(session.sid)await db(sessionPath(session),{method:'DELETE',headers:{Prefer:'return=representation'}});return response(200,{ok:true});}
    await requireLiveSession(db,session);
    if(body.action==='account-delete'){
      // Удаляет все облачные данные аккаунта и все его сессии. Локальные данные не трогаются.
      await db('rpc/medzo_delete_account_data',{method:'POST',body:JSON.stringify({p_user_id:id})});
      leadersCache={at:0,rows:null};
      return response(200,{ok:true});
    }
    if(body.action==='histology-put'){
      if(!isDev(id, env)) return response(403,{error:'forbidden'});
      const slideId=typeof body.slideId==='string'? body.slideId.trim(): '';
      if(!SLIDE_ID.test(slideId)) return response(400,{error:'invalid_slide'});
      if(!validHistologyPoints(body.points)) return response(400,{error:'invalid_points'});
      await db('medzo_histology_overrides?on_conflict=slide_id',{method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=representation'},body:JSON.stringify({slide_id:slideId, points:body.points, updated_at:new Date().toISOString(), updated_by:id})});
      return response(200,{ok:true});
    }
    if(body.action==='histology-delete'){
      if(!isDev(id, env)) return response(403,{error:'forbidden'});
      const slideId=typeof body.slideId==='string'? body.slideId.trim(): '';
      if(!SLIDE_ID.test(slideId)) return response(400,{error:'invalid_slide'});
      await db('medzo_histology_overrides?slide_id=eq.'+encodeURIComponent(slideId),{method:'DELETE',headers:{Prefer:'return=representation'}});
      return response(200,{ok:true});
    }
    const handled=await accountActions(body,id,db,env,response);
    return handled||response(400,{error:'invalid_action'});
  }catch(error){return errorResponse(error,response);}
};}
if(typeof Deno!=='undefined')Deno.serve(createHandler(Deno.env));
if(typeof module!=='undefined'&&module.exports)module.exports={...MedzoSyncApi,verifyInitData,verifyOidc,verifyWidgetData,validHistologyPoints,createHandler};
