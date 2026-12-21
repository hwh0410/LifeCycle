const base='https://lifecycle-pwa.onrender.com';
const dry=process.env.DRY_RUN==='true';
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function request(url,opts={}){
 let failure;
 for(let i=0;i<3;i++){
  try {const r=await fetch(url,{...opts,signal:AbortSignal.timeout(110000)});if(r.ok&&r.headers.get('content-type')?.includes('application/json'))return await r.json();failure=Error('HTTP '+r.status);if(r.status>=400&&r.status<500)throw failure;}
  catch(e){failure=e;}if(i<2)await delay(15000);
 } throw failure;
}
const health=await request(base+'/healthz');
if(!health.cloudConfigured){console.log('Cloud not configured; no notifications sent.');process.exit(0);}
if(!dry){const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',hourCycle:'h23',hour:'2-digit',minute:'2-digit',second:'2-digit'}).formatToParts(new Date()).map(p=>[p.type,p.value]));const sec=Number(parts.hour)*3600+Number(parts.minute)*60+Number(parts.second);if(sec<7*3600&&sec>=6*3600+40*60)await delay(7*3600000-sec*1000);}
const url=new URL(process.env.ACTIONS_ID_TOKEN_REQUEST_URL);url.searchParams.set('audience','lifecycle-scheduler');
const oidc=await request(url,{headers:{Authorization:'Bearer '+process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN}});
const result=await request(base+'/api/scheduler/run',{method:'POST',headers:{Authorization:'Bearer '+oidc.value,'Content-Type':'application/json'},body:JSON.stringify({dryRun:dry})});
console.log(JSON.stringify(result));if(result.failed||result.unknown)process.exitCode=1;
