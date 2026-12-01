import {spreadsheet} from "./report-export";
import {escapeXml} from "./accounting-kardex";
function clean(s:string){return s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,"");}
export function reportPdf(title:string,from:string,to:string,columns:string[],rows:string[][]){
 const escape=(s:string)=>s.replace(/[^\x20-\x7e\xa0-\xff]/g," ").replace(/([\\()])/g,"\\$1");
 const lines=rows.flatMap((r,i)=>["Registro "+(i+1),...r.flatMap((c,j)=>((columns[j]??"Campo")+": "+c.replace(/\s+/g," ")).match(/.{1,85}/g)??[""]), ""]);
 if(!lines.length)lines.push("Nenhum registro encontrado.");
 const pages:string[][]=[];for(let i=0;i<lines.length;i+=46)pages.push(lines.slice(i,i+46));
 const objects:string[]=["<< /Type /Catalog /Pages 2 0 R >>","","<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>"];
 const kids:number[]=[];
 for(const [i,page] of pages.entries()){
  const pageId=objects.length+1,contentId=pageId+1;kids.push(pageId);
  const stream="BT /F1 10 Tf 14 TL 42 800 Td "+["GROMMA | "+title,"Período: "+from+" a "+to,"Registros: "+rows.length,"Página "+(i+1)+" / "+pages.length,"",...page].map((line,j)=>(j?"T* ":"")+"("+escape(line)+") Tj").join("\n")+" ET";
  objects.push("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents "+contentId+" 0 R >>","<< /Length "+Buffer.byteLength(stream,"latin1")+" >>\nstream\n"+stream+"\nendstream");
 }
 objects[1]="<< /Type /Pages /Count "+kids.length+" /Kids ["+kids.map(id=>id+" 0 R").join(" ")+"] >>";
 let pdf="%PDF-1.4\n";const offsets=[0];objects.forEach((o,i)=>{offsets.push(Buffer.byteLength(pdf,"latin1"));pdf+=(i+1)+" 0 obj\n"+o+"\nendobj\n"});
 const start=Buffer.byteLength(pdf,"latin1");pdf+="xref\n0 "+offsets.length+"\n0000000000 65535 f \n"+offsets.slice(1).map(n=>String(n).padStart(10,"0")+" 00000 n \n").join("")+"trailer\n<< /Size "+offsets.length+" /Root 1 0 R >>\nstartxref\n"+start+"\n%%EOF\n";
 return Buffer.from(pdf,"latin1");
}
export function downloadReport(format:string,title:string,from:string,to:string,columns:string[],rows:string[][],filename:string){
 const x=(s:string)=>escapeXml(clean(s));
 const body=format==="pdf"?reportPdf(title,from,to,columns,rows):format==="xlsx"?spreadsheet([[title,from,to],columns,...rows].map(r=>r.map(clean))):Buffer.from('<?xml version="1.0" encoding="UTF-8"?><relatorio titulo="'+x(title)+'" de="'+x(from)+'" ate="'+x(to)+'"><colunas>'+columns.map(c=>"<coluna>"+x(c)+"</coluna>").join("")+'</colunas>'+rows.map(r=>"<registro>"+r.map(c=>"<campo>"+x(c)+"</campo>").join("")+"</registro>").join("")+"</relatorio>");
 const type=format==="pdf"?"application/pdf":format==="xlsx"?"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet":"application/xml; charset=utf-8";
 return new Response(new Uint8Array(body),{headers:{"Content-Type":type,"Content-Disposition":'attachment; filename="'+filename+'.'+format+'"',"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
}
