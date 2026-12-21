const $=id=>document.getElementById(id),account=document.documentElement.dataset.account||'',suffix=account?':'+account:'',KEY='lifecycle-cloud-meta-v02'+suffix;
export function initCloud({getData,setData,toast}){
 let meta={revision:null,dirty:false,linked:false};try{Object.assign(meta,JSON.parse(localStorage.getItem(KEY)||'{}'));}catch{}
 let queue=Promise.resolve(),remote=null,connected=false;
 const note=s=>{$('cloud-status').textContent=s;};
 const persist=()=>localStorage.setItem(KEY,JSON.stringify(meta));
 function buttons(){for(const id of ['cloud-upload','cloud-download','cloud-sync','device-enable','device-disable','cloud-disconnect'])$(id).hidden=!connected;}
 function enqueue(fn){const p=queue.then(fn);queue=p.catch(()=>{});return p;}
 async function api(path,method='GET',data,token){
  const headers=account?{'X-LifeCycle-Account':account}:{};if(data!==undefined)headers['Content-Type']='application/json';if(token)headers.Authorization='Bearer '+token;
  const r=await fetch('./api/cloud/'+path,{method,credentials:'same-origin',cache:'no-store',headers,body:data!==undefined?JSON.stringify(data):undefined,signal:AbortSignal.timeout(110000)});
  let d;try{d=await r.json();}catch{throw Error('雲端服務啟動中，請稍後重試。');}
  if(!r.ok)throw Object.assign(Error(d.error||'連線失敗'),{status:r.status});return d;
 }
 const equal=(a,b)=>JSON.stringify(a.tasks)===JSON.stringify(b.tasks)&&JSON.stringify(a.history)===JSON.stringify(b.history);
 const snapshot=s=>({tasks:s.tasks,history:s.history});
 const updateMeta=(rev,dirty)=>{meta={revision:rev,dirty,linked:true};persist();};
 function fail(e){if(e.status===401){connected=false;buttons();if(document.body.classList.contains('google-mode'))location.replace('/');}note(e.message+' 本機任務仍保留。');}
 async function refreshRemote(){remote=await api('state');connected=true;buttons();return remote;}
 async function upload(){
  if(!remote)throw Error('請先連接雲端');
  const data=structuredClone(getData()),rev=remote.revision;
  const result=await api('state','PUT',{...data,revision:rev});remote=result;
  // Preserve edits made during network requests; schedule another sync.
  updateMeta(result.revision,!equal(getData(),data));note('✓ 雲端已同步；每日提醒須另登記本裝置');
  if(meta.dirty)enqueue(sync).catch(fail);
 }
 function download(){if(!remote)throw Error('請先連接雲端');localStorage.setItem('lifecycle-local-backup-v02'+suffix,JSON.stringify(getData()));setData(snapshot(remote));updateMeta(remote.revision,false);note('✓ 已下載雲端資料（原本機資料保留備份）');}
 async function sync(){
  await refreshRemote();
  if(equal(getData(),remote)){updateMeta(remote.revision,false);note('✓ 本機與雲端一致');return;}
  if(!meta.linked||!meta.revision){if(account&&!getData().tasks.length&&!getData().history.length){download();return;}note('本機與雲端內容不同，請選擇上傳本機或下載雲端。');return;}
  if(meta.dirty&&meta.revision===remote.revision){await upload();return;}
  if(!meta.dirty&&meta.revision!==remote.revision){download();return;}
  note('本機與雲端版本衝突，未覆寫任何資料。請確認後選擇保留哪一份。');
 }
 function action(fn){return ()=>enqueue(fn).catch(fail);}
 $('cloud-connect').onclick=action(async()=>{const token=$('cloud-token').value;if(!token)throw Error('請輸入個人通行碼');remote=await api('connect','POST',{},token);$('cloud-token').value='';connected=true;buttons();await sync();});
 $('cloud-sync').onclick=action(sync);
 $('cloud-upload').onclick=action(async()=>{await refreshRemote();if(!confirm('確定以目前本機任務及紀錄取代雲端資料？'))return;await upload();});
 $('cloud-download').onclick=action(async()=>{await refreshRemote();if(!confirm('確定以雲端資料取代本機內容？舊資料會保留一份本機備份。'))return;download();});
 $('device-enable').onclick=action(async()=>{if(!meta.linked||meta.dirty)throw Error('請先完成任務同步');if(!('serviceWorker'in navigator)||!('PushManager'in window))throw Error('請先從 iPhone 主畫面啟動 App 並允許通知');const reg=await navigator.serviceWorker.ready;const subscription=await reg.pushManager.getSubscription();if(!subscription)throw Error('請先在上方允許通知並訂閱推播');await api('device','POST',{subscription});toast('已登記本裝置每日提醒');note('✓ 已登記每日 07:00 提醒；沒有到期任務時不會發送。');});
 async function removeDevice(endpoint){if(!connected&&!meta.linked)return;try{await api('device','DELETE',{endpoint});}catch(e){if(e.status!==401)throw e;}}
 $('device-disable').onclick=action(async()=>{const reg=await navigator.serviceWorker.ready,sub=await reg.pushManager.getSubscription();if(!sub)throw Error('目前沒有推播訂閱');await api('device','DELETE',{endpoint:sub.endpoint});note('✓ 已停用本裝置每日提醒，仍可手動測試通知。');});
 $('cloud-disconnect').onclick=action(async()=>{if(!confirm('登出後不再同步任務。若要停止每日通知，請先停用本裝置提醒。確定登出？'))return;await api('disconnect','POST',{});meta={revision:null,dirty:false,linked:false};persist();connected=false;buttons();note('已登出；本機資料保留。');});
 // Linked devices automatically upload after edits and refresh when opened. No background polling.
 function changed(){if(!meta.linked)return;meta.dirty=true;persist();enqueue(sync).catch(fail);}
 if(meta.linked||document.body.classList.contains('google-mode')){enqueue(sync).catch(fail);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')enqueue(sync).catch(fail);});}
 return {changed,removeDevice};
}
