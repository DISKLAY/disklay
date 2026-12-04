/* Standalone entry point for password accounts. Build with `npm run build:functions`. */
(function(root){
'use strict';
const ACCOUNT_ID=/^p_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
function create({Core,Database,GoTrue,PasswordSession,CredentialHandler,Sync},env,fetchFn=fetch){
 return async function(req){
  const origin=req.headers.get('origin'),cors=Sync.corsHeaders(origin,'content-type, authorization');
  const reply=(status,body)=>new Response(JSON.stringify(body),{status,headers:{...cors,'Content-Type':'application/json','Cache-Control':'no-store'}});
  const bot=env.get('TELEGRAM_BOT_TOKEN')||'',secret=env.get('SUPABASE_SERVICE_ROLE_KEY')||'',base=env.get('SUPABASE_URL')||'';
  if(!/^\d+:[^\s]+$/.test(bot)||!secret||!base)return reply(503,{error:'not_configured'});
  const keys=await Sync.sessionKeys(env,Sync.SESSION_PURPOSE.password);
  const db=async(path,opts={})=>{const res=await fetchFn(base+'/rest/v1/'+path,{...opts,headers:{apikey:secret,Authorization:'Bearer '+secret,'Content-Type':'application/json',...(opts.headers||{})}});if(!res.ok)throw Error('database');return res.json();};
  const {accounts,limiter}=Database.create({base,serviceKey:secret,fetchFn});
  const provider=GoTrue.create({base,serviceKey:secret,fetchFn});
  const service=Core.create({accounts,limiter,provider});
  const issueSession=PasswordSession.create({persist:async row=>{await db('medzo_study_sessions',{method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify(row)});},sign:data=>Sync.signObject(data,keys.sign)});
  const credentials=()=>CredentialHandler.create({service,issueSession,clientKey:Sync.clientKey});
  // Registration and login are unauthenticated; all other operations require a session.
  if(req.method==='OPTIONS')return credentials()(req);
  if(req.method!=='POST'||(origin&&origin!==Sync.MEDZO_SITE))return reply(403,{error:'forbidden'});
  try{
   const {raw,body}=await Sync.readJson(req,1100000);
   if(!body||typeof body!=='object'||Array.isArray(body))return reply(400,{error:'invalid_input'});
   if(['register','login'].includes(body.action)){
    if(new TextEncoder().encode(raw).length>2048)return reply(413,{error:'too_large'});
    return credentials()(new Request(req.url,{method:'POST',headers:req.headers,body:raw}));
   }
   const bearer=req.headers.get('authorization')||'';if(!bearer.startsWith('Bearer '))return reply(401,{error:'unauthorized'});
   const session=await Sync.verifySession(bearer.slice(7),env,Math.floor(Date.now()/1000),{types:['password']});
   const id=session.id;if(!ACCOUNT_ID.test(id))throw new Sync.HttpError(401,'request_failed');
   if(body.action==='logout'){await db(Sync.sessionPath(session),{method:'DELETE',headers:{Prefer:'return=representation'}});return reply(200,{ok:true});}
   await Sync.requireLiveSession(db,session);
   if(body.action==='account-get'){const rows=await db('medzo_password_accounts?account_id=eq.'+encodeURIComponent(id.slice(2))+'&state=eq.active&select=username,display_name');if(rows.length!==1)throw Error('account');return reply(200,{username:rows[0].username,displayName:rows[0].display_name});}
   if(body.action==='account-delete'){
    // Сначала удаляем пользователя Supabase Auth: при сбое ничего не удалено
    // и запрос можно повторить. Затем — данные, аккаунт и все сессии.
    const providerId=await accounts.providerFor(id.slice(2));
    if(providerId)await provider.remove(providerId);
    await db('rpc/medzo_delete_account_data',{method:'POST',body:JSON.stringify({p_user_id:id})});
    return reply(200,{ok:true});
   }
   const handled=await Sync.accountActions(body,id,db,env,reply);
   return handled||reply(400,{error:'invalid_action'});
  }catch(e){
   if(e&&(e.message==='provider_unavailable'||e.message==='database_unavailable'))return reply(503,{error:'unavailable'});
   return Sync.errorResponse(e,reply);
  }
 };
}
const api={create};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.MedzoPasswordEndpoint=api;
})(typeof window!=='undefined'?window:globalThis);
