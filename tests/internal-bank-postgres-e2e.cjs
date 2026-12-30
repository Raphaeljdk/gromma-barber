const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const ts=require("typescript");
const {PrismaClient}=require("@prisma/client");

const url=process.env.DATABASE_URL||"";
if(process.env.GROMMA_TEST_ONLY_DATABASE!=="yes"||!/^(postgresql|postgres):\/\//.test(url)||
  !["127.0.0.1","localhost"].includes(new URL(url).hostname))
  throw new Error("Este teste somente funciona em PostgreSQL LOCAL efêmero de homologação.");

const prisma=new PrismaClient();
let viewer=null;
const cache=new Map();
const mocked={
  "@/lib/prisma":{prisma},
  "@/lib/tenant-auth":{requireTenantAccess:async()=>viewer},
  "next/cache":{revalidatePath:()=>{}},
  "next/navigation":{redirect:url=>{throw Object.assign(new Error("redirect"),{destination:url});}},
};
function load(relative){
  const filepath=path.join(__dirname,"..",relative);
  if(cache.has(filepath))return cache.get(filepath);
  const compiled=ts.transpileModule(fs.readFileSync(filepath,"utf8"),{
    compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,
      esModuleInterop:true},fileName:filepath}).outputText;
  const result={exports:{}};cache.set(filepath,result.exports);
  const req=(name)=>{
    if(Object.hasOwn(mocked,name))return mocked[name];
    if(name.startsWith("@/")||name.startsWith(".")){
      const target=name.startsWith("@/")?path.join(__dirname,"..",name.slice(2)):
        path.resolve(path.dirname(filepath),name);
      for(const ext of [".ts",".tsx",".js"]){
        const candidate=target.endsWith(ext)?target:target+ext;
        if(fs.existsSync(candidate))return load(path.relative(path.join(__dirname,".."),candidate));
      }
    }
    return require(name);
  };
  new Function("require","module","exports",compiled)(req,result,result.exports);
  cache.set(filepath,result.exports);return result.exports;
}
const {readWorkspace,writeWorkspace}=load("lib/erp-workspace.ts");

const finance=load("app/erp/[tenant]/financial-setup-actions.ts");
const customerImport=load("app/erp/[tenant]/customer-import-actions.ts");
const {randomUUID}=require("node:crypto");
function form(values){const f=new FormData();for(const [k,v] of Object.entries(values))f.set(k,String(v));return f;}
async function submit(action,values){
 try{await action(form(values));assert.fail("redirect expected");}
 catch(e){if(!e.destination)throw e;return new URL(e.destination,"https://qa.local").searchParams;}
}
test("real PostgreSQL: two units and two tenants; bank registration, C6 conversion, routes, transfer, reconciliation and import",async()=>{
 const marker=randomUUID().slice(0,8).toUpperCase();
 const make=code=>prisma.barberShop.create({data:{tenantCode:code,tradeName:"QA",document:code,ownerName:"QA",email:code+"@example.invalid",phone:"0",city:"QA",state:"SP",status:"APPROVED",accessReleased:true}});
 const shop=await make("QA"+marker),other=await make("OTHER"+marker);
 const unit=(shopId,code)=>prisma.barberShopUnit.create({data:{barberShopId:shopId,code,name:code,city:"QA",state:"SP"}});
 try{
  const [a,b,c]=await Promise.all([unit(shop.id,"MATRIZ"),unit(shop.id,"FILIAL"),unit(other.id,"OUTRA")]);
  viewer={type:"TENANT",barberShopId:shop.id,role:"OWNER",email:"qa@example.invalid"};
  const tenantCode=shop.tenantCode;
  const read=async()=>readWorkspace((await prisma.barberShop.findUniqueOrThrow({where:{id:shop.id}})).enabledFeatures);
  const ws=readWorkspace(null);ws.financialBankRequests.push({id:"C6pending",name:"C6 original",bankCode:"336",bankName:"C6 Bank",agency:"1",account:"123-4",unitId:a.id,ownerCnpj:"",pixType:"",pixKey:"",requestedAt:new Date().toISOString()});
  await prisma.barberShop.update({where:{id:shop.id},data:{enabledFeatures:writeWorkspace(null,ws)}});
  assert.equal((await submit(finance.registerPendingBankInternally,{tenantCode,requestId:"C6pending"})).get("ok"),"salvo");
  const oldFetch=global.fetch;global.fetch=async()=>{throw Error("offline QA");};
  try{
    const fields={tenantCode,name:"C6 filial",bankCode:"336",agency:"1",account:"123-4",mode:"internal"};
    assert.equal((await submit(finance.createFinancialBankAccount,{...fields,unitId:b.id})).get("ok"),"salvo");
    assert.equal((await submit(finance.createFinancialBankAccount,{...fields,unitId:c.id})).get("erro"),"filial");
  }finally{global.fetch=oldFetch;}
  const w=await read(),dest=w.financialBankAccounts.find(x=>x.unitId===b.id);
  assert.ok(dest);assert.equal(w.financialBankAccounts.length,2);assert.equal(w.financialBankRequests[0].id,"C6pending");
  assert.ok(w.financialBankAccounts.every(x=>x.internalOnly&&!x.verifiedAt));
  assert.equal((await submit(finance.saveInternalReceivingAccounts,{tenantCode,unitId:a.id,account_PIX:dest.id})).get("erro"),"banco");
  assert.equal((await submit(finance.saveInternalReceivingAccounts,{tenantCode,unitId:a.id,account_PIX:"C6pending"})).get("ok"),"salvo");
  assert.equal((await submit(finance.saveInternalReceivingAccounts,{tenantCode,unitId:b.id,account_PIX:dest.id})).get("ok"),"salvo");
  const entry=await prisma.financialEntry.create({data:{barberShopId:shop.id,unitId:a.id,type:"RECEIVABLE",status:"PAID",amount:100,category:"QA",description:"QA recebido",paidAt:new Date()}});
  assert.equal((await submit(finance.reconcileInternalBankEntry,{tenantCode,entryId:entry.id,bankAccountId:dest.id,reference:"teste QA",confirmed:"1"})).get("erro"),"banco");
  assert.equal((await submit(finance.reconcileInternalBankEntry,{tenantCode,entryId:entry.id,bankAccountId:"C6pending",reference:"teste QA",confirmed:"1"})).get("ok"),"salvo");
  const transfer={tenantCode,from:"C6pending",to:dest.id,amount:"25.50",reference:"teste QA",confirmed:"1",transferKey:randomUUID()};
  assert.equal((await submit(finance.recordInternalBankTransfer,transfer)).get("ok"),"salvo");
  assert.equal((await submit(finance.recordInternalBankTransfer,transfer)).get("ok"),"salvo");
  assert.equal(await prisma.centralItem.count({where:{shop:shop.id,kind:"internalBankTransfer"}}),1);
  const data=[{name:"Maria Teste",phone:"11912345678",email:"cliente@example.invalid",cpf:"",birthDate:""}];
  const initial={imported:0,skipped:0,message:""};
  // Real PDF bytes, not a mocked text extraction.
  const stream="BT /F1 12 Tf 30 760 Td (Maria Teste | 11912345678 | cliente@example.invalid) Tj ET";
  const objects=["<< /Type /Catalog /Pages 2 0 R >>","<< /Type /Pages /Kids [3 0 R] /Count 1 >>","<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>","<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>","<< /Length "+Buffer.byteLength(stream)+" >>\nstream\n"+stream+"\nendstream"];
  let bytes="%PDF-1.4\n";const offsets=[0];
  for(const [i,obj] of objects.entries()){offsets.push(Buffer.byteLength(bytes));bytes+=(i+1)+" 0 obj\n"+obj+"\nendobj\n";}
  const xref=Buffer.byteLength(bytes);bytes+="xref\n0 6\n0000000000 65535 f \n"+offsets.slice(1).map(n=>String(n).padStart(10,"0")+" 00000 n \n").join("")+"trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n"+xref+"\n%%EOF";
  const pdfForm=new FormData();pdfForm.set("pdf",new File([bytes],"qa.pdf",{type:"application/pdf"}));
  const preview=await customerImport.previewCustomerPdf(tenantCode,{rows:[],message:""},pdfForm);
  assert.equal(preview.rows.length,1,preview.message);assert.equal(preview.rows[0].name,"Maria Teste");
  assert.equal(await prisma.customer.count({where:{barberShopId:shop.id}}),0);

  assert.equal((await customerImport.commitCustomerPdf(tenantCode,initial,form({unitId:c.id,rows:JSON.stringify(data)}))).imported,0);
  assert.equal((await customerImport.commitCustomerPdf(tenantCode,initial,form({unitId:b.id,rows:JSON.stringify(data)}))).imported,1);
  assert.equal((await customerImport.commitCustomerPdf(tenantCode,initial,form({unitId:a.id,rows:JSON.stringify(data)}))).skipped,1);
  assert.equal(await prisma.customer.count({where:{barberShopId:shop.id,unitId:b.id}}),1);
  assert.equal(await prisma.customer.count({where:{barberShopId:other.id}}),0);
  viewer={...viewer,barberShopId:other.id};
  assert.equal((await submit(finance.saveInternalReceivingAccounts,{tenantCode,unitId:a.id,account_PIX:"C6pending"})).get("erro"),"permissao");
  assert.equal((await customerImport.commitCustomerPdf(tenantCode,initial,form({unitId:a.id,rows:JSON.stringify(data)}))).imported,0);
 }finally{
  await prisma.centralItem.deleteMany({where:{shop:{in:[shop.id,other.id]}}});
  await prisma.barberShop.deleteMany({where:{id:{in:[shop.id,other.id]}}});
  await prisma.$disconnect();
 }
});
