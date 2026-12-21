import {randomUUID} from 'node:crypto';
import {OWNER_TAB,readTable,writeTable,loadState,saveState,runReminder} from './cloud.mjs';
export const REGISTRY='LifeCycleUsers',MAX_USERS=20;
const HEADER=['account_id','email','role','enabled','google_sub','state_tab','created_at'];
const normalize=s=>typeof s==='string'?s.trim().toLowerCase():'';
export const validEmail=s=>s.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
const newId=()=>randomUUID().replaceAll('-','');
const userId=/^[a-f0-9]{32}$/;
const owner=(email)=>({id:'owner',email,role:'admin',active:true,sub:'',tab:OWNER_TAB,created:new Date().toISOString()});
export function decodeUsers(rows,admin){
 if(!rows.length)return [owner(admin)];
 if(HEADER.some((x,i)=>rows[0]?.[i]!==x))throw Error('使用者資料表格式不正確，為避免覆寫已停止');
 const users=rows.slice(1).filter(r=>r[0]).map(r=>({id:r[0],email:r[1],role:r[2],active:String(r[3])==='true',sub:r[4]||'',tab:r[5],created:r[6]}));
 const owners=users.filter(u=>u.role==='admin');
 if(owners.length!==1||owners[0].id!=='owner'||owners[0].email!==admin||owners[0].tab!==OWNER_TAB||!owners[0].active)throw Error('管理者資料不一致，拒絕存取');
 const ids=new Set(),emails=new Set(),subs=new Set(),tabs=new Set();
 for(const u of users){
  if(!validEmail(u.email)||ids.has(u.id)||emails.has(u.email)||tabs.has(u.tab)||(u.sub&&subs.has(u.sub))||typeof u.sub!=='string'||u.sub.length>255||(u.role!=='admin'&&(u.role!=='user'||!userId.test(u.id)||u.tab!=='LC_'+u.id)))throw Error('使用者資料不正確，拒絕存取');
  ids.add(u.id);emails.add(u.email);tabs.add(u.tab);if(u.sub)subs.add(u.sub);
 }
 if(users.length>MAX_USERS)throw Error('使用者資料超過容量');
 return users;
}
export const encodeUsers=users=>[HEADER,...users.map(u=>[u.id,u.email,u.role,String(u.active),u.sub,u.tab,u.created])];
export function claimUser(users,profile){
 const email=normalize(profile?.email),sub=profile?.sub;
 if(!validEmail(email)||typeof sub!=='string'||!sub||sub.length>255)return null;
 const u=users.find(u=>u.email===email);
 if(!u||!u.active||(u.sub&&u.sub!==sub)||users.some(x=>x.id!==u.id&&x.sub===sub))return null;
 if(!u.sub){u.sub=sub;return {user:u,changed:true};}
 return {user:u,changed:false};
}
export const resolveUser=(users,profile)=>users.find(u=>u.active&&u.sub&&u.sub===profile?.sub&&u.email===normalize(profile?.email))||null;
export function inviteUser(users,email){
 email=normalize(email);if(!validEmail(email))throw Error('Email 格式不正確');
 if(users.some(u=>u.email===email))throw Error('此帳號已存在，請使用啟用／停用');
 if(users.length>=MAX_USERS)throw Error('已達小型家庭版使用者上限');
 const id=newId(),u={id,email,role:'user',active:true,sub:'',tab:'LC_'+id,created:new Date().toISOString()};
 users.push(u);return u;
}
export function setUserActive(users,id,active){
 const u=users.find(u=>u.id===id);
 if(!u||u.role==='admin'||typeof active!=='boolean')throw Error('無法修改此使用者');
 u.active=active;return u;
}
export const publicUser=u=>({id:u.id,email:u.email,role:u.role,active:u.active,registered:!!u.sub,created:u.created});
export async function getUsers(admin){
 const rows=await readTable(REGISTRY,7,100);
 const users=decodeUsers(rows,admin);
 if(!rows.length)await writeTable(REGISTRY,encodeUsers(users));
 return users;
}
export const saveUsers=users=>writeTable(REGISTRY,encodeUsers(users));
export async function runAllReminders(users,{send,dryRun,now=new Date(),read=loadState,write=saveState}){
 const total={reason:'multi-user',dryRun,users:0,due:0,devices:0,accepted:0,failed:0,unknown:0};
 // Owner keeps the legacy tab even before first login; invited accounts run only after binding.
 for(const u of users.filter(u=>u.active&&(u.role==='admin'||u.sub))){
  total.users++;
  try{const r=await runReminder({read:()=>read(u.tab),write:s=>write(s,u.tab),send,dryRun,now});for(const k of ['due','devices','accepted','failed','unknown'])total[k]+=r[k]||0;}
  catch{total.failed++;}
 }
 return total;
}
