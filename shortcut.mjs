import {createHmac,createHash,randomBytes,timingSafeEqual} from 'node:crypto';
import {taipeiClock} from './cloud.mjs';
const lifetime=180*86400000;
const digest=token=>createHash('sha256').update(token).digest('hex');
const sign=(p,key)=>createHmac('sha256',key).update('lifecycle-shortcut-v1:'+p).digest('base64url');
const validId=id=>typeof id==='string'&&/^(owner|[a-f0-9]{32})$/.test(id);
export function issueShortcut(id,key,now=Date.now()){
 if(!validId(id)||!key)throw Error('invalid shortcut configuration');
 const exp=now+lifetime;
 const p=Buffer.from(JSON.stringify({id,exp,nonce:randomBytes(32).toString('base64url')})).toString('base64url');
 const token=p+'.'+sign(p,key);
 return {token,record:{hash:digest(token),expires:exp}};
}
export function verifyShortcut(token,key,now=Date.now()){
 try{
  if(typeof token!=='string'||token.length>512||!key)return null;
  const [p,s,...rest]=token.split('.');if(rest.length||!p||!s)return null;
  const expected=Buffer.from(sign(p,key)),got=Buffer.from(s);
  if(expected.length!==got.length||!timingSafeEqual(expected,got))return null;
  const d=JSON.parse(Buffer.from(p,'base64url'));
  if(!validId(d.id)||!Number.isSafeInteger(d.exp)||d.exp<=now||d.exp>now+lifetime||!/^[\w-]{43}$/.test(d.nonce))return null;
  return {id:d.id,expires:d.exp,hash:digest(token)};
 }catch{return null;}
}
export function matchesShortcut(record,claim){
 return !!(record&&claim&&record.expires===claim.expires&&record.hash===claim.hash);
}
export const WIDGET_MARKER='[LifeCycle:managed-widget:v1]';
export function shortcutToday(state,now=new Date()){
 const {date}=taipeiClock(now);
 const due=state.tasks.filter(t=>t.due<=date).sort((a,b)=>a.due.localeCompare(b.due)||a.id.localeCompare(b.id));
 const overdue=due.filter(t=>t.due<date).length;
 const count=due.length;
 // One concise reminder for the widget. Keep the complete list in Notes.
 const first=due[0]?.name.replace(/\s+/g,' ').trim();
 const title=count?'今日 '+count+' 項｜'+first:'LifeCycle｜今日無待辦';
 const notes=[date+'（台灣時間）',count+' 項待辦，'+overdue+' 項逾期',...due.map(t=>(t.due<date?'逾期':'今日')+'｜'+t.name+'（'+t.due+'）'),'請在 LifeCycle App 內完成任務。此提醒僅供顯示。'].join('\n');
 // Keep the legacy fields byte-for-byte compatible; the new shortcut opts in.
 const compactTitle=count?(first||'待辦事項')+(count>1?' +'+(count-1):''):'今日無待辦';
 return {ok:true,status:'ready',date,title,widgetTitle:count?'LifeCycle｜'+title:title,notes,dueCount:count,overdueCount:overdue,compactTitle,managedNotes:WIDGET_MARKER+'\n'+notes};
}
