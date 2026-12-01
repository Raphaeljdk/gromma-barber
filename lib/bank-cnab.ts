import {createHash} from "node:crypto";
export const cnabReference=(id:string)=>"G"+createHash("sha256").update(id).digest("hex").slice(0,14).toUpperCase();
const f=(line:string,start:number,end:number)=>line.slice(start-1,end);
const digits=(v:string)=>v.replace(/\D/g,"").replace(/^0+(?=\d)/,"");
const amount=(v:string)=>{if(!/^\d{15}$/.test(v))throw Error("Valor inválido");return Number(v);};
const day=(v:string)=>{const d=v.slice(4,8)+"-"+v.slice(2,4)+"-"+v.slice(0,2);if(!/^\d{8}$/.test(v)||!Number.isFinite(Date.parse(d))||new Date(d).toISOString().slice(0,10)!==d)throw Error("Data inválida");return d;};
export type CnabSettlement={reference:string;bankTitle:string;due:string;credit:string;nominal:number;paid:number;net:number;agency:string;account:string};
export function parseCnab240(source:string){
 const lines=source.replace(/^\uFEFF/,"").split(/\r\n|\n|\r/).filter(l=>l.length>0);
 if(lines.length<4||lines.length>2500||lines.some(l=>l.length!==240))throw Error("Somente CNAB 240");
 const head=lines[0],tail=lines.at(-1)!;
 const bank=f(head,1,3),cnpj=f(head,19,32);
 if(!/^\d{3}$/.test(bank)||! /^\d{14}$/.test(cnpj)||f(head,4,8)!=="00000"||f(head,18,18)!=="2"||f(head,143,143)!=="2"||f(tail,4,8)!=="99999"||lines.some(l=>f(l,1,3)!==bank)||Number(f(tail,24,29))!==lines.length)throw Error("Cabeçalho ou trailer inválido");
 const settlements:CnabSettlement[]=[],seen=new Set<string>();let ignored=0,lot="",sequence=0,lots=0,lotRecords=0;
 for(let i=1;i<lines.length-1;i++){
  const l=lines[i],type=f(l,8,8),id=f(l,4,7);
  if(type==="1"){if(lot||f(l,9,9)!=="T"||f(l,10,11)!=="01")throw Error("Lote não é retorno de cobrança");lot=id;sequence=0;lotRecords=1;lots++;continue;}
  if(!lot||id!==lot)throw Error("Lote inválido");
  lotRecords++;
  if(type==="5"){if(Number(f(l,18,23))!==lotRecords)throw Error("Quantidade de registros inválida");lot="";continue;}
  if(type!=="3"||Number(f(l,9,13))!==++sequence)throw Error("Sequência inválida");
  const segment=f(l,14,14);
  if(segment==="Y"){ignored++;continue;}
  if(segment!=="T")throw Error("Segmento não suportado");
  const u=lines[++i];lotRecords++;
  if(!u||f(u,4,8)!==lot+"3"||f(u,14,14)!=="U"||Number(f(u,9,13))!==++sequence||f(u,16,17)!==f(l,16,17))throw Error("Par T/U inválido");
  if(f(l,16,17)!=="06"){ignored++;continue;}
  const reference=f(l,59,73).trim().toUpperCase(),bankTitle=f(l,38,57).trim();
  if(!bankTitle||seen.has(bankTitle))throw Error("Título repetido ou vazio");
  seen.add(bankTitle);
  const agency=f(l,18,22),account=f(l,24,35)+f(l,36,36).trim();
  if(!/^\d{5}$/.test(agency)||! /^\d{12,13}$/.test(account))throw Error("Conta não suportada");
  const nominal=amount(f(l,82,96)),paid=amount(f(u,78,92)),net=amount(f(u,93,107));
  const due=day(f(l,74,81)),credit=day(f(u,146,153));
  if(!nominal||!paid||!net||net>paid||f(l,131,132)!=="09"||paid!==nominal||net!==paid||!/^0+$/.test(f(u,18,77))||!/^0+$/.test(f(u,108,137))){ignored++;continue;}
  settlements.push({reference,bankTitle,due,credit,nominal,paid,net,agency,account});
 }
 if(lot||!lots||Number(f(tail,18,23))!==lots)throw Error("Trailer inválido");
 return {bank,cnpj,settlements,ignored};
}
export function cnabAccountMatches(row:Pick<CnabSettlement,"agency"|"account">,agency:string,account:string){
 return !!digits(agency)&&!!digits(account)&&digits(row.agency)===digits(agency)&&digits(row.account)===digits(account);
}
