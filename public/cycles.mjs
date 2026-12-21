export function today(){return new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());}
function parse(s){const d=new Date(s+'T12:00:00Z');if(!/^\d{4}-\d{2}-\d{2}$/.test(s)||!Number.isFinite(+d)||d.toISOString().slice(0,10)!==s)throw Error('日期不正確');return d;}
export function addCycle(date,n,unit,anchorDay){
  const d=parse(date);if(!Number.isInteger(n)||n<1||n>3650||!['day','week','month','year'].includes(unit))throw Error('週期不正確');
  if(unit==='month'||unit==='year'){const day=anchorDay||d.getUTCDate();d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+n*(unit==='year'?12:1));d.setUTCDate(Math.min(day,new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate()));}
  else d.setUTCDate(d.getUTCDate()+n*(unit==='week'?7:1));
  return d.toISOString().slice(0,10);
}
export function daysUntil(date,now=today()){return Math.round((parse(date)-parse(now))/86400000);}
export function nextAfter(task,completed){
  if(task.mode==='completion')return addCycle(completed,task.interval,task.unit);
  let date=task.due;
  do {date=addCycle(date,task.interval,task.unit,task.anchorDay);} while(date<=completed);
  return date;
}
