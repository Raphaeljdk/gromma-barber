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
const {recordCommissionPayments}=load("app/erp/[tenant]/commission-payment-actions.ts");
const {saveTotemEditor}=load("app/erp/[tenant]/totem-settings-actions.ts");
const {readTotems}=load("lib/totem-config.ts");
const p=new URLSearchParams();
function form(values){
 const f=new FormData();for(const [k,v] of Object.entries({
    tenantCode:p.get("tenant"),start:"2024-01-01",end:"2024-01-31",
    paidDate:"2024-02-01",paymentMethod:"PIX",confirmPaid:"sim",
    expectedTotalCents:"3000",userIds:p.get("barber"),...values,
  }))f.set(k,String(v));return f;
}
async function submit(values={}){
  try{await recordCommissionPayments(form(values));assert.fail("redirect expected");}
  catch(error){if(!error.destination)throw error;
    return new URL(error.destination,"https://qa.local");
  }
}
test("a ação REAL persiste comissão, financeiro e auditoria no Postgres, impede duplicidade e isolamento",async()=>{
  process.env.COMMISSION_PAYMENTS_ENABLED="true";
  const marker=(Date.now().toString(36)+"-"+process.pid);
  const tenant="QA"+marker.replace(/[^A-Za-z0-9]/g,"").slice(-15).toUpperCase();
  const shop=await prisma.barberShop.create({data:{
    tenantCode:tenant,tradeName:"QA pagamento",document:"QA-COMMISSION-"+marker,
    ownerName:"QA",email:"qa-"+marker+"@example.invalid",phone:"000",
    city:"Teste",state:"SP",status:"APPROVED",accessReleased:true,
  }});
  const foreign=await prisma.barberShop.create({data:{
    tenantCode:"FOREIGN"+tenant,tradeName:"QA outro tenant",document:"QA-FOREIGN-"+marker,
    ownerName:"QA",email:"foreign-"+marker+"@example.invalid",phone:"000",
    city:"Teste",state:"SP",status:"APPROVED",accessReleased:true,
  }});
  try{
    const unit=await prisma.barberShopUnit.create({data:{
      barberShopId:shop.id,code:"QA",name:"Teste",city:"Teste",state:"SP",
    }});
    const owner=await prisma.shopUser.create({data:{
      barberShopId:shop.id,name:"Proprietário",email:"owner-"+marker+"@example.invalid",
      role:"OWNER",active:true,
    }});
    const barber=await prisma.shopUser.create({data:{
      barberShopId:shop.id,unitId:unit.id,name:"Profissional QA",
      email:"barber-"+marker+"@example.invalid",role:"BARBER",active:true,
    }});
    const foreignUser=await prisma.shopUser.create({data:{
      barberShopId:foreign.id,name:"Outro profissional",
      email:"foreign-worker-"+marker+"@example.invalid",role:"BARBER",active:true,
    }});
    const service=await prisma.service.create({data:{
      barberShopId:shop.id,name:"Serviço QA",price:100,durationMinutes:30,
    }});
    const at=new Date("2024-01-15T15:00:00.000Z");
    const paidAt=new Date("2024-01-15T16:00:00.000Z");
    const appointment=await prisma.appointment.create({data:{
      barberShopId:shop.id,unitId:unit.id,barberId:barber.id,serviceId:service.id,
      startsAt:at,endsAt:new Date(at.getTime()+30*60000),status:"COMPLETED",
    }});
    const command=await prisma.serviceCommand.create({data:{
      barberShopId:shop.id,unitId:unit.id,appointmentId:appointment.id,
      status:"CLOSED",closedAt:paidAt,total:100,subtotal:100,
      items:{create:[{kind:"SERVICE",description:"Serviço QA",quantity:1,unitPrice:100,total:100}]},
    }});
    const ws=readWorkspace(null);ws.settings.defaultCommissionPercent=30;
    ws.commandPayments.push({id:"qa-payment-"+marker,commandId:command.id,
      sessionId:"qa-cash",customerName:"Cliente QA",paidAt:paidAt.toISOString(),
      amounts:{CASH:0,DEBIT:0,CREDIT:0,PIX:10000,TRANSFER:0}});
    await prisma.barberShop.update({where:{id:shop.id},
      data:{enabledFeatures:writeWorkspace(null,ws)}});
    viewer={type:"TENANT",barberShopId:shop.id,role:"OWNER",
      email:owner.email,userId:owner.id};
    p.set("tenant",tenant);p.set("barber",barber.id);
    const [one,two]=await Promise.all([submit(),submit()]);
    const results=[one,two];assert.equal(results.filter(x=>x.searchParams.get("comissaoPagamentoOk")==="1").length,1);
    assert.equal(results.filter(x=>x.searchParams.has("comissaoPagamentoErro")).length,1);
    const receipts=await prisma.commissionPayment.findMany({where:{barberShopId:shop.id}});
    assert.equal(receipts.length,1);
    assert.equal(Number(receipts[0].gross),30);
    assert.equal(Number(receipts[0].net),30);
    assert.equal(receipts[0].userId,barber.id);
    const expenses=await prisma.financialEntry.findMany({where:{barberShopId:shop.id,category:"Comissões"}});
    assert.equal(expenses.length,1);assert.equal(Number(expenses[0].amount),30);
    assert.equal(expenses[0].status,"PAID");
    const logs=await prisma.adminAuditLog.findMany({where:{barberShopId:shop.id,
      action:"COMMISSION_PAYMENT_RECORDED"}});
    assert.equal(logs.length,1);
    assert.equal(logs[0].details.receiptId,receipts[0].id);
    assert.equal(logs[0].details.financialEntryId,expenses[0].id);
    const overlap=await submit({start:"2024-01-14",end:"2024-02-10"});
    assert.match(overlap.searchParams.get("comissaoPagamentoErro"),/sobreposto/);
    const notOurs=await submit({userIds:foreignUser.id});
    assert.match(notOurs.searchParams.get("comissaoPagamentoErro"),/outra empresa/);
    assert.equal(await prisma.financialEntry.count({where:{barberShopId:shop.id,category:"Comissões"}}),1);
    // Actual totem server action, isolated ephemeral PostgreSQL: save, reload,
    // preserve existing logo on edits, and reject unauthorized/invalid writes.
    await prisma.barberShop.update({where:{id:shop.id},data:{activePlan:"PRO"}});
    const logo=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a1XsAAAAASUVORK5CYII=","base64");
    function totemForm(changes={},includeLogo=false){
      const form=new FormData();
      for(const [key,value] of Object.entries({tenantCode:tenant,unitId:unit.id,name:"QA Totem",welcome:"Bem-vindo ao QA",enabled:"on",logoPosition:"right",logoSize:"150",backgroundMode:"gradient",background:"#123456",backgroundEnd:"#654321",gradientAngle:"225",surface:"#345678",accent:"#abcd12",text:"#ffffff",buttonTextMode:"custom",buttonText:"#111111",...changes}))form.set(key,value);
      if(includeLogo)form.set("logoFile",new Blob([logo],{type:"image/png"}),"qa.png");
      return form;
    }
    const first=await saveTotemEditor(totemForm({},true));assert.equal(first.ok,true,JSON.stringify(first));
    let current=await prisma.barberShop.findUniqueOrThrow({where:{id:shop.id}});
    const saved=readTotems(current.enabledFeatures)[unit.id];assert.equal(saved.logo,"data:image/png;base64,"+logo.toString("base64"));assert.equal(saved.backgroundMode,"gradient");assert.equal(saved.backgroundEnd,"#654321");assert.equal(saved.gradientAngle,225);assert.equal(saved.logoPosition,"right");assert.equal(saved.logoSize,150);assert.equal(saved.surface,"#345678");assert.equal(saved.buttonText,"#111111");assert.equal(saved.accent,"#abcd12");assert.equal(saved.enabled,true);
    assert.ok(readWorkspace(current.enabledFeatures).commandPayments.some(x=>x.commandId===command.id));
    assert.equal((await saveTotemEditor(totemForm({name:"QA Atualizado",background:"#223344"}))).ok,true);
    current=await prisma.barberShop.findUniqueOrThrow({where:{id:shop.id}});const second=readTotems(current.enabledFeatures)[unit.id];assert.equal(second.logo,saved.logo);assert.equal(second.token,saved.token);assert.equal(second.background,"#223344");assert.equal(second.name,"QA Atualizado");
    const invalid=totemForm();invalid.set("logoFile",new Blob(["not an image"],{type:"image/png"}),"bad.png");assert.equal((await saveTotemEditor(invalid)).ok,false);
    viewer={...viewer,role:"BARBER"};assert.equal((await saveTotemEditor(totemForm())).ok,false);viewer={...viewer,role:"OWNER"};
    current=await prisma.barberShop.findUniqueOrThrow({where:{id:shop.id}});assert.deepEqual(readTotems(current.enabledFeatures)[unit.id],second);
    process.env.SESSION_SECRET=require("node:crypto").randomBytes(32).toString("hex");
    const {confirmCheckin,listArrivals,findCheckout,rateVisit,suggestTip}=load("app/totem/[tenant]/[unit]/[token]/actions.ts");
    const access={tenant,unit:unit.id,token:second.token};
    const parts=new Intl.DateTimeFormat("en-GB",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());
    const part=k=>parts.find(p=>p.type===k).value;
    const dayStart=new Date(part("year")+"-"+part("month")+"-"+part("day")+"T00:00:00-03:00");
    const now=new Date(),start=new Date(Math.max(dayStart.getTime(),now.getTime()-60000));
    const c1=await prisma.customer.create({data:{barberShopId:shop.id,unitId:unit.id,name:"Cliente QA telefone",phone:"(11) 99000-4321"}});
    const c2=await prisma.customer.create({data:{barberShopId:shop.id,unitId:unit.id,name:"Cliente QA CPF",cpf:"529.982.247-25"}});
    const makeAppointment=customerId=>prisma.appointment.create({data:{barberShopId:shop.id,unitId:unit.id,customerId,barberId:barber.id,serviceId:service.id,startsAt:start,endsAt:new Date(now.getTime()+1800000),status:"CONFIRMED"}});
    const a1=await makeAppointment(c1.id),a2=await makeAppointment(c2.id);
    const listed=await listArrivals(access,{phone:"11990004321",cpf:""});assert.deepEqual(listed.data?.map(r=>r.id),[a1.id]);
    assert.equal((await confirmCheckin(access,{phone:"11990004321",cpf:"",code:a2.id})).ok,false);
    assert.equal((await confirmCheckin(access,{phone:"11990004321",cpf:"",code:a1.id})).ok,true);
    assert.equal((await confirmCheckin(access,{phone:"",cpf:"529.982.247-25",code:a2.id})).ok,true);
    assert.equal((await confirmCheckin(access,{phone:"11990004321",cpf:"",code:a1.id})).ok,false);
    assert.equal((await findCheckout(access,{phone:"11990004321",cpf:"",password:""})).ok,false);
    for(const id of [a1.id,a2.id])assert.equal((await prisma.appointment.findUniqueOrThrow({where:{id}})).status,"CHECKED_IN");
    const password="qa-only-"+marker;
    const {passwordHash}=load("lib/customer-portal-auth.ts");
    await prisma.customerPortalAccount.create({data:{barberShopId:shop.id,customerId:c1.id,email:"qa@example.invalid",document:"qa-only",phone:"11990004321",passwordHash:await passwordHash(password)}});
    const auth={phone:"11990004321",cpf:"",password};
    const product=await prisma.product.create({data:{barberShopId:shop.id,name:"Produto QA",salePrice:15}});
    const code="PRODUCT:"+product.id;
    const initialCheckout=await findCheckout(access,auth);
    assert.equal(initialCheckout.ok,true);
    assert.equal(initialCheckout.data.catalog.some(i=>i.code===code),false);
    await prisma.stockMovement.create({data:{barberShopId:shop.id,unitId:unit.id,type:"IN",productId:product.id,quantity:1}});
    const request={revision:initialCheckout.data.revision,code,price:15};
    assert.equal((await findCheckout(access,{...auth,request})).data.pending,product.name);
    assert.equal((await findCheckout(access,{...auth,request})).data.total,initialCheckout.data.total);
    const {addCommandItem}=load("app/erp/[tenant]/checkout-actions.ts");
    const approval=new FormData();
    for(const [key,val] of Object.entries({tenantCode:tenant,commandId:initialCheckout.data.id,quantity:"1",totemRequest:request.revision,catalogItem:code,sellerId:barber.id}))approval.set(key,val);
    await assert.rejects(addCommandItem(approval),e=>e.destination?.includes("checkoutOk=1"));
    await assert.rejects(addCommandItem(approval),e=>e.destination?.includes("checkoutError="));
    const refreshed=await findCheckout(access,auth);
    assert.equal(refreshed.data.total,initialCheckout.data.total+15);
    assert.equal(refreshed.data.pending,null);
    const duplicate=await prisma.customer.create({data:{barberShopId:shop.id,unitId:unit.id,name:"Cadastro duplicado",phone:"11990004321"}});
    const a3=await makeAppointment(duplicate.id);
    assert.equal((await confirmCheckin(access,{phone:"11990004321",cpf:"",code:""})).ok,false);
    assert.equal((await prisma.appointment.findUniqueOrThrow({where:{id:a3.id}})).status,"CONFIRMED");
    assert.equal((await confirmCheckin(access,{phone:"11990004321",cpf:"",code:a3.id})).ok,false,"Cadastro ambíguo exige recepção");
    // Simula a baixa após autenticação. A tentativa sem pagamento e a repetição
    // nunca devem registrar notas. O escopo é o mesmo da comanda de origem.
    await prisma.adminAuditLog.deleteMany({where:{barberShopId:shop.id,action:"TOTEM_ATTEMPT"}});
    const bill=refreshed.data;
    const rate=(proof=bill.feedback,score=5)=>rateVisit(access,bill.id,bill.expires,proof,score);
    const tip=(cents,proof=bill.tipProof)=>suggestTip(access,bill.id,bill.expires,proof,cents);
    assert.equal(await tip(100,bill.signature),false);
    assert.equal(await tip(100),true);
    assert.equal(await tip(0),true);
    const unchanged=await prisma.serviceCommand.findUniqueOrThrow({where:{id:bill.id}});
    assert.equal(Number(unchanged.total),bill.total);
    assert.equal(await rate(),false);
    await prisma.serviceCommand.update({where:{id:bill.id},data:{status:"CLOSED",closedAt:new Date()}});
    assert.equal(await rate(),false);
    assert.equal(await tip(100),false);
    const shopData=await prisma.barberShop.findUniqueOrThrow({where:{id:shop.id}});
    const paid=readWorkspace(shopData.enabledFeatures);
    paid.commandPayments.push({id:"test-receipt",commandId:bill.id,sessionId:"qa-session",customerName:"Cliente QA",paidAt:new Date().toISOString(),amounts:{PIX:bill.total}});
    await prisma.barberShop.update({where:{id:shop.id},data:{enabledFeatures:writeWorkspace(shopData.enabledFeatures,paid)}});
    assert.equal(await rate(bill.signature),false);
    assert.equal(await rate(bill.feedback,6),false);
    assert.equal(await rate(),true);
    assert.equal(await rate(),false);
    assert.equal(await prisma.centralItem.count({where:{shop:shop.id,kind:"rating",subject:bill.id}}),1);
    assert.equal(await prisma.centralItem.count({where:{shop:foreign.id,kind:"rating"}}),0);
    console.log("OK avaliação única após baixa e escopo por barbearia");
    const {customerPage}=load("lib/central.ts");
    const firstPage=await customerPage(shop.id,"Cliente QA telefone","Novo",1,new Date());
    assert.equal(firstPage.find(customer=>customer.id===c1.id).count,1);
    assert.equal((await customerPage(shop.id,"Cliente QA telefone","VIP",1,new Date())).length,0);
    assert.equal((await customerPage(foreign.id,"Cliente QA telefone","",1,new Date())).some(customer=>customer.id===c1.id),false);
    const {save}=load("app/erp/[tenant]/central/actions.ts");
    const central=async(data,status)=>assert.rejects(save(tenant,form(data)),err=>err.destination?.endsWith("status="+status));
    const original=viewer;
    const {slots,accessTotem}=load("lib/totem-booking.ts");
    const {offerCancelledSlot}=load("lib/central-waitlist.ts");
    const forWaiting=await prisma.customer.create({data:{barberShopId:shop.id,unitId:unit.id,name:"Reserva automática QA",phone:"11993336666"}});
    const ctx=await accessTotem(prisma,access);
    let choice,daySlot;
    for(let offset=7;offset<15&&!choice;offset++){
     daySlot=new Date(+dayStart+offset*86400000).toISOString().slice(0,10);
     choice=(await slots(prisma,ctx,service.id,barber.id,daySlot)).slots[0];
    }
    assert.ok(choice);
    const scheduled=new Date(daySlot+"T"+choice.time+":00-03:00");
    const vacated=await prisma.appointment.create({data:{barberShopId:shop.id,unitId:unit.id,customerId:c2.id,barberId:barber.id,serviceId:service.id,startsAt:scheduled,endsAt:new Date(+scheduled+1800000),status:"CONFIRMED"}});
    ctx.ws.waitlist.push({id:"wait",customerName:forWaiting.name,phone:forWaiting.phone,unitId:unit.id,serviceId:service.id,requestedDate:daySlot,notes:"",createdAt:new Date().toISOString()});
    await prisma.barberShop.update({where:{id:shop.id},data:{enabledFeatures:writeWorkspace(ctx.shop.enabledFeatures,ctx.ws)}});
    await central({op:"reserve",id:vacated.id,waiting:"wait"},"erro");
    await central({op:"reserve",id:vacated.id,waiting:"wait",consent:"on"},"salvo");
    await prisma.appointment.update({where:{id:vacated.id},data:{status:"CANCELED"}});
    assert.equal(await offerCancelledSlot(shop.id,tenant,vacated.id),true);
    assert.equal(await offerCancelledSlot(shop.id,tenant,vacated.id),false);
    assert.equal(await prisma.appointment.count({where:{barberShopId:shop.id,customerId:forWaiting.id,startsAt:scheduled,status:"CONFIRMED"}}),1);
    console.log("OK reserva automática autorizada sem repetição");
    const newSlot=await prisma.appointment.findFirstOrThrow({where:{customerId:forWaiting.id,barberShopId:shop.id},include:{command:true}});
    await central({op:"deposit",id:newSlot.id,amount:"20"},"salvo");
    const advance={op:"received",id:newSlot.id,expected:"2000",verified:"on",reference:"QA-transfer-1"};
    await central(advance,"salvo");
    await central(advance,"erro");
    const {checkoutSignature}=load("lib/kiosk-refresh.ts");
    const {beginCounter}=load("lib/counter.ts");
    const {confirmCounterPayment}=load("app/erp/[tenant]/checkout-actions.ts");
    const beforePay=await prisma.barberShop.findUniqueOrThrow({where:{id:shop.id}});
    const activeWs=readWorkspace(beforePay.enabledFeatures);
    activeWs.unitPolicies[unit.id]={...activeWs.unitPolicies[unit.id],legalDocument:"12345678000190",paymentMethods:["PIX"]};
    activeWs.cashSessions=[{id:"QA-CASH",unitId:unit.id,unitName:"QA",openedAt:new Date().toISOString(),openingCents:0,openedBy:owner.id}];
    await prisma.barberShop.update({where:{id:shop.id},data:{enabledFeatures:writeWorkspace(beforePay.enabledFeatures,activeWs)}});
    const testEnv={GROMMA_COUNTER_ENABLED:"true",CLUB_INTEGRATION_BRIDGE_ORIGIN:"https://bridge.example.invalid",CLUB_CHECKOUT_ORIGIN:"https://pay.example.invalid",CLUB_INTEGRATION_BRIDGE_TOKEN:"q".repeat(48),CLUB_INTEGRATION_UNITS:JSON.stringify([{tenant,unitId:unit.id,merchantCnpj:"12345678000190",payments:true}])};
    const oldFetch=global.fetch;
    let state="OPEN",expectedSplit;
    const commandForPayment=newSlot.command,expiry=Date.now()+60000;
    const proof=checkoutSignature({...commandForPayment,id:"charge:"+commandForPayment.id},expiry);
    try{
      Object.assign(process.env,testEnv);
      global.fetch=async(url,init)=>{
        const req=JSON.parse(init.body);
        assert.equal(req.amountCents,8500);assert.equal(req.unitId,unit.id);
        if(url.endsWith("/checkout")){expectedSplit=req.split;return Response.json({...req,status:"OPEN",checkoutUrl:"https://pay.example.invalid/q"})}
        return Response.json({...req,status:state,method:"PIX",transactionId:"QA-888",paidAt:new Date().toISOString(),split:{...expectedSplit,status:"SETTLED"}});
      };
      const begin=amount=>beginCounter(access,commandForPayment.id,expiry,proof,"PIX",amount,500);
      const confirm=()=>confirmCounterPayment(access,commandForPayment.id,expiry,proof);
      await assert.rejects(begin(5000));
      assert.equal(await begin(8500),"https://pay.example.invalid/q");
      assert.equal(await confirm(),"pending");
      state="SETTLED";
      assert.equal(await confirm(),"paid");
      assert.equal(await confirm(),"paid");
      const final=await prisma.serviceCommand.findUniqueOrThrow({where:{id:commandForPayment.id}});
      assert.equal(final.status,"CLOSED");
      assert.equal(await prisma.centralItem.count({where:{kind:"counterReceipt",shop:shop.id,subject:"QA-888"}}),1);
      assert.equal(await prisma.financialEntry.count({where:{barberShopId:shop.id,category:"Comandas",amount:80,status:"PAID"}}),1);
      const afterCounter=await prisma.barberShop.findUniqueOrThrow({where:{id:shop.id}});
      const counterWs=readWorkspace(afterCounter.enabledFeatures);
      const receipt=counterWs.commandPayments.find(r=>r.commandId===final.id);
      assert.equal(receipt.amounts.PIX,8000);assert.equal(receipt.amounts.ADVANCE,2000);
      assert.equal(load("lib/checkout.ts").sessionRevenueTotals("QA-CASH",counterWs.commandPayments).PIX,8000);
      const share=await load("lib/commission-calculation.ts").calculateCommission(prisma,shop.id,barber.id,new Date(+final.closedAt-50),new Date(+final.closedAt+50),30,30,{},[],{workspace:counterWs});
      assert.equal(Number(share.categories.SERVICE),30);
      process.env.GROMMA_COUNTER_SERVICE_SPLIT="true";
      await central({op:"splitOpt",id:unit.id,consent:"on"},"salvo");
      const secondSlot=await makeAppointment(c2.id);
      const serviceBill=await prisma.serviceCommand.create({data:{barberShopId:shop.id,unitId:unit.id,customerId:c2.id,appointmentId:secondSlot.id,status:"OPEN",total:100,subtotal:100,items:{create:{description:"Teste de repasse",kind:"SERVICE",unitPrice:100,total:100,quantity:1}}}});
      const nextProof=checkoutSignature({...serviceBill,id:"charge:"+serviceBill.id},expiry);
      global.fetch=async(url,init)=>{
        const req=JSON.parse(init.body);
        assert.equal(req.amountCents,10000);
        if(url.endsWith("/checkout")){
          expectedSplit=req.split;assert.equal(expectedSplit.barberId,barber.id);
          return Response.json({...req,status:"OPEN",checkoutUrl:"https://pay.example.invalid/second"});
        }
        return Response.json({...req,status:"SETTLED",method:"PIX",transactionId:"QA-889",paidAt:new Date().toISOString(),split:{...expectedSplit,status:"SETTLED"}});
      };
      await beginCounter(access,serviceBill.id,expiry,nextProof,"PIX",10000,0);
      assert.equal(await confirmCounterPayment(access,serviceBill.id,expiry,nextProof),"paid");
      const paidWs=readWorkspace((await prisma.barberShop.findUniqueOrThrow({where:{id:shop.id}})).enabledFeatures);
      assert.equal(paidWs.commandPayments.find(p=>p.commandId===serviceBill.id).serviceSettlement.cents,expectedSplit.amountCents);
      const afterSplit=await load("lib/commission-calculation.ts").calculateCommission(prisma,shop.id,barber.id,new Date(+final.closedAt-5),new Date(Date.now()+1000),30,30,{},[],{workspace:paidWs});
      assert.equal(afterSplit.lines.some(l=>l.commandId===serviceBill.id),false);
      delete process.env.GROMMA_COUNTER_SERVICE_SPLIT;
      console.log("OK comissão transferida excluída da folha manual");
      console.log("OK sinal, cobrança simulada, gorjeta, estoque e baixa idempotente");
    }finally{global.fetch=oldFetch;for(const name of Object.keys(testEnv))delete process.env[name]}
    viewer={...original,role:"BARBER",email:barber.email,userId:barber.id};
    await central({op:"course",title:"QA",question:"Teste",a:"1",b:"2",answer:"b"},"erro");
    const leaveDate=new Date(Date.now()+4*86400000).toISOString().slice(0,10);
    await central({op:"leave",id:leaveDate,note:"Folga QA"},"salvo");
    const leave=await prisma.centralItem.findFirstOrThrow({where:{shop:shop.id,kind:"leave",actor:barber.id}});
    await central({op:"approveLeave",id:leave.id},"erro");
    viewer=original;
    await central({op:"approveLeave",id:leave.id},"salvo");
    await central({op:"approveLeave",id:leave.id},"erro");
    const updatedShop=await prisma.barberShop.findUniqueOrThrow({where:{id:shop.id}});
    assert.equal(readWorkspace(updatedShop.enabledFeatures).agendaBlocks.filter(x=>x.barberId===barber.id&&x.reason==="Folga aprovada").length,1);
    await central({op:"course",title:"QA",question:"Teste",a:"1",b:"2",answer:"b"},"salvo");
    const course=await prisma.centralItem.findFirstOrThrow({where:{shop:shop.id,kind:"course"}});
    viewer={...original,role:"BARBER",email:barber.email,userId:barber.id};
    await central({op:"answer",id:course.subject,answer:"a"},"rever");
    await central({op:"answer",id:course.subject,answer:"b"},"salvo");
    assert.equal(await prisma.centralItem.count({where:{shop:shop.id,kind:"pass",actor:barber.id}}),1);
    viewer=original;
    const bankLine=load("lib/customer-reports-model.ts").dayKey(new Date())+";80,00;BANK-859";
    await central({op:"bank",unit:unit.id,verified:"on",csv:bankLine},"salvo");
    await central({op:"bank",unit:unit.id,verified:"on",csv:bankLine},"erro");
    assert.equal(await prisma.centralItem.count({where:{shop:shop.id,kind:"bankMatch"}}),1);
    const groupShop=await prisma.barberShop.findUniqueOrThrow({where:{id:shop.id}}),groupWs=readWorkspace(groupShop.enabledFeatures);
    const batch=[];
    for(const client of [c1,c2]){
      const memberId="qa-"+client.id;
      const entry=await prisma.financialEntry.create({data:{barberShopId:shop.id,unitId:unit.id,type:"RECEIVABLE",status:"PENDING",amount:38,description:"Clube",category:"Assinatura",dueDate:new Date()}});
      batch.push(entry.id);
      groupWs.clubMembers.push({id:memberId,customerId:client.id,planId:"qa",unitId:unit.id,status:"ACTIVE",startedAt:start.toISOString(),nextBillingAt:start.toISOString()});
      groupWs.clubCharges.push({entryId:entry.id,customerId:client.id,memberId,planId:"qa",planName:"Teste",startedAt:start.toISOString(),periodStart:start.toISOString(),periodEnd:start.toISOString()});
    }
    await prisma.barberShop.update({where:{id:shop.id},data:{enabledFeatures:writeWorkspace(groupShop.enabledFeatures,groupWs)}});
    const groupForm=form({op:"group",name:"Família QA",mode:"Familiar"});
    for(const client of [c1,c2])groupForm.append("members","qa-"+client.id);
    await assert.rejects(save(tenant,groupForm),e=>e.destination?.endsWith("status=salvo"));
    const group=await prisma.centralItem.findFirstOrThrow({where:{shop:shop.id,kind:"clubGroup"}});
    const batchForm=form({op:"receiveGroup",id:group.subject,amount:"75",reference:"QA-GROUP",verified:"on"});
    batch.forEach(id=>batchForm.append("bill",id));
    await assert.rejects(save(tenant,batchForm),e=>e.destination?.endsWith("status=erro"));
    batchForm.set("amount","76");
    await assert.rejects(save(tenant,batchForm),e=>e.destination?.endsWith("status=salvo"));
    assert.equal(await prisma.financialEntry.count({where:{barberShopId:shop.id,status:"PAID",id:{in:batch}}}),2);
    console.log("OK conciliação bancária e baixa familiar atômica");
    console.log("OK permissão do profissional, folga sem duplicação e avaliação Academy");
    if(process.env.GITHUB_ACTIONS==="true"&&process.env.RUNNER_OS==="Linux"){
      const os=require("node:os"),{execFileSync}=require("node:child_process");
      const image=execFileSync("docker",["image","ls","--format","{{.Repository}}:{{.Tag}}"],{encoding:"utf8"});
      if(image.split("\n").includes("postgres:18")){
        const dir=fs.mkdtempSync(path.join(os.tmpdir(),"gromma-qa-"));
        try{
          const database=new URL(url),key=path.join(dir,"key");
          fs.writeFileSync(key,require("node:crypto").randomBytes(48).toString("hex"),{mode:0o600});
          execFileSync("bash",["ops/verified-backup.sh"],{stdio:"inherit",env:{
            PATH:process.env.PATH,HOME:process.env.HOME,PGHOST:"127.0.0.1",PGPORT:database.port||"5432",
            PGUSER:decodeURIComponent(database.username),PGPASSWORD:decodeURIComponent(database.password),
            PGDATABASE:database.pathname.slice(1),PGSSLMODE:"disable",BACKUP_KEY_FILE:key,BACKUP_DIR:dir}});
          assert.equal(fs.readdirSync(dir).filter(x=>x.endsWith(".dump.gpg")).length,1);
        }finally{fs.rmSync(dir,{recursive:true,force:true})}
      }
    }
    console.log("OK totem real: logo, gradiente, persistência, edição, permissões e check-in alternativo");
  }finally{
    await prisma.commissionPayment.deleteMany({where:{barberShopId:shop.id}});
    await prisma.barberShop.delete({where:{id:shop.id}});
    await prisma.barberShop.delete({where:{id:foreign.id}});
    await prisma.$disconnect();
    delete process.env.COMMISSION_PAYMENTS_ENABLED;
  }
});
