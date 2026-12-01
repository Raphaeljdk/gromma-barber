import {prisma} from "@/lib/prisma";
import {readWorkspace} from "@/lib/erp-workspace";
import {fiscalXmlMetadata,matchesFiscalDirection} from "@/lib/fiscal-xml-export";
export async function loadFiscalReport(shopId:string,from:string,to:string,direction:"entrada"|"saida"){
 const shop=await prisma.barberShop.findUniqueOrThrow({where:{id:shopId},select:{document:true,enabledFeatures:true,units:{select:{id:true}}}});
 const ws=readWorkspace(shop.enabledFeatures);
 const docs=[shop.document,...shop.units.map(u=>ws.unitPolicies[u.id]?.legalDocument??"")];
 const configured=docs.some(d=>/^\d{14}$/.test(d.replace(/\D/g,"")));
 const files=ws.accountingXmlDocuments.map(d=>d.xmlBase64);
 let truncated=false;
 if(direction==="entrada"){
  const archives=await prisma.adminAuditLog.findMany({where:{barberShopId:shopId,action:"STOCK_INVOICE_XML_ARCHIVED",AND:[{details:{path:["issueDate"],gte:from}},{details:{path:["issueDate"],lte:to}}]},select:{details:true},take:1001});
  truncated=archives.length>1000;
  for(const a of archives.slice(0,1000)){const d=a.details;if(d&&typeof d==="object"&&!Array.isArray(d)&&typeof d.xmlBase64==="string")files.push(d.xmlBase64);}
 }
 const found=new Map<string,{key:string;date:string;number:string;issuer:string;recipient:string;amount:number}>();
 for(const b64 of files){
  const xml=Buffer.from(b64,"base64").toString("utf8"),m=fiscalXmlMetadata(xml);
  if(!m||m.issueDate<from||m.issueDate>to||!matchesFiscalDirection(m,docs,direction))continue;
  const amount=Number(xml.match(/<(?:[\w.-]+:)?vNF>(\d+(?:\.\d+)?)<\/(?:[\w.-]+:)?vNF>/)?.[1]);
  if(!Number.isFinite(amount))continue;
  found.set(m.accessKey,{key:m.accessKey,date:m.issueDate,number:String(Number(m.accessKey.slice(25,34))),issuer:m.issuer,recipient:m.recipient,amount});
 }
 return {rows:[...found.values()].sort((a,b)=>b.date.localeCompare(a.date)||a.key.localeCompare(b.key)),configured,truncated};
}
export const fiscalColumns=["Emissão","Número","Chave NF-e","CNPJ emitente","CNPJ destinatário","Valor (R$)"];
export function fiscalRows(result:Awaited<ReturnType<typeof loadFiscalReport>>){return result.rows.map(r=>[r.date,r.number,r.key,r.issuer,r.recipient,r.amount.toFixed(2)]);}
