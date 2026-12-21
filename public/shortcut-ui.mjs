const el=id=>document.getElementById(id);
const panel=el('shortcut-panel'),status=el('shortcut-status'),secret=el('shortcut-secret'),field=el('shortcut-token'),revoke=el('shortcut-revoke');
const issue=el('shortcut-issue'),check=el('shortcut-check'),install=el('shortcut-install'),installStatus=el('shortcut-install-status');
panel.hidden=false;
const clear=()=>{field.value='';secret.hidden=true;};
async function request(method='GET'){
 const r=await fetch('./api/shortcut/key',{method,cache:'no-store',credentials:'same-origin',headers:{'X-LifeCycle-Account':document.documentElement.dataset.account},signal:AbortSignal.timeout(90000)});
 const d=await r.json();if(!r.ok)throw Error(d.error||'捷徑操作失敗');return d;
}
const show=d=>{status.textContent=d.active?'捷徑授權有效至 '+new Date(d.expires).toLocaleDateString('zh-TW',{timeZone:'Asia/Taipei'}):'尚未啟用有效金鑰。';revoke.hidden=!d.active;};
async function busy(fn){
 for(const b of [issue,check,revoke])b.disabled=true;
 try{await fn();}catch(e){status.textContent=e.message||'連線失敗，請稍後重試。';}
 finally{for(const b of [issue,check,revoke])b.disabled=false;}
}
async function checkInstaller(){
 install.hidden=true;
 try{
  const r=await fetch('./api/shortcut/installer',{cache:'no-store',signal:AbortSignal.timeout(15000)});
  const d=await r.json();
  if(r.ok&&d.ready&&d.url==='/api/shortcut/download'){
   install.href=d.url;install.hidden=false;const version=d.version||'0.5.5';install.textContent='下載 LifeCycle 捷徑 V'+version;installStatus.textContent=version==='0.6.1'?'V0.6.1 通用簽署檔已就緒。首次安裝請先產生並複製個人金鑰。':'目前提供 V'+version+' 舊版簽署檔（可作備援）；V0.6.1 正式通用檔等待 Apple 簽署。已安裝 V0.6.1 者請保留原捷徑。';
  }else{installStatus.textContent='共用安裝套件尚未就緒，請稍後再檢查。';}
 }catch{installStatus.textContent='目前無法確認安裝套件，請稍後重試。';}
}
check.onclick=()=>busy(async()=>{await Promise.all([checkInstaller(),request().then(show)]);});
checkInstaller();

issue.onclick=()=>{if(!confirm('產生新金鑰會使此帳號先前的捷徑金鑰失效。確定繼續？'))return;return busy(async()=>{clear();const d=await request('POST');field.value=d.token;secret.hidden=false;show({active:true,expires:d.expires});if(install.hidden)await checkInstaller();});};
revoke.onclick=()=>{if(!confirm('確定撤銷？此帳號的捷徑將停止讀取待辦。'))return;return busy(async()=>{show(await request('DELETE'));clear();});};
el('shortcut-copy').onclick=async()=>{try{await navigator.clipboard.writeText(field.value);status.textContent='已複製金鑰，請貼到自己的捷徑。';}catch{field.focus();field.select();status.textContent='請長按選取並複製金鑰。';}};
