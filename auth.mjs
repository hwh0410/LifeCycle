import {createHmac,createHash,randomBytes,timingSafeEqual} from 'node:crypto';
const enc=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
const hash=v=>createHash('sha256').update(v).digest('base64url');
const rand=()=>randomBytes(32).toString('base64url');
const signed=(data,key,purpose)=>{const p=enc(data);return p+'.'+createHmac('sha256',key).update(purpose+':'+p).digest('base64url');};
function unpack(value,key,purpose,now=Date.now()){
 try{const [p,s,...rest]=value.split('.');if(rest.length||!p||!s)return null;
 const sig=createHmac('sha256',key).update(purpose+':'+p).digest();
 const got=Buffer.from(s,'base64url');if(got.length!==sig.length||!timingSafeEqual(got,sig))return null;
 const data=JSON.parse(Buffer.from(p,'base64url'));return Number.isFinite(data.exp)&&data.exp>now?data:null;}catch{return null;}
}
export function googleConfig(env=process.env){
 const enabled=env.GOOGLE_LOGIN_ENABLED==='true';
 const allowed=new Set((env.GOOGLE_ALLOWED_EMAILS||'').split(',').map(v=>v.trim().toLowerCase()).filter(Boolean));
 const clientId=env.GOOGLE_OAUTH_CLIENT_ID||'',secret=env.GOOGLE_OAUTH_CLIENT_SECRET||'';
 const multi=env.MULTI_USER_ENABLED==='true',admin=(env.GOOGLE_ADMIN_EMAIL||'').trim().toLowerCase();
 return {enabled:enabled||multi,multi,admin,ready:enabled&&!!clientId&&secret.length>=16&&(multi?Boolean(admin):allowed.size>0),allowed,clientId,secret,redirect:'https://lifecycle-pwa.onrender.com/auth/google/callback'};
}
export const cookieValue=(req,name)=>(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(name+'='))?.slice(name.length+1)||'';
export const loginCookie='__Host-lc_google',stateCookie='__Host-lc_oauth';
export const cookie=(name,value,seconds)=>name+'='+value+'; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age='+seconds;
const allowed=(c,email)=>typeof email==='string'&&email.length<=254&&(c.multi?/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email):c.allowed.has(email.trim().toLowerCase()));
export function makeSession(c,profile,now=Date.now()){
 if(!c.ready||profile.email_verified!==true||!allowed(c,profile.email)||typeof profile.sub!=='string'||!profile.sub)throw Error('account denied');
 return signed({email:profile.email.toLowerCase(),sub:profile.sub,aud:c.clientId,exp:now+30*86400000},c.secret,c.multi?'google-multi-session':'google-session');
}
export function googleSession(c,value,now=Date.now()){
 if(!c.ready)return null;
 const d=unpack(value,c.secret,c.multi?'google-multi-session':'google-session',now);
 return d&&d.aud===c.clientId&&allowed(c,d.email)&&typeof d.sub==='string'&&d.exp<=now+30*86400000?d:null;
}
export function startGoogle(c,now=Date.now()){
 if(!c.ready)throw Error('not configured');
 const state=rand(),verifier=rand();
 const value=signed({state,verifier,exp:now+600000},c.secret,'google-state');
 const u=new URL('https://accounts.google.com/o/oauth2/v2/auth');
 u.search=new URLSearchParams({client_id:c.clientId,redirect_uri:c.redirect,response_type:'code',scope:'openid email',state,code_challenge:hash(verifier),code_challenge_method:'S256',access_type:'online',prompt:'select_account'});
 return {url:u.href,value};
}
export async function finishGoogle(c,value,params,fetcher=fetch,now=Date.now()){
 if(!c.ready)throw Error('not configured');
 const state=unpack(value,c.secret,'google-state',now);
 if(!state||params.get('state')!==state.state||!params.get('code')||params.has('error'))throw Error('invalid state');
 const resp=await fetcher('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({code:params.get('code'),client_id:c.clientId,client_secret:c.secret,redirect_uri:c.redirect,grant_type:'authorization_code',code_verifier:state.verifier}),signal:AbortSignal.timeout(15000)});
 if(!resp.ok)throw Error('token exchange failed');
 const t=await resp.json();if(typeof t.access_token!=='string'||!t.access_token)throw Error('missing token');
 const info=await fetcher('https://openidconnect.googleapis.com/v1/userinfo',{headers:{Authorization:'Bearer '+t.access_token},signal:AbortSignal.timeout(15000)});
 if(!info.ok)throw Error('userinfo failed');
 return makeSession(c,await info.json(),now);
}
