import {today,addCycle,daysUntil,nextAfter} from './cycles.mjs?v=0.5.4';
import {initCloud} from './cloud-ui.mjs?v=0.5.4';
const $=id=>document.getElementById(id);
const account=document.documentElement.dataset.account||'';
const K='lifecycle-v01'+(account?':'+account:'');
const accountHeaders=()=>account?{'X-LifeCycle-Account':account}:{};
let data={tasks:[],history:[]};try{const saved=JSON.parse(localStorage.getItem(K));if(saved&&Array.isArray(saved.tasks)&&Array.isArray(saved.history))data=saved;}catch{}
let editing=null,toastTimer,reg=null,config=null;
const units={day:'天',week:'週',month:'個月',year:'年'};
const save=()=>{try{localStorage.setItem(K,JSON.stringify(data));}catch{toast('無法儲存至此裝置，請勿關閉頁面。');}render();cloud.changed();};
function toast(s){$('toast').textContent=s;$('toast').style.display='block';clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').style.display='none',3500);}
function el(tag,cls,txt){const e=document.createElement(tag);if(cls)e.className=cls;if(txt!=null)e.textContent=txt;return e;}
function empty(txt){return el('div','empty',txt);}
// Presentation-only category glyphs: safe static paths, no user content in markup.
const iconPaths={
 vehicle:['M3 15h3l2-6h5l3 6h3','M12 9V6h4l2 4','M3 15a2.5 2.5 0 1 0 5 0','M16 15a2.5 2.5 0 1 0 5 0','M8 15h8'],
 home:['M3 10 12 3l9 7','M5 9v11h14V9','M10 20v-6h4v6'],
 personal:['M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8','M4 21v-2a8 8 0 0 1 16 0v2'],
 other:['M7 5H5v16h14V5h-2','M9 3h6v4H9z','M9 12h6','M9 16h6'],
 done:['m5 12 4 4L19 6']
};
function categoryIcon(category){
 const icon=el('div','task-icon');icon.dataset.category=category;icon.setAttribute('aria-hidden','true');
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('focusable','false');
 for(const d of iconPaths[category]||iconPaths.other){const path=document.createElementNS(ns,'path');path.setAttribute('d',d);svg.append(path);}
 icon.append(svg);return icon;
}
function row(t){
 const d=daysUntil(t.due),r=el('article','task'),icon=categoryIcon(t.category),body=el('div','task-body');
 r.dataset.state=d<0?'overdue':d===0?'due':'upcoming';
 body.tabIndex=0;body.setAttribute('role','button');body.setAttribute('aria-label','編輯 '+t.name);body.onclick=()=>edit(t);
 body.onkeydown=e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();edit(t);}};
 const meta=el('div','task-meta');meta.append(el('span','task-cycle','每 '+t.interval+' '+units[t.unit]),el('span','task-date',t.due));
 const state=el('div','task-state'+(d<0?' overdue':d===0?' due':''),d<0?'已逾期 '+-d+' 天':d===0?'今日到期':'剩餘 '+d+' 天');
 body.append(el('div','task-name',t.name),meta,state);
 const b=el('button','task-complete','完成');b.setAttribute('aria-label','完成 '+t.name);b.onclick=()=>complete(t);r.append(icon,body,b);return r;
}
function render(){
 $('date').textContent=new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',month:'long',day:'numeric',weekday:'long'}).format(new Date());
 const sorted=[...data.tasks].sort((a,b)=>a.due.localeCompare(b.due)),urgent=sorted.filter(t=>daysUntil(t.due)<=0),upcome=sorted.filter(t=>daysUntil(t.due)>0);
 $('late').textContent=urgent.filter(t=>daysUntil(t.due)<0).length;$('due').textContent=urgent.filter(t=>daysUntil(t.due)===0).length;$('future').textContent=upcome.length;
 $('urgent').replaceChildren(...(urgent.length?urgent.map(row):[empty('沒有待處理任務 ✓')]));$('upcoming').replaceChildren(...(upcome.length?upcome.map(row):[empty('點擊 ＋ 新增週期任務')]));
 $('history-list').replaceChildren(...(data.history.length?data.history.map(h=>{const r=el('article','task'),b=el('div','task-body');b.append(el('div','task-name',h.name),el('div','task-meta','完成 '+h.completed+' · 原定 '+h.due),el('div','task-meta','下次 '+h.next));r.append(categoryIcon('done'),b);return r;}):[empty('尚未有完成紀錄')]));
}
function edit(t){editing=t?.id||null;$('editor-title').textContent=t?'編輯任務':'新增任務';$('name').value=t?.name||'';$('category').value=t?.category||'vehicle';$('interval').value=t?.interval||30;$('unit').value=t?.unit||'day';$('mode').value=t?.mode||'completion';$('due-date').value=t?.due||today();$('remove').hidden=!t;$('editor').showModal();}
function complete(t){if(!confirm('確定今天已完成「'+t.name+'」？'))return;const completed=today(),next=nextAfter(t,completed);data.history.unshift({name:t.name,completed,due:t.due,next});t.due=next;save();toast('已完成，下次 '+next);}
$('add').onclick=()=>edit();$('close').onclick=()=>$('editor').close();
$('remove').onclick=()=>{if(confirm('確定刪除這個任務？')){data.tasks=data.tasks.filter(t=>t.id!==editing);save();$('editor').close();}};
$('task-form').onsubmit=e=>{e.preventDefault();const n=Number($('interval').value),due=$('due-date').value,name=$('name').value.trim();if(!name)return;try{addCycle(due,n,$('unit').value);const old=data.tasks.find(t=>t.id===editing);const t={id:editing||crypto.randomUUID(),name,category:$('category').value,interval:n,unit:$('unit').value,mode:$('mode').value,due,anchorDay:old&&old.due===due?old.anchorDay:Number(due.slice(-2))};if(editing)data.tasks=data.tasks.map(v=>v.id===editing?t:v);else data.tasks.push(t);save();$('editor').close();toast('任務已儲存');}catch(e){toast(e.message);}};
document.querySelectorAll('nav button').forEach(b=>b.onclick=()=>{document.querySelectorAll('.page').forEach(p=>p.hidden=p.id!==b.dataset.page);document.querySelectorAll('nav button').forEach(x=>{x.classList.toggle('active',x===b);if(x===b)x.setAttribute('aria-current','page');else x.removeAttribute('aria-current');});window.scrollTo({top:0,behavior:'auto'});if(b.dataset.page==='settings')refresh();});
$('sample').onclick=()=>{if(!confirm('加入三個示範任務？'))return;for(const [name,category,interval,due] of [['示範：機車換機油','vehicle',60,today()],['示範：更換床單','home',14,today()],['示範：清潔濾網','home',30,addCycle(today(),5,'day')]])data.tasks.push({id:crypto.randomUUID(),name,category,interval,unit:'day',mode:'completion',due,anchorDay:Number(due.slice(-2))});save();toast('已加入示範任務');};
function status(s){$('push-status').textContent=s;}
const installed=()=>matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
const supported=()=>isSecureContext&&'serviceWorker'in navigator&&'Notification'in window&&'PushManager'in window;
function keyBytes(s){return Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(s.length/4)*4,'=')),c=>c.charCodeAt(0));}
async function refresh(){
 $('install-status').textContent=installed()?'✓ 已以獨立 App 開啟':'目前由瀏覽器開啟';
 if(!supported()){status('此環境尚不支援 Web Push。iPhone 請先加入主畫面。');for(const id of ['enable','local','remote','unsubscribe'])$(id).disabled=true;return;}
 try{reg=await navigator.serviceWorker.ready;const sub=await reg.pushManager.getSubscription();const res=await fetch('./api/push/config',{headers:accountHeaders(),cache:'no-store',signal:AbortSignal.timeout(90000)});config=await res.json();status('通知權限：'+Notification.permission+'\n裝置訂閱：'+(sub?'已訂閱':'尚未訂閱')+'\n遠端服務：'+(config.configured?'可用':'尚未設定'));$('remote').disabled=!config.configured||!sub;$('unsubscribe').disabled=!sub;}catch{status('無法讀取遠端服務；本機功能仍可使用。');$('remote').disabled=true;}
}
$('enable').onclick=async()=>{try{if(!supported())return;const p=await Notification.requestPermission();if(p!=='granted'){status('通知未授權；請檢查系統通知設定。');return;}reg=await navigator.serviceWorker.ready;if(config?.configured&&!await reg.pushManager.getSubscription()){await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:keyBytes(config.publicKey)});}await refresh();}catch(e){status('訂閱失敗：'+e.message);}};
$('local').onclick=async()=>{try{if(Notification.permission!=='granted')return status('請先允許通知');reg=await navigator.serviceWorker.ready;await reg.showNotification('LifeCycle 本機測試',{body:'此通知由本機 Service Worker 顯示，並非遠端推播。',icon:'./icon-192.png'});status('本機通知已要求顯示，請檢查通知中心。');}catch(e){status(e.message);}};
$('remote').onclick=async()=>{const b=$('remote');b.disabled=true;try{const sub=await reg.pushManager.getSubscription(),token=$('token').value;if(!sub||(!document.body.classList.contains('google-mode')&&!token))throw Error('請先訂閱並登入或填入通行碼');const res=await fetch('./api/push/test',{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+token,...accountHeaders()},body:JSON.stringify({subscription:sub}),signal:AbortSignal.timeout(90000)});const out=await res.json();if(!res.ok)throw Error(out.error+(out.status?' ('+out.status+')':''));$('token').value='';status('推播服務已接受（HTTP '+out.status+'）。請查看手機通知中心；這不等於已確認送達。');}catch(e){status('遠端測試失敗：'+e.message);}finally{b.disabled=false;}};
$('unsubscribe').onclick=async()=>{try{const sub=await reg.pushManager.getSubscription();if(sub){await cloud.removeDevice(sub.endpoint);await sub.unsubscribe();}await refresh();}catch(e){status(e.message);}};
const cloud=initCloud({getData:()=>data,setData:d=>{data=d;localStorage.setItem(K,JSON.stringify(data));render();},toast});
render();if('serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).catch(e=>status('Service Worker 安裝失敗：'+e.message));window.addEventListener('pageshow',render);
