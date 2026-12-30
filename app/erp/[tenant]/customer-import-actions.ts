"use server";
import {prisma} from "@/lib/prisma";
import {requireTenantAccess} from "@/lib/tenant-auth";
import {parseCustomerPdfRows,parsePositionedCustomerPdf,parseCustomerTable,MAX_IMPORT_CUSTOMERS,type PdfCustomerCell,validateImportCustomer,importIdentityKeys,type ImportCustomer} from "@/lib/customer-pdf-import";
import {revalidatePath} from "next/cache";
import {createRequire} from "node:module";
import {dirname,join,sep} from "node:path";
type Preview={rows:ImportCustomer[];message:string};
type Result={imported:number;skipped:number;message:string};
function describe(parsed:{rows:ImportCustomer[];invalidFields:number;invalidNames:number},extra=""):Preview{
  if(parsed.rows.length>MAX_IMPORT_CUSTOMERS)return {rows:[],message:"Divida o arquivo em partes de até 2.500 clientes."};
  return {rows:parsed.rows,message:parsed.rows.length?parsed.rows.length+" candidatos. "+parsed.invalidFields+" campos opcionais inválidos foram deixados em branco; "+parsed.invalidNames+" linhas sem nome válido não foram incluídas. Revise e selecione a filial."+extra:"Nenhum cadastro reconhecido. Confira se existem colunas Nome e Telefone, E-mail ou CPF."};
}
async function authorize(tenant:string){
  const code=tenant.trim().toUpperCase();
  const viewer=await requireTenantAccess(code);
  const shop=await prisma.barberShop.findUnique({where:{tenantCode:code},select:{id:true,status:true,accessReleased:true}});
  if(!shop||shop.status!=="APPROVED"||!shop.accessReleased||(viewer.type==="TENANT"&&(viewer.barberShopId!==shop.id||!["OWNER","MANAGER"].includes(viewer.role))))throw Error("Acesso negado");
  return {shop,viewer,code};
}
export async function previewCustomerPdf(tenant:string,_previous:Preview,form:FormData):Promise<Preview>{
  let stage="authorization";
  try{
    await authorize(tenant);
    stage="file";
    const file=form.get("pdf");
    if(!(file instanceof File)||file.size===0||file.size>5_000_000)return {rows:[],message:"Selecione PDF, Excel ou CSV de até 5 MB."};
    const bytes=new Uint8Array(await file.arrayBuffer());
    if(new TextDecoder().decode(bytes.slice(0,5))!=="%PDF-"){
      stage="spreadsheet";
      const ext=file.name.toLowerCase().split(".").pop();
      if(!["xls","xlsx","csv"].includes(ext??""))return {rows:[],message:"Formato inválido. Use PDF, XLS, XLSX ou CSV."};
      const XLSX=await import("@e965/xlsx");
      const options={cellDates:true,raw:true,sheetRows:MAX_IMPORT_CUSTOMERS+2,sheets:0};
      let workbook;
      if(ext==="csv"){
        let csv:string;
        try{csv=new TextDecoder("utf-8",{fatal:true}).decode(bytes);}catch{csv=new TextDecoder("windows-1252").decode(bytes);}
        workbook=XLSX.read(csv,{...options,type:"string"});
      }else{
        const xls=bytes[0]===0xd0&&bytes[1]===0xcf&&bytes[2]===0x11&&bytes[3]===0xe0;
        const xlsx=bytes[0]===0x50&&bytes[1]===0x4b&&bytes[2]===0x03&&bytes[3]===0x04;
        if((ext==="xls"&&!xls)||(ext==="xlsx"&&!xlsx))return {rows:[],message:"O conteúdo da planilha não corresponde à extensão."};
        workbook=XLSX.read(bytes,{...options,type:"array"});
      }
      const sheet=workbook.Sheets[workbook.SheetNames[0]];
      if(!sheet)return {rows:[],message:"Planilha vazia."};
      const parsed=parseCustomerTable(XLSX.utils.sheet_to_json<unknown[]>(sheet,{header:1,defval:"",raw:true,blankrows:false}));
      return describe(parsed);
    }
    stage="reader";
    const {getDocument}=await import("pdfjs-dist/legacy/build/pdf.mjs");
    // Resolve relative to the installed package, including in Vercel's traced deployment.
    const requirePdf=createRequire(join(process.cwd(),"package.json"));
    const root=dirname(requirePdf.resolve("pdfjs-dist/package.json"));
    const task=getDocument({data:bytes,isEvalSupported:false,disableFontFace:true,useSystemFonts:false,
      stopAtErrors:false,cMapUrl:join(root,"cmaps")+sep,cMapPacked:true,
      standardFontDataUrl:join(root,"standard_fonts")+sep});
    stage="document";
    try{
      const doc=await task.promise;
      if(doc.numPages>100)return {rows:[],message:"Divida o documento em partes de até 100 páginas."};
      const lines:string[]=[];const pages:PdfCustomerCell[][]=[];
      for(let i=1;i<=doc.numPages;i++){
        const page=await doc.getPage(i);const text=await page.getTextContent();
        const cells:PdfCustomerCell[]=[];
        const groups=new Map<number,{x:number;text:string;width:number}[]>();
        for(const item of text.items){
          if(!("str" in item)||!item.str.trim())continue;
          cells.push({x:item.transform[4],y:item.transform[5],text:item.str,width:item.width});
          const y=Math.round(item.transform[5]/3)*3;
          const group=groups.get(y)??[];group.push({x:item.transform[4],text:item.str,width:item.width});groups.set(y,group);
        }
        for(const [,group] of [...groups].sort(([a],[b])=>b-a)){
          const sorted=group.sort((a,b)=>a.x-b.x);let line="";let end=0;
          for(const item of sorted){line+=(line?(item.x-end>10?"  ":" "):"")+item.text;end=item.x+item.width;}
          lines.push(line);
        }
        pages.push(cells);page.cleanup();
      }
      stage="parse";
      const positioned=parsePositionedCustomerPdf(pages);
      if(positioned)return describe(positioned," PDF com colunas divididas: datas ou campos não legíveis devem ser conferidos; prefira Excel.");
      const rows=parseCustomerPdfRows(lines);
      if(rows.length>MAX_IMPORT_CUSTOMERS)return {rows:[],message:"Foram encontrados mais de 2.500 registros. Divida o PDF para revisar todos."};
      return {rows,message:rows.length?rows.length+" candidatos. Revise os dados e selecione os clientes desejados.":"Nenhum cadastro reconhecido. Use PDF com texto selecionável e colunas Nome, Telefone e E-mail ou campos identificados. PDF digitalizado ainda não é suportado."};
    }finally{await task.destroy();}
  }catch(error){
    const name=error instanceof Error?error.name:"Unknown";
    const message=error instanceof Error?error.message:"";
    const kind=/worker|cannot find module|cannot find package|DOMMatrix|ENOENT/i.test(message)?"reader-unavailable":
      name==="PasswordException"?"password":name==="InvalidPDFException"?"invalid-pdf":stage;
    // Never record file contents, names, customer details or the original exception.
    console.warn("Customer PDF preview failed",{kind});
    return {rows:[],message:kind==="password"?"Este PDF está protegido por senha. Exporte uma cópia sem senha e tente novamente.":
      kind==="invalid-pdf"?"O arquivo PDF parece inválido ou incompleto. Exporte novamente.":
      kind==="reader-unavailable"||kind==="reader"?"Leitor de PDF temporariamente indisponível. Tente novamente ou contate o suporte.":
      kind==="spreadsheet"?"Não foi possível ler a planilha. Verifique o arquivo e exporte novamente.":
      kind==="authorization"?"Sem permissão para importar clientes nesta empresa.":
      "Não foi possível processar este PDF. Exporte uma cópia com texto selecionável ou contate o suporte."};
  }
}
export async function commitCustomerPdf(tenant:string,_previous:Result,form:FormData):Promise<Result>{
  try{
    const {shop,code,viewer}=await authorize(tenant);
    const unitId=String(form.get("unitId")??"");
    const raw=String(form.get("rows")??"");
    if(raw.length>4_000_000)throw Error("Limite excedido");
    const input:unknown=JSON.parse(raw);
    if(!Array.isArray(input)||input.length<1||input.length>MAX_IMPORT_CUSTOMERS)throw Error("Seleção inválida");
    const rows=input.map(validateImportCustomer);
    if(rows.some(r=>!r))return {imported:0,skipped:0,message:"Existem campos inválidos. Revise nome, CPF, telefone, e-mail e data de nascimento antes de continuar."};
    const result=await prisma.$transaction(async tx=>{
      // Serialize imports of a single tenant; no cross-tenant access.
      await tx.$queryRaw`select id from "BarberShop" where id=${shop.id} for update`;
      if(!await tx.barberShopUnit.findFirst({where:{id:unitId,barberShopId:shop.id,active:true},select:{id:true}}))throw Error("Filial inválida");
      const existing=await tx.customer.findMany({where:{barberShopId:shop.id},select:{name:true,phone:true,whatsapp:true,email:true,cpf:true,birthDate:true}});
      const known=new Set(existing.flatMap(c=>[...importIdentityKeys({name:c.name,phone:c.phone??"",email:c.email??"",cpf:c.cpf??"",birthDate:c.birthDate?.toISOString().slice(0,10)??""}),...importIdentityKeys({name:c.name,phone:c.whatsapp??"",email:"",cpf:"",birthDate:""})]));
      let skipped=0;const data=[];
      for(const row of rows as ImportCustomer[]){
        const keys=importIdentityKeys(row);
        if(keys.some(k=>known.has(k))){skipped++;continue;}
        keys.forEach(k=>known.add(k));
        data.push({barberShopId:shop.id,unitId,name:row.name,email:row.email||null,phone:row.phone||null,whatsapp:row.phone||null,cpf:row.cpf||null,address:row.address||null,birthDate:row.birthDate?new Date(row.birthDate+"T12:00:00Z"):null,active:true});
      }
      for(let i=0;i<data.length;i+=250)await tx.customer.createMany({data:data.slice(i,i+250)});
      await tx.adminAuditLog.create({data:{barberShopId:shop.id,adminEmail:viewer.email,action:"CUSTOMERS_PDF_IMPORTED",details:{unitId,imported:data.length,skipped}}});
      return {imported:data.length,skipped};
    },{isolationLevel:"Serializable",timeout:30000});
    revalidatePath("/erp/"+encodeURIComponent(code)+"/clientes");
    return {...result,message:result.imported+" clientes importados; "+result.skipped+" ignorados por possível duplicidade. Nenhum cadastro anterior foi alterado."};
  }catch{return {imported:0,skipped:0,message:"Importação não concluída. Confira a filial e os campos ou tente novamente."};}
}
