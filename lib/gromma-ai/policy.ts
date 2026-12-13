import { createHmac, timingSafeEqual } from "node:crypto";
export function safeEqual(a:string,b:string):boolean {
  const aa=Buffer.from(a),bb=Buffer.from(b);
  return aa.length===bb.length&&timingSafeEqual(aa,bb);
}
export function validMetaSignature(body:string,signature:string,secret:string):boolean {
  return !!secret&&safeEqual(signature,"sha256="+createHmac("sha256",secret).update(body).digest("hex"));
}
export function brazilPhone(value:string):string|null {
  const digits=value.replace(/\D/g,"");
  return /^55[1-9]\d{9,10}$/.test(digits)?digits:/^[1-9]\d{9,10}$/.test(digits)?"55"+digits:null;
}
export function businessDay(date:Date,zone="America/Sao_Paulo"):string {
  return new Intl.DateTimeFormat("en-CA",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit"}).format(date);
}
export function dayDifference(a:string,b:string):number {
  return Math.round((Date.parse(a+"T00:00:00Z")-Date.parse(b+"T00:00:00Z"))/86400000);
}
export function delinquencyCycle(days:number):number|null {
  return days>=1&&Number.isInteger(days)&&(days-1)%3===0?(days-1)/3:null;
}
export function isConfirmation(text:string):boolean {return /^\s*(confirmo|sim,?\s+confirmo)\s*[.!]?\s*$/i.test(text);}
export function isOptOut(text:string):boolean {return /^(sair|parar|stop|descadastrar|não quero receber mensagens|nao quero receber mensagens)[.!]?$/i.test(text.trim());}
