type Interval={start:string;end:string;day:number};
type Schedule={workHours?:Interval[];breaks?:Interval[];leaves?:{from:string;to:string}[]};
type Block={barberId:string;unitId:string;startsAt:string;endsAt:string;status?:"OPEN"|"CLOSED"};
const minute=(value:string)=>/^([01]\d|2[0-3]):[0-5]\d$/.test(value)?Number(value.slice(0,2))*60+Number(value.slice(3)):NaN;
/** Planning estimate from registered Brazilian schedules. Overlapping breaks and
 * closure blocks are unioned so one minute is never subtracted twice.
 * Unassigned/shared professionals need a manual per-unit allocation.
 */
export function estimateScheduledMinutes(input:{period:string;professionalId:string;unitId:string;profile:Schedule|undefined;blocks:Block[];unitHours:{openMinute:number;closeMinute:number};assignedUnit:string|null;timezone:string}):number|null{
  if(!/^20\d{2}-(0[1-9]|1[0-2])$/.test(input.period)||input.timezone!=="America/Sao_Paulo"||input.assignedUnit!==input.unitId||!input.profile?.workHours?.length)return null;
  const [year,month]=input.period.split("-").map(Number),days=new Date(Date.UTC(year,month,0)).getUTCDate();
  let total=0;
  for(let day=1;day<=days;day++){
    const date=new Date(Date.UTC(year,month-1,day)),key=date.toISOString().slice(0,10),weekday=date.getUTCDay();
    if(input.profile.leaves?.some(l=>l.from<=key&&l.to>=key))continue;
    const shift=input.profile.workHours.find(s=>s.day===weekday);if(!shift)continue;
    const from=Math.max(input.unitHours.openMinute,minute(shift.start)),to=Math.min(input.unitHours.closeMinute,minute(shift.end));
    if(!Number.isFinite(from)||!Number.isFinite(to)||from>=to)continue;
    const dayStart=new Date(key+"T00:00:00-03:00").getTime();
    const excluded:[number,number][]=(input.profile.breaks??[]).filter(b=>b.day===weekday).map(b=>[minute(b.start),minute(b.end)]);
    for(const b of input.blocks)if(b.unitId===input.unitId&&(b.barberId===input.professionalId||b.barberId==="*")&&b.status!=="OPEN")excluded.push([(new Date(b.startsAt).getTime()-dayStart)/60000,(new Date(b.endsAt).getTime()-dayStart)/60000]);
    const clipped=excluded.map(([a,b])=>[Math.max(a,from),Math.min(b,to)] as [number,number]).filter(([a,b])=>Number.isFinite(a)&&Number.isFinite(b)&&a<b).sort((a,b)=>a[0]-b[0]);
    let end=from,removed=0;for(const [a,b] of clipped){if(b>end){removed+=b-Math.max(a,end);end=b;}}
    total+=to-from-removed;
  }
  return Math.max(0,Math.floor(total));
}
