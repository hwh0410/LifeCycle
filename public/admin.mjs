const $=id=>document.getElementById(id);
const msg=s=>{$('admin-message').textContent=s;};
let busy=false;
async function request(method='GET',data){
 const r=await fetch('./api/admin/users',{method,credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json','X-LifeCycle-Account':document.documentElement.dataset.account},body:data===undefined?undefined:JSON.stringify(data),signal:AbortSignal.timeout(90000)});
 const d=await r.json();if(!r.ok)throw Error(d.error||'讀取失敗');return d.users;
}
function render(users){
 $('admin-active').textContent=users.filter(u=>u.active).length;
 $('admin-pending').textContent=users.filter(u=>u.active&&!u.registered).length;
 $('admin-disabled').textContent=users.filter(u=>!u.active).length;
 $('admin-list').replaceChildren(...users.map(u=>{
  const row=document.createElement('article');row.className='task admin-user';
  const body=document.createElement('div');body.className='task-body';
  const email=document.createElement('div');email.className='task-name';email.textContent=u.email;
  const meta=document.createElement('div');meta.className='task-meta';meta.textContent=u.role==='admin'?'管理者・不可停用':u.active?(u.registered?'已啟用':'已授權・等待首次登入'):'已停用';
  body.append(email,meta);row.append(body);
  if(u.role!=='admin'){
   const b=document.createElement('button');b.className='task-complete';b.textContent=u.active?'停用':'啟用';
   b.onclick=()=>{if(confirm((u.active?'停用':'啟用')+' '+u.email+'？'+(u.active?'將停止雲端存取及每日推播，保留資料。':'')))operate('PUT',{id:u.id,active:!u.active});};row.append(b);
  }
  return row;
 }));
}
async function operate(method='GET',data){
 if(busy)return;busy=true;msg('處理中…');
 try{render(await request(method,data));msg(method==='POST'?'✓ 已新增授權':method==='PUT'?'✓ 權限已更新':'✓ 使用者清單已同步');if(method==='POST')$('admin-email').value='';}
 catch(e){msg(e.message);}
 finally{busy=false;}
}
$('admin-form').onsubmit=e=>{e.preventDefault();operate('POST',{email:$('admin-email').value});};
$('admin-refresh').onclick=()=>operate();
$('admin-nav').addEventListener('click',()=>operate());
