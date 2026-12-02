export const PROFESSIONAL_REPORTS:Record<string,string>={"rel-pro-mc":"MC por profissional","rel-pro-ticket-clientes":"Ticket médio por clientes distintos","rel-pro-ticket-atendimento":"Ticket médio por atendimento"};
export function ticket(cents:number,count:number){return count>0?Math.round(cents/count):null;}
export function professionalMargin(revenue:number,commission:number|null,fee:number|null){return commission===null||fee===null?null:revenue-commission-fee;}
export function validReceipt(total:number,amounts:Record<string,number>,paidAt:string,closedAt:Date){
 const values=Object.values(amounts??{});return values.length>0&&values.every(v=>Number.isSafeInteger(v)&&v>=0)&&values.reduce((a,b)=>a+b,0)===total&&Number.isFinite(Date.parse(paidAt))&&Math.abs(Date.parse(paidAt)-closedAt.getTime())<=86400000;
}
