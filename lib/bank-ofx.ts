export type OfxTransaction={id:string;date:string;cents:number;description:string};
export type OfxStatement={bank:string;account:string;transactions:OfxTransaction[]};
const field=(source:string,tag:string)=>source.match(new RegExp("<"+tag+"\\s*>\\s*([^<\\r\\n]+)","i"))?.[1]?.trim()??"";
export const bankDigits=(s:string)=>s.replace(/\D/g,"");
const normalize=(s:string)=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
export function parseOfx(source:string):OfxStatement{
 if(source.length>900000||/<!DOCTYPE|<!ENTITY/i.test(source)||!/<OFX\s*>/i.test(source)||!/<\/OFX\s*>/i.test(source))throw Error("OFX inválido");
 const statements=[...source.matchAll(/<STMTRS\s*>([\s\S]*?)<\/STMTRS\s*>/gi)];
 if(statements.length!==1)throw Error("Exporte uma única conta corrente");
 const body=statements[0][1],acct=body.match(/<BANKACCTFROM\s*>([\s\S]*?)<\/BANKACCTFROM\s*>/i)?.[1]??"";
 const bank=bankDigits(field(acct,"BANKID")),account=bankDigits(field(acct,"ACCTID"));
 if(!bank||!account||field(body,"CURDEF").toUpperCase()!=="BRL")throw Error("Conta ou moeda incompatível");
 const transactions:OfxTransaction[]=[],seen=new Set<string>();
 const raw=[...body.matchAll(/<STMTTRN\s*>([\s\S]*?)<\/STMTTRN\s*>/gi)];
 if(!raw.length||raw.length>2000||(body.match(/<STMTTRN\s*>/gi)??[]).length!==raw.length)throw Error("Movimentos inválidos");
 for(const row of raw){
  const id=field(row[1],"FITID"),stamp=field(row[1],"DTPOSTED").slice(0,8),amount=field(row[1],"TRNAMT");
  const date=stamp.slice(0,4)+"-"+stamp.slice(4,6)+"-"+stamp.slice(6,8);
  if(!id||id.length>200||seen.has(id)||!/^\d{8}$/.test(stamp)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date||!/^[-+]?\d{1,10}(?:\.\d{1,2})?$/.test(amount))throw Error("Transação inválida ou FITID repetido");
  const cents=Math.round(Number(amount)*100);if(!Number.isSafeInteger(cents)||cents===0)throw Error("Valor inválido");
  seen.add(id);transactions.push({id,date,cents,description:[field(row[1],"NAME"),field(row[1],"MEMO")].filter(Boolean).join(" ").slice(0,300)});
 }
 return {bank,account,transactions};
}
export function compatibleAccount(stmt:OfxStatement,bankCode:string,account:string){
 const bank=bankDigits(bankCode),acct=bankDigits(account);
 return !!bank&&!!acct&&bank.replace(/^0+/,"")===stmt.bank.replace(/^0+/,"")&&acct===stmt.account;
}
export function descriptionMatches(bankDescription:string,entryDescription:string){
 const a=normalize(bankDescription),b=normalize(entryDescription);
 // Exact normalized description or complete phrase with at least two meaningful tokens.
 if(b.length<8||b.split(" ").filter(t=>t.length>=3).length<2)return false;
 return (" "+a+" ").includes(" "+b+" ");
}
export type ReconcileEntry={id:string;date:string;cents:number;description:string;status:string};
export function uniqueMatches(transactions:OfxTransaction[],entries:ReconcileEntry[]){
 const proposals=transactions.map(t=>{
  const candidates=entries.filter(e=>e.date===t.date&&e.cents===Math.abs(t.cents)&&descriptionMatches(t.description,e.description));
  return {transaction:t,entry:candidates.length===1&&candidates[0].status==="PENDING"?candidates[0]:null};
 });
 const count=new Map<string,number>();for(const p of proposals)if(p.entry)count.set(p.entry.id,(count.get(p.entry.id)??0)+1);
 return proposals.map(p=>({...p,entry:p.entry&&count.get(p.entry.id)===1?p.entry:null}));
}
