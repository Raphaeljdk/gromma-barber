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
const {bookWithGrommaAi}=load("lib/gromma-ai/booking.ts");
const {changeCustomerAppointment}=load("lib/gromma-ai/customer-actions.ts");
const {reserveUsage,settleUsage}=load("lib/gromma-ai/usage.ts");
const {readUsageConfig,usageMonth}=load("lib/gromma-ai/usage-config.ts");
const {runGrommaAi, listAvailableSlots}=load("lib/gromma-ai/engine.ts");
const {whatsappReply}=load("lib/gromma-ai/whatsapp-chat.ts");
const {runGrommaAutomations}=load("lib/gromma-ai/automation-runner.ts");
const {claimDelivery,findVerifiedCustomer}=load("lib/gromma-ai/meta.ts");
test("real Postgres: booking + command, duplicate confirmation, isolation, reschedule, cancel, and event deduplication",async()=>{
 const key="QA-AI-"+Date.now();
 const shop=await prisma.barberShop.create({data:{tradeName:"AI QA",tenantCode:"QA_AI",document:key,ownerName:"QA",email:"qa@example.invalid",phone:"000",city:"Teste",state:"SP",status:"APPROVED",accessReleased:true}});
 const w=readWorkspace(shop.enabledFeatures);w.settings.openHour=8;w.settings.closeHour=20;
 await prisma.barberShop.update({where:{id:shop.id},data:{enabledFeatures:writeWorkspace(shop.enabledFeatures,w)}});
 try{
 const unit=await prisma.barberShopUnit.create({data:{barberShopId:shop.id,code:"QA",name:"QA",city:"Teste",state:"SP"}});
 const barber=await prisma.shopUser.create({data:{barberShopId:shop.id,unitId:unit.id,name:"QA",email:"qa@example.invalid",role:"BARBER"}});
 const service=await prisma.service.create({data:{barberShopId:shop.id,name:"Corte QA",price:50,durationMinutes:30}});
 const customer=await prisma.customer.create({data:{barberShopId:shop.id,unitId:unit.id,name:"Cliente QA",phone:"(11) 99999-1234"}});
 const d=new Date(Date.now()+86400000); d.setUTCHours(15,0,0,0);
 const proposal={unitId:unit.id,barberId:barber.id,serviceId:service.id,customerName:"Cliente QA",customerPhone:"5511999991234",start:d.toISOString()};
 const c=await prisma.grommaAiConversation.create({data:{barberShopId:shop.id,pendingBooking:proposal}});
 const booking=await bookWithGrommaAi(shop.id,c.id,proposal);
 assert.equal(await prisma.customer.count({where:{barberShopId:shop.id}}),1);
 assert.equal((await findVerifiedCustomer(shop.id,proposal.customerPhone)).customer.id,customer.id);
 assert.equal(await prisma.serviceCommand.count({where:{appointmentId:booking.appointmentId}}),1);
 await assert.rejects(bookWithGrommaAi(shop.id,c.id,proposal));
 let a=await prisma.appointment.findUniqueOrThrow({where:{id:booking.appointmentId}});
 const newStart=new Date(d.getTime()+3600000);
 const op={kind:"reschedule",appointmentId:a.id,originalStartsAt:a.startsAt.toISOString(),originalUpdatedAt:a.updatedAt.toISOString(),start:newStart.toISOString()};
 let current=await prisma.grommaAiConversation.update({where:{id:c.id},data:{pendingOperation:op}});
 await assert.rejects(changeCustomerAppointment(shop.id,"foreign",c.id,current.pendingOperation));
 a=await changeCustomerAppointment(shop.id,customer.id,c.id,current.pendingOperation);
 assert.equal(a.startsAt.toISOString(),newStart.toISOString());
 current=await prisma.grommaAiConversation.update({where:{id:c.id},data:{pendingOperation:{kind:"cancel",appointmentId:a.id,originalStartsAt:a.startsAt.toISOString(),originalUpdatedAt:a.updatedAt.toISOString()}}});
 a=await changeCustomerAppointment(shop.id,customer.id,c.id,current.pendingOperation);
 assert.equal(a.status,"CANCELED");
 assert.equal((await prisma.serviceCommand.findUnique({where:{appointmentId:a.id}})).status,"CANCELED");
 assert.ok(await claimDelivery(shop.id,"test:one","TEST"));
 assert.equal(await claimDelivery(shop.id,"test:one","TEST"),null);
 // Budget reservation is atomic and settles using provider token measurements.
 const cfg={...readUsageConfig(null),monthlyTokens:10000,monthlyRequests:2,inputRateCents:100,outputRateCents:200};
 const quota=await reserveUsage(shop.id,cfg,7000,500);
 assert.ok(quota);
 assert.equal(await reserveUsage(shop.id,cfg,7000,500),null);
 await settleUsage(quota,{prompt_tokens:1000,completion_tokens:200});
 const quota2=await reserveUsage(shop.id,cfg,7000,500);assert.ok(quota2);
 await settleUsage(quota2,{prompt_tokens:100,completion_tokens:50});
 assert.equal(await reserveUsage(shop.id,cfg,100,50),null);
 const totals=await prisma.grommaAiUsage.findUniqueOrThrow({where:{barberShopId_month:{barberShopId:shop.id,month:usageMonth()}}});
 assert.equal(totals.accountedTokens,1350);assert.equal(totals.inputTokens,1100);assert.equal(totals.outputTokens,250);assert.equal(totals.unsettled,0);
 // Signed provider API is mocked, but consent, delivery journal and candidates use real PostgreSQL.
 const date=new Date("2026-12-13T15:00:00Z");
 const currentShop=await prisma.barberShop.findUniqueOrThrow({where:{id:shop.id}});
 await prisma.barberShop.update({where:{id:shop.id},data:{enabledFeatures:{...currentShop.enabledFeatures,grommaAiSettings:{automations:{birthdayGreetings:true,confirmAppointments:true}},grommaAiAutomationConfig:{templates:{birthday:"birth_qa",confirmation:"confirm_qa"},birthdayMessage:"Parabéns!",sendStartHour:9,sendEndHour:18}}}});
 await prisma.customer.update({where:{id:customer.id},data:{birthDate:new Date("2000-12-13T12:00:00Z")}});
 const another=await prisma.customer.create({data:{barberShopId:shop.id,name:"Sem consentimento",phone:"11999991235",birthDate:new Date("2000-12-13T12:00:00Z")}});
 const reminder=await prisma.appointment.create({data:{barberShopId:shop.id,unitId:unit.id,barberId:barber.id,serviceId:service.id,customerId:customer.id,startsAt:new Date(date.getTime()+118*60000),endsAt:new Date(date.getTime()+148*60000),status:"SCHEDULED"}});
 const envKeys=["GROMMA_META_CONNECTIONS","META_GRAPH_VERSION","GROMMA_AI_AUTOMATIONS_ENABLED"],env=Object.fromEntries(envKeys.map(k=>[k,process.env[k]]));const originalFetch=global.fetch;let sent=[];
 try{
  process.env.GROMMA_META_CONNECTIONS=JSON.stringify([{shopId:shop.id,phoneNumberId:"123",wabaId:"456",accessToken:"test-fake-token-only-12345"}]);
  process.env.META_GRAPH_VERSION="v99.0";
  global.fetch=async(url,opts)=>{sent.push(JSON.parse(opts.body));return new Response(JSON.stringify({messages:[{id:"fake-"+sent.length}]}),{status:200});};
  process.env.GROMMA_AI_AUTOMATIONS_ENABLED="false";assert.equal((await runGrommaAutomations(date)).disabled,true);
  process.env.GROMMA_AI_AUTOMATIONS_ENABLED="true";
  assert.equal((await runGrommaAutomations(date)).accepted,0);
  await prisma.grommaAiContact.create({data:{barberShopId:shop.id,phone:proposal.customerPhone,utilityConsent:true,marketingConsent:true,consentEvidence:"QA explicit"}});
  const first=await runGrommaAutomations(date);
  assert.equal(first.accepted,2);assert.equal(sent.length,2);assert.ok(sent.every(x=>x.to===proposal.customerPhone));
  assert.equal((await runGrommaAutomations(date)).accepted,0);assert.equal(sent.length,2);
  // Recovery, repurchase and unpaid subscription reminders share real ERP data.
  await prisma.grommaAiContact.create({data:{barberShopId:shop.id,phone:"5511999991235",utilityConsent:true,marketingConsent:true,consentEvidence:"QA explicit"}});
  const past=new Date(date.getTime()-30*86400000);
  await prisma.appointment.create({data:{barberShopId:shop.id,unitId:unit.id,barberId:barber.id,serviceId:service.id,customerId:another.id,startsAt:past,endsAt:new Date(past.getTime()+1800000),status:"COMPLETED"}});
  const due=new Date(date.getTime()-86400000);
  const entry=await prisma.financialEntry.create({data:{barberShopId:shop.id,unitId:unit.id,type:"RECEIVABLE",status:"PENDING",category:"Clube de assinaturas",description:"QA",amount:50,dueDate:due}});
  const actual=await prisma.barberShop.findUniqueOrThrow({where:{id:shop.id}});
  const workspace=readWorkspace(actual.enabledFeatures);
  workspace.clubPlans.push({id:"plan-qa",name:"Clube QA",monthlyAmount:50,visitsPerMonth:2,benefits:"QA",active:true,createdAt:past.toISOString()});
  workspace.clubMembers.push({id:"member-qa",customerId:another.id,planId:"plan-qa",status:"PAST_DUE",startedAt:past.toISOString(),nextBillingAt:due.toISOString()});
  workspace.clubCharges.push({entryId:entry.id,memberId:"member-qa",customerId:another.id,planId:"plan-qa",planName:"Clube QA",startedAt:past.toISOString(),periodStart:past.toISOString(),periodEnd:date.toISOString()});
  workspace.serviceCatalogSettings[service.id]={ticketValue:null,repurchaseDays:30,category:"",startingFrom:false,hidden:false,walkIn:false};
  await prisma.barberShop.update({where:{id:shop.id},data:{enabledFeatures:writeWorkspace({...actual.enabledFeatures,grommaAiSettings:{automations:{delinquency:true,winback:true,serviceRepurchase:true}},grommaAiAutomationConfig:{templates:{delinquency:"debt_qa",winback:"winback_qa",repurchase:"repurchase_qa"},followupDays:[30,60,90],sendStartHour:9,sendEndHour:18}},workspace)}});
  const campaigns=await runGrommaAutomations(date);
  assert.equal(campaigns.accepted,3);assert.deepEqual(sent.slice(2).map(m=>m.template.name).sort(),["debt_qa","repurchase_qa","winback_qa"]);
  assert.equal((await runGrommaAutomations(date)).accepted,0);
  const day4=new Date(date.getTime()+3*86400000);
  assert.equal((await runGrommaAutomations(day4)).accepted,1);
  await prisma.financialEntry.update({where:{id:entry.id},data:{status:"PAID",paidAt:day4}});
  assert.equal((await runGrommaAutomations(new Date(date.getTime()+6*86400000))).accepted,0);
  assert.equal((await runGrommaAutomations(new Date(date.getTime()+30*86400000))).accepted,1);
  assert.equal((await runGrommaAutomations(new Date(date.getTime()+60*86400000))).accepted,1);
  const groqEnv=["GROQ_API_KEY","GROQ_MODEL","GROMMA_PUBLIC_ORIGIN"],groqOld=Object.fromEntries(groqEnv.map(k=>[k,process.env[k]]));
  try{
    process.env.GROQ_API_KEY="mock-key";process.env.GROQ_MODEL="mock-model";process.env.GROMMA_PUBLIC_ORIGIN="https://example.invalid";
    const data=await prisma.barberShop.findUniqueOrThrow({where:{id:shop.id}});
    await prisma.barberShop.update({where:{id:shop.id},data:{enabledFeatures:{...data.enabledFeatures,grommaAiSettings:{automations:{answerQuestions:true,subscriptionSales:true}},grommaAiUsageConfig:{monthlyTokens:1000000,monthlyRequests:100}}}});
    let action={action:"reply",reply:"Olá! Temos corte por R$ 50."};
    global.fetch=async(url,opts)=>{
      assert.equal(url,"https://api.groq.com/openai/v1/chat/completions");
      const req=JSON.parse(opts.body);assert.equal(req.model,"mock-model");assert.match(req.messages[0].content,/Corte QA/);
      return new Response(JSON.stringify({choices:[{message:{content:JSON.stringify(action)}}],usage:{prompt_tokens:100,completion_tokens:20}}),{status:200});
    };
    assert.equal((await runGrommaAi(shop.id,[],"Preço do corte?",{name:customer.name,phone:proposal.customerPhone})).reply,action.reply);
    const bot=await prisma.grommaAiConversation.findUniqueOrThrow({where:{whatsappKey:shop.id+":"+proposal.customerPhone}});
    action={action:"appointments",reply:""};
    assert.equal(typeof await whatsappReply(shop.id,bot,proposal.customerPhone,customer.name,"Meus horários"),"string");
    action={action:"subscription_buy",reply:"",planId:"plan-qa"};
    const invite=await whatsappReply(shop.id,bot,proposal.customerPhone,customer.name,"Quero contratar");
    assert.match(invite,/https:\/\/example\.invalid\/clube\/QA_AI\/[0-9a-f]{64}/);
    const updatedShop=await prisma.barberShop.findUniqueOrThrow({where:{id:shop.id}});
    assert.equal(readWorkspace(updatedShop.enabledFeatures).clubInvites.filter(i=>i.customerId===customer.id).length,1);
    action={action:"subscription_cancel",reply:""};
    const answer=await whatsappReply(shop.id,bot,proposal.customerPhone,customer.name,"Quero cancelar assinatura");
    assert.match(answer,/Nenhum plano foi cancelado automaticamente/);
    assert.equal((await prisma.grommaAiConversation.findUniqueOrThrow({where:{id:bot.id}})).status,"HUMAN");
    const tomorrow=new Date(Date.now()+3*86400000).toISOString().slice(0,10);
    const slots=await listAvailableSlots(shop.id,unit.id,service.id,tomorrow,barber.id);assert.ok(slots.length>0);
  }finally{for(const k of groqEnv){if(groqOld[k]===undefined)delete process.env[k];else process.env[k]=groqOld[k];}}


  await prisma.grommaAiContact.update({where:{barberShopId_phone:{barberShopId:shop.id,phone:proposal.customerPhone}},data:{marketingConsent:false,utilityConsent:false}});
  assert.equal((await runGrommaAutomations(date)).accepted,0);
 }finally{global.fetch=originalFetch;for(const k of envKeys){if(env[k]===undefined)delete process.env[k];else process.env[k]=env[k];}}

 }finally{await prisma.barberShop.delete({where:{id:shop.id}});await prisma.$disconnect();}
});
