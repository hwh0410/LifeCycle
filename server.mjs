import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { timingSafeEqual, createHash } from 'node:crypto';
import webpush from 'web-push';

const env=process.env;
const configured=Boolean(env.VAPID_PUBLIC_KEY&&env.VAPID_PRIVATE_KEY&&env.VAPID_SUBJECT&&env.TEST_ACCESS_TOKEN?.length>=24);
if(configured) webpush.setVapidDetails(env.VAPID_SUBJECT,env.VAPID_PUBLIC_KEY,env.VAPID_PRIVATE_KEY);
const files={'/':'index.html','/index.html':'index.html','/style.css':'style.css','/app.mjs':'app.mjs','/cycles.mjs':'cycles.mjs','/sw.js':'sw.js','/manifest.webmanifest':'manifest.webmanifest','/icon-192.png':'icon-192.png','/icon-512.png':'icon-512.png','/apple-touch-icon.png':'apple-touch-icon.png'};
const types={html:'text/html; charset=utf-8',css:'text/css; charset=utf-8',mjs:'text/javascript; charset=utf-8',js:'text/javascript; charset=utf-8',webmanifest:'application/manifest+json',png:'image/png'};
const hash=v=>createHash('sha256').update(v).digest();
const auth=v=>configured&&typeof v==='string'&&timingSafeEqual(hash(v),hash(env.TEST_ACCESS_TOKEN));
let windowStart=Date.now(), attempts=0;
function json(res,code,data){res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data));}
async function body(req){let result='';for await(const chunk of req){result+=chunk;if(Buffer.byteLength(result)>10000)throw Error('size');}return JSON.parse(result);}
export function validSubscription(sub){
  try{
    const u=new URL(sub.endpoint);
    const host=u.hostname;
    const permitted=host==='web.push.apple.com'||host.endsWith('.push.apple.com')||host==='fcm.googleapis.com'||host==='updates.push.services.mozilla.com'||host==='push.services.mozilla.com';
    return u.protocol==='https:'&&(!u.port||u.port==='443')&&!u.username&&!u.password&&!u.hash&&permitted&&/^[\w-]{87}$/.test(sub.keys.p256dh)&&/^[\w-]{22}$/.test(sub.keys.auth);
  }catch{return false;}
}
const server=http.createServer(async(req,res)=>{
  res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Frame-Options','DENY');
  res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");
  const path=new URL(req.url,'http://localhost').pathname;
  if(req.method==='GET'&&path==='/healthz')return json(res,200,{ok:true,version:'0.1.0',pushConfigured:configured});
  if(req.method==='GET'&&path==='/api/push/config')return json(res,200,{configured,publicKey:configured?env.VAPID_PUBLIC_KEY:null});
  if(req.method==='POST'&&path==='/api/push/test'){
    if(!configured)return json(res,503,{error:'推播尚未設定'});
    if(!auth((req.headers.authorization||'').replace(/^Bearer /,'')))return json(res,401,{error:'測試通行碼不正確'});
    if(Date.now()-windowStart>=60000){windowStart=Date.now();attempts=0;}
    if(++attempts>5)return json(res,429,{error:'測試過於頻繁，請稍後再試'});
    let sub;try{sub=(await body(req)).subscription;}catch{return json(res,400,{error:'資料格式錯誤'});}
    if(!validSubscription(sub))return json(res,400,{error:'不支援的推播訂閱'});
    try{
      const result=await webpush.sendNotification(sub,JSON.stringify({title:'LifeCycle 測試成功',body:'這是一則真正由伺服器發送的測試通知。',tag:'lifecycle-test'}),{TTL:120,urgency:'high',timeout:10000});
      return json(res,200,{accepted:true,status:result.statusCode});
    }catch(error){return json(res,502,{error:'推播服務未接受請求',status:error.statusCode||null});}
  }
  if(req.method!=='GET'||!files[path])return json(res,404,{error:'Not found'});
  try{const name=files[path];const data=await readFile(new URL('./public/'+name,import.meta.url));res.writeHead(200,{'Content-Type':types[name.split('.').pop()],'Cache-Control':'no-cache'});res.end(data);}catch{json(res,500,{error:'Asset unavailable'});}
});
if(process.env.NODE_ENV!=='test')server.listen(Number(env.PORT||8080),'0.0.0.0',()=>console.log('LifeCycle ready; push configured:',configured));
