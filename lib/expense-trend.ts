type Expense = {category:string; paidAt:Date; amount:number};
const dayMs=86400000;
const fmt=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"});
const label=(key:string)=>key.slice(8,10)+"/"+key.slice(5,7)+"/"+key.slice(0,4);
export function expenseTrend(entries:Expense[],from:string,to:string){
 const start=Date.parse(from+"T00:00:00Z"),end=Date.parse(to+"T00:00:00Z");
 const days=Math.round((end-start)/dayMs)+1;
 // Daily for short ranges; contiguous, bounded date intervals otherwise.
 const step=Math.max(1,Math.ceil(days/45)),count=Math.ceil(days/step);
 const bins=Array.from({length:count},(_,i)=>{
  const first=new Date(start+i*step*dayMs).toISOString().slice(0,10);
  const last=new Date(Math.min(end,start+((i+1)*step-1)*dayMs)).toISOString().slice(0,10);
  return {label:first===last?label(first):label(first)+" – "+label(last)};
 });
 const groups=new Map<string,{name:string;total:number;count:number;values:number[]}>();
 for(const entry of entries){
  const key=fmt.format(entry.paidAt),index=Math.floor((Date.parse(key+"T00:00:00Z")-start)/dayMs/step);
  if(index<0||index>=count||!Number.isFinite(index))continue;
  const name=entry.category.trim()||"Sem categoria";
  let group=groups.get(name);
  if(!group){group={name,total:0,count:0,values:Array(count).fill(0)};groups.set(name,group);}
  group.values[index]+=entry.amount;group.total+=entry.amount;group.count++;
 }
 return {bins,step,groups:[...groups.values()].sort((a,b)=>b.total-a.total||a.name.localeCompare(b.name,"pt-BR"))};
}
