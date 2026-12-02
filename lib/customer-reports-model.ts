export const CUSTOMER_REPORTS:Record<string,string>={"rel-cli-frequencia":"Frequência do cliente","rel-cli-agendamento":"Histórico de agendamento","rel-cli-vendas-produtos":"Histórico de vendas de produtos","rel-cli-servicos":"Serviços","relatorios-clientes-novos":"Clientes novos","rel-cli-periodo":"Período e serviços"};
export const APPOINTMENT_LABELS:Record<string,string>={SCHEDULED:"Agendado",CONFIRMED:"Confirmado",CHECKED_IN:"Chegou",IN_SERVICE:"Em atendimento",COMPLETED:"Finalizado",CANCELED:"Cancelado",NO_SHOW:"Não compareceu"};
export const dayKey=(d:Date)=>new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(d);
export const validDate=(s:string)=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
export function reportPeriod(from:string,to:string){
 if(!validDate(from)||!validDate(to)||from>to||Date.parse(to)-Date.parse(from)>365*86400000)return null;
 return {start:new Date(from+"T00:00:00-03:00"),end:new Date(Date.parse(to+"T00:00:00-03:00")+86400000)};
}
export function monthKeys(from:string,to:string){
 const months:string[]=[];if(!reportPeriod(from,to))return months;
 const d=new Date(from.slice(0,7)+"-01T12:00:00Z");
 while(d.toISOString().slice(0,7)<=to.slice(0,7)){months.push(d.toISOString().slice(0,7));d.setUTCMonth(d.getUTCMonth()+1);}return months;
}
export function allocateCents(total:number,weights:number[]){
 const denom=weights.reduce((a,b)=>a+b,0);if(!denom)return weights.map(()=>0);
 let previous=0,running=0;return weights.map(weight=>{running+=weight;const next=Math.round(total*running/denom),value=next-previous;previous=next;return value;});
}
export function csvCustomerReport(rows:string[][]){
 const safe=(s:string)=>'"'+(/^[\s]*[=+\-@]/.test(s)?"'"+s:s).replace(/"/g,'""')+'"';
 return "\uFEFF"+rows.map(r=>r.map(safe).join(";")).join("\r\n");
}
