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
const {unitPolicy,isValidCnpj}=load("lib/unit-operations-policy.ts");

const finance=load("app/erp/[tenant]/financial-setup-actions.ts");
const checkout=load("app/erp/[tenant]/checkout-actions.ts");
const reports=load("app/api/erp/[tenant]/finance-reports/route.ts");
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
  const owner=await prisma.shopUser.create({data:{barberShopId:shop.id,name:"QA owner",email:"qa@example.invalid",role:"OWNER"}});
  viewer={type:"TENANT",barberShopId:shop.id,role:"OWNER",email:"qa@example.invalid",userId:owner.id};
  const tenantCode=shop.tenantCode;
  const read=async()=>readWorkspace((await prisma.barberShop.findUniqueOrThrow({where:{id:shop.id}})).enabledFeatures);
  const ws=readWorkspace(null);ws.financialBankRequests.push({id:"C6pending",name:"C6 original",bankCode:"336",bankName:"C6 Bank",agency:"1",account:"123-4",unitId:a.id,ownerCnpj:"",pixType:"",pixKey:"",requestedAt:new Date().toISOString()});
  await prisma.barberShop.update({where:{id:shop.id},data:{enabledFeatures:writeWorkspace(null,ws)}});
  assert.equal((await submit(finance.registerPendingBankInternally,{tenantCode,requestId:"C6pending"})).get("erro"),"titularidade-nao-confirmada");
  const fields={tenantCode,name:"Itaú filial",bankCode:"341",agency:"1",account:"123-4"};
  assert.equal((await submit(finance.createFinancialBankAccount,{...fields,unitId:b.id})).get("erro"),"verificacao-indisponivel");
  assert.equal((await submit(finance.createFinancialBankAccount,{...fields,unitId:c.id})).get("erro"),"filial");
  assert.equal((await submit(finance.requestFinancialBankVerification,{...fields,unitId:b.id})).get("erro"),"verificacao-indisponivel");
  assert.equal((await read()).financialBankAccounts.length,0);
  // Existing internal ledger accounts, created before the new rule, retain history and bookkeeping.
  const legacy=await read();
  for(const [id,name,bankCode,unitId] of [["C6pending","C6 original","336",a.id],["itau-legacy","Itaú filial","341",b.id]]){
    legacy.financialBankAccounts.push({id,name,bankCode,bankName:name,agency:"1",account:"123-4",unitId,ownerCnpj:"",pixType:"",pixKey:"",active:true,internalOnly:true,verifiedAt:"",verificationReference:""});
  }
  legacy.unitPolicies[a.id]={...unitPolicy(legacy,a.id),internalReceivingAccounts:{PIX:"C6pending"}};
  legacy.unitPolicies[b.id]={...unitPolicy(legacy,b.id),internalReceivingAccounts:{PIX:"itau-legacy",CREDIT:"itau-legacy"}};
  await prisma.barberShop.update({where:{id:shop.id},data:{enabledFeatures:writeWorkspace(null,legacy)}});
  const w=await read(),dest=w.financialBankAccounts.find(x=>x.unitId===b.id);
  assert.ok(dest);assert.equal(w.financialBankAccounts.length,2);assert.equal(w.financialBankRequests[0].id,"C6pending");
  assert.ok(w.financialBankAccounts.every(x=>x.internalOnly&&!x.verifiedAt));
  assert.equal((await submit(finance.saveInternalReceivingAccounts,{tenantCode,unitId:a.id,account_PIX:dest.id})).get("erro"),"banco");
  assert.equal((await submit(finance.saveInternalReceivingAccounts,{tenantCode,unitId:a.id,account_PIX:"C6pending"})).get("erro"),"banco");
  assert.equal((await submit(finance.saveInternalReceivingAccounts,{tenantCode,unitId:b.id,account_PIX:dest.id,account_CREDIT:dest.id})).get("erro"),"banco");
  // Open actual cash sessions and record payments with distinct banks and units.
  for(const unit of [a,b])assert.equal((await submit(checkout.openCash,{tenantCode,unitId:unit.id,opening:"0"})).get("checkoutOk"),"1");
  const makeCommand=(unit,total)=>prisma.serviceCommand.create({data:{barberShopId:shop.id,unitId:unit.id,status:"OPEN",subtotal:total,total,items:{create:{kind:"SERVICE",description:"QA serviço "+unit.code,quantity:1,unitPrice:total,total}}}});
  const [commandA,commandB]=await Promise.all([makeCommand(a,110),makeCommand(b,70)]);
  const sessions=(await read()).cashSessions;
  const formA={tenantCode,commandId:commandA.id,sessionId:sessions.find(s=>s.unitId===a.id).id,expectedTotal:"11000",PIX:"110"};
  const formB={tenantCode,commandId:commandB.id,sessionId:sessions.find(s=>s.unitId===b.id).id,expectedTotal:"7000",PIX:"30",CREDIT:"40"};
  assert.equal((await submit(checkout.checkoutCommand,formA)).get("checkoutOk"),"1");
  assert.equal((await submit(checkout.checkoutCommand,formB)).get("checkoutOk"),"1");
  assert.ok((await submit(checkout.checkoutCommand,formB)).get("checkoutError"));
  const receipts=await prisma.financialEntry.findMany({where:{barberShopId:shop.id,type:"RECEIVABLE",status:"PAID"}});
  const ledger=await read();
  assert.equal(receipts.length,3);
  assert.deepEqual(receipts.filter(e=>e.unitId===a.id).map(e=>[Number(e.amount),ledger.financialEntryMetadata[e.id].bankAccountId,ledger.financialEntryMetadata[e.id].paymentMethod]),[[110,"C6pending","PIX"]]);
  assert.deepEqual(receipts.filter(e=>e.unitId===b.id).map(e=>[Number(e.amount),ledger.financialEntryMetadata[e.id].bankAccountId,ledger.financialEntryMetadata[e.id].paymentMethod]).sort((x,y)=>x[0]-y[0]),[[30,dest.id,"PIX"],[40,dest.id,"CREDIT"]]);
  const day=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
  const q=new URLSearchParams({view:"contas-receber",format:"xml",de:day,ate:day,data:"paid",filial:b.id,conta:dest.id,modalidade:"CREDIT"});
  const report=await reports.GET(new Request("https://qa.local/?"+q),{params:Promise.resolve({tenant:tenantCode})});
  assert.equal(report.status,200);
  const xml=await report.text();assert.match(xml,/Itaú filial/);assert.match(xml,/40.00/);assert.doesNotMatch(xml,/C6 original|110.00|30.00/);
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
  const XLSX=require("@e965/xlsx");const book=XLSX.utils.book_new();
  const rows=[["ID","Nome","Telefone","Email"],...Array.from({length:501},(_,i)=>[String(i+1),"Pessoa QA "+i,"11911112222","qa"+i+"@example.invalid"])];
  XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet(rows),"Clientes");
  const xlsForm=new FormData();xlsForm.set("pdf",new File([XLSX.write(book,{type:"buffer",bookType:"xls"})],"qa.xls"));
  const xlsPreview=await customerImport.previewCustomerPdf(tenantCode,{rows:[],message:""},xlsForm);
  assert.equal(xlsPreview.rows.length,501,xlsPreview.message);
  assert.equal(await prisma.customer.count({where:{barberShopId:shop.id}}),1);
  assert.equal((await customerImport.commitCustomerPdf(tenantCode,initial,form({unitId:c.id,rows:JSON.stringify(xlsPreview.rows)}))).imported,0);
  assert.equal((await customerImport.commitCustomerPdf(tenantCode,initial,form({unitId:a.id,rows:JSON.stringify(xlsPreview.rows)}))).imported,501);
  assert.equal((await customerImport.commitCustomerPdf(tenantCode,initial,form({unitId:a.id,rows:JSON.stringify(xlsPreview.rows)}))).skipped,501);
  assert.equal(await prisma.customer.count({where:{barberShopId:shop.id,unitId:a.id}}),501);
  assert.equal(await prisma.customer.count({where:{barberShopId:other.id}}),0);
  // A different CNPJ root is rejected even when a verification service is available.
  const companyCnpj="11222333000181",branchCnpj="12345678000195";
  assert.ok(isValidCnpj(companyCnpj)&&isValidCnpj(branchCnpj));
  assert.notEqual(companyCnpj.slice(0,8),branchCnpj.slice(0,8));
  const changed=await read();
  changed.unitPolicies[b.id]={...unitPolicy(changed,b.id),legalDocument:branchCnpj};
  const shopBefore=await prisma.barberShop.findUniqueOrThrow({where:{id:shop.id}});
  await prisma.barberShop.update({where:{id:shop.id},data:{document:companyCnpj,legalName:"QA Company",enabledFeatures:writeWorkspace(shopBefore.enabledFeatures,changed)}});
  const otherBank={tenantCode,unitId:b.id,name:"Outra conta filial",bankCode:"001",agency:"1",account:"55-5",pixType:"CNPJ",pixKey:branchCnpj};
  const oldFetch2=global.fetch;
  const oldUrl=process.env.BANK_ACCOUNT_VERIFIER_URL,oldToken=process.env.BANK_ACCOUNT_VERIFIER_TOKEN;
  process.env.BANK_ACCOUNT_VERIFIER_URL="https://qa-verifier.example.invalid/proof";
  process.env.BANK_ACCOUNT_VERIFIER_TOKEN="qa-only";
  let proofCalls=0,ownerOverride=branchCnpj;
  global.fetch=async(url,init)=>{
    if(String(url)!==process.env.BANK_ACCOUNT_VERIFIER_URL)throw Error("offline directory QA");
    proofCalls++;
    return new Response(JSON.stringify({...JSON.parse(init.body),ownerCnpj:ownerOverride,verified:true,pixOwnershipVerified:true,reference:"qa-proof"}));
  };
  try{
    assert.equal((await submit(finance.createFinancialBankAccount,otherBank)).get("erro"),"cnpj");
    assert.equal(proofCalls,0);
    const state=await read();
    state.unitPolicies[b.id].legalDocument=companyCnpj;
    await prisma.barberShop.update({where:{id:shop.id},data:{enabledFeatures:writeWorkspace(shopBefore.enabledFeatures,state)}});
    assert.equal((await submit(finance.createFinancialBankAccount,otherBank)).get("erro"),"pix");
    const validBank={...otherBank,pixKey:companyCnpj};
    assert.equal((await submit(finance.createFinancialBankAccount,validBank)).get("erro"),"titularidade-nao-confirmada");
    assert.equal((await read()).financialBankAccounts.length,2);
    ownerOverride=companyCnpj;
    assert.equal((await submit(finance.createFinancialBankAccount,validBank)).get("ok"),"salvo");
    const saved=await read();
    const newBank=saved.financialBankAccounts.find(x=>x.name===otherBank.name);
    assert.ok(newBank?.active&&!newBank.internalOnly&&newBank.verifiedAt);
    assert.equal(newBank.ownerCnpj,companyCnpj);
    assert.equal(newBank.unitId,b.id);
    assert.equal(saved.financialBankAccounts.find(x=>x.id==="C6pending").name,"C6 original");
    assert.equal(saved.financialBankRequests.length,1);
  }finally{
    global.fetch=oldFetch2;
    if(oldUrl===undefined)delete process.env.BANK_ACCOUNT_VERIFIER_URL;else process.env.BANK_ACCOUNT_VERIFIER_URL=oldUrl;
    if(oldToken===undefined)delete process.env.BANK_ACCOUNT_VERIFIER_TOKEN;else process.env.BANK_ACCOUNT_VERIFIER_TOKEN=oldToken;
  }
  viewer={...viewer,barberShopId:other.id};
  assert.equal((await submit(finance.saveInternalReceivingAccounts,{tenantCode,unitId:a.id,account_PIX:"C6pending"})).get("erro"),"permissao");
  assert.equal((await customerImport.commitCustomerPdf(tenantCode,initial,form({unitId:a.id,rows:JSON.stringify(data)}))).imported,0);
 }finally{
  await prisma.centralItem.deleteMany({where:{shop:{in:[shop.id,other.id]}}});
  await prisma.barberShop.deleteMany({where:{id:{in:[shop.id,other.id]}}});
  await prisma.$disconnect();
 }
});
