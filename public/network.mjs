// A bounded retry applies exclusively to read-only requests. Never replay writes.
export class ConnectionError extends Error {
 constructor(message,status=0){super(message);this.status=status;}
}
const transient=new Set([408,425,429,500,502,503,504]);
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
export async function readJSON(url,{headers={},credentials='same-origin',attempts=3,timeout=30000,onRetry=()=>{},fetcher=fetch,wait=sleep}={}){
 let last;
 for(let i=0;i<attempts;i++){
  try{
   const r=await fetcher(url,{method:'GET',headers,credentials,cache:'no-store',signal:AbortSignal.timeout(timeout)});
   if(!r.ok){
    let d;try{d=await r.json();}catch{}
    throw new ConnectionError(d?.error||'後端服務暫時無法連線',r.status);
   }
   let d;try{d=await r.json();}catch{throw new ConnectionError('後端尚未就緒');}
   if(!d||typeof d!=='object'||Array.isArray(d))throw new ConnectionError('後端回應無效');
   return d;
  }catch(e){
   last=e instanceof ConnectionError?e:new ConnectionError('網路或後端服務暫時無法連線');
   if(last.status&&!transient.has(last.status))throw last;
   if(i===attempts-1)break;
   onRetry(i+1,last);
   await wait(Math.min(1500*2**i,5000));
  }
 }
 throw last;
}
