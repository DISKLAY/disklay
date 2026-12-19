/* Telegram webhook and explicit, temporary-secret installation. */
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
const WELCOME = `🩺 <b>Medzo</b> — бесплатный помощник для подготовки по анатомии и гистологии.

Всё в одном месте: тренировка по ключу, теория, атлас, отзывы о преподавателях и статистика. Сервис полностью бесплатный, без подписок и рекламы.

<b>Анатомия · 11 баз вопросов</b>
• <b>Тренировка</b> по темам: мгновенная проверка по ключу, работа над ошибками, статистика.
• <b>Пробный экзамен</b> первого коллоквиума — 20 вопросов за 20 минут.
• <b>Теория</b> первого коллоквиума: 72 темы, поиск по тексту, страницы оригинала.
• <b>Практические навыки</b> — 330 пунктов с подсказками и самооценкой.
• <b>Отзывы о преподавателях</b> — 783 отзыва по 33 дисциплинам, дословно из таблицы студентов.

<b>Гистология</b>
• <b>Препараты</b>: тренажёр на 73 позиции и 201 изображение, выбор или ввод названия.
• <b>Атлас</b>: 12 тематических разделов, теория и снимки с разбором.
• <b>Структуры</b>: 545 заданий на снимках — найти метку или назвать структуру.
• <b>Тесты по теории</b>: 226 вопросов с объяснениями.

<b>Везде</b>
• Избранное и личные заметки к вопросам.
• Ошибки и статистика отдельно по каждой базе.
• Свой ключ ответов: правки, импорт и экспорт.
• Награды и оформления за учёбу.
• Офлайн: сайт устанавливается на телефон как приложение.

<b>Синхронизация</b>
Меню → Профиль → вход через Telegram. Прогресс, заметки, кошелёк, награды и оформления переходят между устройствами. Настройки и незавершённые тренировки остаются на устройстве. Если данные расходятся, приложение предложит выбрать версию.

<b>С чего начать</b>
Нажмите «Открыть Medzo» и выберите предмет в меню. Быстрый переход — кнопками ниже.

Материалы помогают учиться, но не заменяют учебники и требования преподавателей. Вопросы и идеи: @D1sklay.`;
const SITE='https://disklay.github.io/disklay/';
// Кнопки ведут прямо в разделы: hash-роутер приложения понимает #/route.
const KEYBOARD=[
  [{text:'Открыть Medzo',web_app:{url:SITE}}],
  [{text:'Тренировка',web_app:{url:SITE+'#/tests'}},{text:'Гистология',web_app:{url:SITE+'#/histology'}}],
  [{text:'Отзывы о преподавателях',web_app:{url:SITE+'#/teachers'}}]
];
async function webhookSecret(bot) {
  const key=await crypto.subtle.importKey('raw',enc.encode(bot),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const bytes=new Uint8Array(await crypto.subtle.sign('HMAC',key,enc.encode('medzo-bot/webhook-secret/v1')));
  return Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('');
}
function createHandler(env,fetchFn=fetch) { return async request=>{
  const origin=request.headers.get('origin');
  const cors=origin==='https://supabase.com'?{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'authorization, content-type, apikey, x-client-info, x-medzo-install-key','Vary':'Origin'}:{};
  const respond=(status,body)=>new Response(JSON.stringify(body),{status,headers:{...cors,'Content-Type':'application/json','Cache-Control':'no-store'}});
  if(request.method==='OPTIONS')return origin==='https://supabase.com'?new Response(null,{status:204,headers:cors}):respond(403,{error:'forbidden'});
  if(request.method!=='POST')return respond(405,{error:'method'});
  const bot=env.get('TELEGRAM_BOT_TOKEN')||'',service=env.get('SUPABASE_SERVICE_ROLE_KEY')||'',base=env.get('SUPABASE_URL')||'';
  if(!bot||!service||!base)return respond(503,{error:'not_configured'});
  async function telegram(method,data) {const r=await fetchFn('https://api.telegram.org/bot'+bot+'/'+method,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});if(!r.ok)throw Error('telegram');const result=await r.json();if(!result.ok)throw Error('telegram');return result.result;}
  try {
    const {body:data}=await readJson(request,65536);
    if(data.action==='install') {
      const installKey=env.get('MEDZO_BOT_INSTALL_KEY')||'';
      if(installKey.length<32 || !equalText(request.headers.get('x-medzo-install-key')||'',installKey))return respond(401,{error:'unauthorized'});
      const url=base+'/functions/v1/medzo-bot',current=await telegram('getWebhookInfo',{});
      if(current.url && current.url!==url)return respond(409,{error:'existing_webhook'});
      await telegram('setWebhook',{url,secret_token:await webhookSecret(bot),allowed_updates:['message'],drop_pending_updates:false});
      return respond(200,{ok:true});
    }
    if(!equalText(request.headers.get('x-telegram-bot-api-secret-token')||'',await webhookSecret(bot)))return respond(401,{error:'unauthorized'});
    const message=data.message;
    if(message && message.chat && message.chat.type==='private' && Number.isSafeInteger(message.chat.id) && typeof message.text==='string' && /^\/(?:start|help)(?:@[A-Za-z0-9_]+)?(?:\s|$)/i.test(message.text)) {
      await telegram('sendMessage',{chat_id:message.chat.id,text:WELCOME,parse_mode:'HTML',link_preview_options:{is_disabled:true},reply_markup:{inline_keyboard:KEYBOARD}});
    }
    return respond(200,{ok:true});
  } catch (error) {return error instanceof HttpError?respond(error.status,{error:error.code}):respond(502,{error:'request_failed'});}
};}
if(typeof Deno!=='undefined')Deno.serve(createHandler(Deno.env));
if(typeof module!=='undefined'&&module.exports)module.exports={createHandler,webhookSecret,WELCOME,KEYBOARD};
