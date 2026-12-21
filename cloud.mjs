import {createSign,randomUUID,createHash,createHmac,timingSafeEqual,createPublicKey,verify} from 'node:crypto';
import {daysUntil} from './public/cycles.mjs';

const env=process.env;
export const cloudConfigured=()=>Boolean(env.GOOGLE_SHEET_ID&&env.GOOGLE_SERVICE_ACCOUNT_JSON&&env.TEST_ACCESS_TOKEN?.length>=24&&env.VAPID_PRIVATE_KEY);
const b64=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
let accessToken=null,expires=0;
async function oauth(){
 if(accessToken&&Date.now()<expires-60000)return accessToken;
 let key;try{key=JSON.parse(env.GOOGLE_SERVICE_ACCOUNT_JSON);}catch{throw Error('服務帳戶 JSON 格式錯誤');}
 if(key.type!=='service_account'||!key.client_email||!key.private_key)throw Error('需要 Google 服務帳戶金鑰');
 const now=Math.floor(Date.now()/1000),unsigned=b64({alg:'RS256',typ:'JWT'})+'.'+b64({iss:key.client_email,scope:'https://www.googleapis.com/auth/spreadsheets',aud:'https://oauth2.googleapis.com/token',iat:now,exp:now+3600});
 const assertion=unsigned+'.'+createSign('RSA-SHA256').update(unsigned).sign(key.private_key,'base64url');
 const r=await fetch('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion}),signal:AbortSignal.timeout(20000)});
 if(!r.ok)throw Error('Google 服務帳戶驗證失敗（HTTP '+r.status+'）');
 const d=await r.json();accessToken=d.access_token;expires=Date.now()+d.expires_in*1000;return accessToken;
}
async function api(suffix,method='GET',body){
 const token=await oauth();
 const base='https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(env.GOOGLE_SHEET_ID);
 const r=await fetch(base+suffix,{method,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(25000)});
 if(!r.ok)throw Object.assign(Error('Google Sheets 無法存取（HTTP '+r.status+'），請確認 Sheets API、試算表 ID 與編輯權限。'),{httpStatus:r.status});return r.json();
}
export const OWNER_TAB='LifeCycleState';
const HEADER=['type','id','label','data_json'];
const empty=()=>({revision:'initial',tasks:[],history:[],subscriptions:[],logs:[],shortcut:null,_rows:1});
const initialized=new Set();
export function validTab(tab){return tab===OWNER_TAB||tab==='LifeCycleUsers'||/^LC_[a-f0-9]{32}$/.test(tab);}
export async function ensureTab(tab,columns=4,rows=10000){
 if(!validTab(tab))throw Error('資料表名稱不正確');
 if(initialized.has(tab))return;
 const meta=await api('?fields=sheets.properties');
 if(!meta.sheets.some(s=>s.properties.title===tab)){
  await api(':batchUpdate','POST',{requests:[{addSheet:{properties:{title:tab,gridProperties:{rowCount:rows,columnCount:columns,frozenRowCount:1}}}}]});
 }
 initialized.add(tab);
}
export async function readTable(tab,columns=4,rows=10000){
 await ensureTab(tab,columns,rows);
 const last=String.fromCharCode(64+columns);
 try{const r=await api('/values/'+encodeURIComponent(tab+'!A1:'+last+rows));return r.values||[];}catch(e){initialized.delete(tab);throw e;}
}
export async function writeTable(tab,rows){
 if(!validTab(tab))throw Error('資料表名稱不正確');
 await api('/values/'+encodeURIComponent(tab+'!A1')+'?valueInputOption=RAW','PUT',{values:rows});
}
export function decodeRows(rows){
 if(!rows?.length||!rows[0]?.length)return empty();
 if(HEADER.some((v,i)=>rows[0][i]!==v))throw Error('資料表格式非 LifeCycle，為避免覆蓋已停止');
 const s=empty();s._rows=rows.length;
 for(const r of rows.slice(1)){if(!r[0])continue;const item=JSON.parse(r[3]);
  if(r[0]==='revision')s.revision=item;
  else if(r[0]==='shortcut'){if(s.shortcut||!item||!(/^[a-f0-9]{64}$/).test(item.hash)||!Number.isSafeInteger(item.expires))throw Error('捷徑授權資料格式不正確');s.shortcut=item;}
  else if(['tasks','history','subscriptions','logs'].includes(r[0]))s[r[0]].push(item);
  else throw Error('未知資料類型，停止覆寫');
 }
 return s;
}
export function encodeRows(s){
 const rows=[HEADER,['revision','current','資料版本',JSON.stringify(s.revision)]];
 for(const type of ['tasks','history','subscriptions','logs'])for(const [i,item] of s[type].entries()){
  rows.push([type,String(item.id||item.key||i),type==='tasks'?item.name:type==='history'?item.name:type==='logs'?item.status:'推播裝置',JSON.stringify(item)]);
 }
 if(s.shortcut)rows.push(['shortcut','key','iPhone 捷徑授權（雜湊）',JSON.stringify(s.shortcut)]);
 if(rows.length>10000)throw Error('資料超過工作表容量');
 while(rows.length<s._rows) rows.push(['','','','']);
 return rows;
}
export async function loadState(tab=OWNER_TAB){return decodeRows(await readTable(tab));}
export async function saveState(s,tab=OWNER_TAB){const rows=encodeRows(s);await writeTable(tab,rows);s._rows=rows.length;}
let queue=Promise.resolve();
export function exclusive(fn){const result=queue.then(fn);queue=result.catch(()=>{});return result;}
export const deviceId=endpoint=>createHash('sha256').update(endpoint).digest('hex');
const validDate=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&(()=>{try{daysUntil(s,s);return true;}catch{return false;}})();
export function validateData(d){
 if(!Array.isArray(d?.tasks)||d.tasks.length>500||!Array.isArray(d.history)||d.history.length>5000)throw Error('任務或紀錄格式不正確');
 const ids=new Set();
 const tasks=d.tasks.map(t=>{
  if(typeof t.id!=='string'||t.id.length>100||!t.id||ids.has(t.id)||typeof t.name!=='string'||!t.name.trim()||t.name.length>80||!['vehicle','home','personal','other'].includes(t.category)||!Number.isInteger(t.interval)||t.interval<1||t.interval>3650||!['day','week','month','year'].includes(t.unit)||!['fixed','completion'].includes(t.mode)||!validDate(t.due)||!Number.isInteger(t.anchorDay)||t.anchorDay<1||t.anchorDay>31)throw Error('任務資料不正確');ids.add(t.id);
  return {id:t.id,name:t.name,category:t.category,interval:t.interval,unit:t.unit,mode:t.mode,due:t.due,anchorDay:t.anchorDay};
 });
 const history=d.history.map(h=>{if(typeof h.name!=='string'||h.name.length>80||![h.completed,h.due,h.next].every(validDate))throw Error('歷史資料不正確');return {name:h.name,completed:h.completed,due:h.due,next:h.next};});
 return {tasks,history};
}
export function publicState(s){return {revision:s.revision,tasks:s.tasks,history:s.history,deviceCount:s.subscriptions.length};}
export function replaceData(s,d){Object.assign(s,validateData(d),{revision:randomUUID()});return s;}
export function sessionToken(secret){const p=Buffer.from(String(Date.now()+30*86400000)).toString('base64url');return p+'.'+createHmac('sha256',secret).update('session:'+p).digest('base64url');}
export function verifySession(value,secret){try{const [p,sig,...rest]=value.split('.');if(rest.length||Number(Buffer.from(p,'base64url').toString())<Date.now()||Number(Buffer.from(p,'base64url').toString())>Date.now()+31*86400000)return false;const expected=createHmac('sha256',secret).update('session:'+p).digest();const found=Buffer.from(sig,'base64url');return expected.length===found.length&&timingSafeEqual(expected,found);}catch{return false;}}
export function taipeiClock(now=new Date()){const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(now).map(p=>[p.type,p.value]));return {date:parts.year+'-'+parts.month+'-'+parts.day,minute:Number(parts.hour)*60+Number(parts.minute)};}
export function planNotifications(s,now=new Date(),ignoreWindow=false){
 const {date,minute}=taipeiClock(now);
 if(!ignoreWindow&&(minute<420||minute>=720))return {date,reason:'outside-window',due:[],devices:[]};
 const due=s.tasks.filter(t=>t.due<=date).sort((a,b)=>a.due.localeCompare(b.due));
 const devices=due.length?s.subscriptions.filter(d=>!s.logs.some(l=>l.key===date+':'+d.id&&['accepted','sending','unknown'].includes(l.status))):[];
 return {date,due,devices,reason:due.length?(devices.length?'due':'no-unsent-device'):'no-due'};
}
export function payloadFor(plan){const names=plan.due.slice(0,3).map(t=>t.name).join('、');return {title:'LifeCycle｜今日 '+plan.due.length+' 項待辦',body:names+(plan.due.length>3?' 等 '+plan.due.length+' 項':''),tag:'lifecycle-'+plan.date};}
export async function runReminder({read=loadState,write=saveState,send,dryRun=false,now=new Date()}){
 const s=await read(),plan=planNotifications(s,now,dryRun);
 if(dryRun||!plan.devices.length)return {dryRun,reason:plan.reason,due:plan.due.length,devices:plan.devices.length,accepted:0};
 // Keep recent logs only, without erasing any current-date deduplication record.
 s.logs=s.logs.filter(l=>l.date>=new Date(now.getTime()-90*86400000).toISOString().slice(0,10));
 let accepted=0,failed=0,unknown=0;
 for(const d of plan.devices){
  const key=plan.date+':'+d.id;const log={key,date:plan.date,status:'sending',timestamp:new Date().toISOString()};
  s.logs=s.logs.filter(l=>l.key!==key);s.logs.push(log);await write(s);
  try{await send(d.subscription,payloadFor(plan));log.status='accepted';accepted++;}
  catch(e){if([404,410].includes(e.statusCode)){s.subscriptions=s.subscriptions.filter(x=>x.id!==d.id);log.status='expired';failed++;}
    else if(e.statusCode){log.status='failed';failed++;}else{log.status='unknown';unknown++;}}
  await write(s);
 }
 return {reason:plan.reason,due:plan.due.length,devices:plan.devices.length,accepted,failed,unknown};
}
const issuer='https://token.actions.githubusercontent.com';
export async function verifyScheduler(jwt,now=Date.now(),getKeys=async()=>{const r=await fetch(issuer+'/.well-known/jwks',{signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error('GitHub OIDC unavailable');return (await r.json()).keys;}){
 try{const parts=jwt.split('.');if(parts.length!==3)return false;const [h,p,s]=parts,header=JSON.parse(Buffer.from(h,'base64url')),claims=JSON.parse(Buffer.from(p,'base64url'));
 if(header.alg!=='RS256'||claims.iss!==issuer||claims.aud!=='lifecycle-scheduler'||claims.repository!=='hwh0410/LifeCycle'||claims.ref!=='refs/heads/main'||claims.workflow_ref!=='hwh0410/LifeCycle/.github/workflows/reminders.yml@refs/heads/main'||!['schedule','workflow_dispatch'].includes(claims.event_name)||!Number.isFinite(claims.exp)||claims.exp<now/1000||!Number.isFinite(claims.nbf)||claims.nbf>now/1000+15)return false;
 const key=(await getKeys()).find(k=>k.kid===header.kid&&k.kty==='RSA');return Boolean(key&&verify('RSA-SHA256',Buffer.from(h+'.'+p),createPublicKey({key,format:'jwk'}),Buffer.from(s,'base64url')));
 }catch{return false;}
}
