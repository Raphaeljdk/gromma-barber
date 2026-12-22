import {createHash} from "node:crypto";
import {clubIntegrationUnit,safeCheckoutUrl} from "./club-integration-config";
type Context={tenant:string;unitId:string;entryId:string;merchantCnpj:string;amountCents:number};
export const integrationReference=(c:Context,kind:"payment"|"nfse")=>"gromma-"+kind+"-"+createHash("sha256").update(JSON.stringify([c.tenant,c.unitId,c.entryId])).digest("hex");
async function bridge(c:Context,kind:"payments"|"fiscal",operation:string,extra:Record<string,unknown>={}){
 const enabled=clubIntegrationUnit(c.tenant,c.unitId,kind);
 if(!enabled||enabled.unit.merchantCnpj!==c.merchantCnpj||!Number.isSafeInteger(c.amountCents)||c.amountCents<=0)throw Error("Integração indisponível");
 const reference=integrationReference(c,kind==="payments"?"payment":"nfse");
 const response=await fetch(enabled.config.origin+"/v1/gromma/"+operation,{method:"POST",cache:"no-store",redirect:"error",signal:AbortSignal.timeout(10000),headers:{Authorization:"Bearer "+enabled.config.token,"Content-Type":"application/json","Idempotency-Key":reference},body:JSON.stringify({...extra,...c,reference,currency:"BRL"})});
 if(!response.ok)throw Error("Provedor indisponível");
 const raw:unknown=await response.json();
 if(!raw||typeof raw!=="object"||Array.isArray(raw))throw Error("Resposta inválida");
 const r=raw as Record<string,unknown>;
 if(r.reference!==reference||r.tenant!==c.tenant||r.unitId!==c.unitId||r.merchantCnpj!==c.merchantCnpj||r.amountCents!==c.amountCents||r.currency!=="BRL")throw Error("Resposta divergente");
 return {r,enabled,reference};
}
export async function createSubscriptionCheckout(c:Context,customer:{name:string;cpf:string|null;email:string|null}){
 const {r,enabled,reference}=await bridge(c,"payments","checkout",{customer});
 const url=safeCheckoutUrl(r.checkoutUrl,enabled.config.checkoutOrigin);
 if(r.status!=="OPEN"||!url)throw Error("Checkout inválido");
 return {url,reference};
}
export async function querySubscriptionSettlement(c:Context){
 const {r,reference}=await bridge(c,"payments","settlement");
 if(r.status!=="SETTLED")return null;
 const paidAt=typeof r.paidAt==="string"?new Date(r.paidAt):null;
 if(!paidAt||!Number.isFinite(paidAt.getTime())||paidAt.getTime()>Date.now()||typeof r.transactionId!=="string"||!/^[A-Za-z0-9_.:-]{1,150}$/.test(r.transactionId))throw Error("Liquidação inválida");
 return {reference,transactionId:r.transactionId,paidAt};
}
export async function issueSubscriptionDocument(c:Context,customer:{name:string;cpf:string|null;address:string|null},period:{start:string;end:string;planName:string;paidAt:string}){
 const {r,reference}=await bridge(c,"fiscal","nfse",{customer,period});
 if(r.status!=="AUTHORIZED")return null;
 if(typeof r.verificationKey!=="string"||!/^\d{50}$/.test(r.verificationKey)||typeof r.number!=="string"||!/^[A-Za-z0-9./-]{1,40}$/.test(r.number)||typeof r.pdfBase64!=="string"||r.pdfBase64.length>800000)throw Error("Documento fiscal inválido");
 const pdf=Buffer.from(r.pdfBase64,"base64");
 if(pdf.length>600000||pdf.subarray(0,5).toString()!=="%PDF-")throw Error("PDF inválido");
 return {reference,verificationKey:r.verificationKey,number:r.number,pdfBase64:pdf.toString("base64"),hash:createHash("sha256").update(pdf).digest("hex")};
}

export async function counterCheckout(c:Context,method:string,split:{barberId:string;amountCents:number}|null){
 const {r,enabled,reference}=await bridge(c,"payments","checkout",{channel:"TOTEM",method,split});
 const url=safeCheckoutUrl(r.checkoutUrl,enabled.config.checkoutOrigin);
 if(!url||r.method!==method||r.status!=="OPEN")throw Error("Checkout indisponível");
 return {reference,url}
}
export async function counterSettlement(c:Context,method:string,split:{barberId:string;amountCents:number}|null){
 const {r,reference}=await bridge(c,"payments","settlement");
 if(r.method!==method)throw Error("Método divergente");
 if(r.status==="EXPIRED"||r.status==="CANCELED")return {state:"expired" as const};
 if(r.status!=="SETTLED")return {state:"pending" as const};
 const paidAt=new Date(String(r.paidAt));
 if(!Number.isFinite(+paidAt)||+paidAt>Date.now()||typeof r.transactionId!=="string"||!/^[a-zA-Z0-9_.:-]{1,150}$/.test(r.transactionId))throw Error("Liquidação inválida");
 if(split){
 const share=r.split as Record<string,unknown>|null;
 if(share?.barberId!==split.barberId||share.amountCents!==split.amountCents||share.status!=="SETTLED")throw Error("Repasse pendente");
 }
 return {state:"paid" as const,reference,transactionId:r.transactionId,paidAt};
}