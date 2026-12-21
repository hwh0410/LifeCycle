const el=id=>document.getElementById(id);
const panel=el('shortcut-panel'),status=el('shortcut-status'),secret=el('shortcut-secret'),field=el('shortcut-token'),revoke=el('shortcut-revoke');
const issue=el('shortcut-issue'),check=el('shortcut-check');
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
check.onclick=()=>busy(async()=>show(await request()));
issue.onclick=()=>{if(!confirm('產生新金鑰會使此帳號先前的捷徑金鑰失效。確定繼續？'))return;return busy(async()=>{clear();const d=await request('POST');field.value=d.token;secret.hidden=false;show({active:true,expires:d.expires});});};
revoke.onclick=()=>{if(!confirm('確定撤銷？此帳號的捷徑將停止讀取待辦。'))return;return busy(async()=>{show(await request('DELETE'));clear();});};
el('shortcut-copy').onclick=async()=>{try{await navigator.clipboard.writeText(field.value);status.textContent='已複製金鑰，請貼到自己的捷徑。';}catch{field.focus();field.select();status.textContent='請長按選取並複製金鑰。';}};
