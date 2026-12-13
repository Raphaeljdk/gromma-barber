const test=require("node:test"), assert=require("node:assert/strict"), fs=require("node:fs"), ts=require("typescript"), Module=require("node:module"), path=require("node:path"), crypto=require("node:crypto");
function load(relative,mocks={}){
 const file=path.resolve(__dirname,"..",relative), mod=new Module(file,module);
 mod.filename=file;mod.paths=module.paths;const req=mod.require.bind(mod);mod.require=id=>id in mocks?mocks[id]:req(id);
 mod._compile(ts.transpileModule(fs.readFileSync(file,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,file);return mod.exports;
}
const meta=load("lib/gromma-ai/meta.ts");
test("assinatura Meta: corpo bruto, segredo errado e alteração rejeitados",()=>{
 const raw='{"object":"whatsapp_business_account"}',sig="sha256="+crypto.createHmac("sha256","secret").update(raw).digest("hex");
 assert.equal(meta.validMetaSignature(raw,sig,"secret"),true);
 for(const [body,signature,secret] of [[raw+" ",sig,"secret"],[raw,sig,"other"],[raw,null,"secret"],[raw,"sha256=abc","secret"],[raw,sig,""]])assert.equal(meta.validMetaSignature(body,signature,secret),false);
});
test("somente conta e número autorizados; mídia encaminhada; status ignorado",()=>{
 const value={metadata:{phone_number_id:"123"},messages:[{id:"a",from:"5511999999999",timestamp:String(Math.floor(Date.now()/1000)),type:"text",text:{body:"Oi"}},{id:"b",from:"5511999999999",timestamp:String(Math.floor(Date.now()/1000)),type:"image"}]};
 const body={object:"whatsapp_business_account",entry:[{id:"456",changes:[{field:"messages",value}]}]};
 assert.equal(meta.extractMessages(body,"wrong","123").length,0);
 assert.equal(meta.extractMessages(body,"456","wrong").length,0);
 const events=meta.extractMessages(body,"456","123");assert.equal(events.length,2);assert.equal(events[0].text,"Oi");assert.equal(events[1].unsupported,true);
 value.messages=[];value.statuses=[{id:"a",status:"delivered"}];assert.equal(meta.extractMessages(body,"456","123").length,0);
});
test("confirmação real só executada após proposta explícita; telefone é o do canal",async()=>{
 const booking={serviceId:"s",unitId:"u",barberId:"b",start:new Date(Date.now()+86400000).toISOString(),customerName:"Cliente",customerPhone:"5511999999999"};
 let saved=null,bookCalls=0,lastReply;
 const prisma={grommaAiMessage:{findMany:async()=>[],create:async({data})=>{lastReply=data.content}},grommaAiConversation:{update:async({data})=>{if("pendingBooking" in data)saved=data.pendingBooking}},service:{findFirst:async()=>({name:"Corte"})},barberShopUnit:{findFirst:async()=>({name:"Unidade"})},shopUser:{findFirst:async()=>({name:"Barbeiro"})},$transaction:async list=>Promise.all(list)};
 const {processConversation}=load("lib/gromma-ai/conversation.ts",{"@/lib/prisma":{prisma},"@/lib/gromma-ai/engine":{runGrommaAi:async()=>({...booking,customerPhone:"5511888888888",action:"book",confirmed:true}),getAvailableSlots:async()=>({available:true})},"@/lib/gromma-ai/booking":{isBookingProposal:v=>!!v,bookWithGrommaAi:async(_s,_id,p)=>{bookCalls++;assert.equal(p.customerPhone,booking.customerPhone);return {appointmentId:"real-id",status:"CONFIRMED",serviceName:"Corte",barberName:"Barbeiro",startsAt:booking.start}}},"next/cache":{revalidatePath(){}}});
 const ctx={shopId:"shop",tenantCode:"GROMMA",conversation:{id:"one",pendingBooking:null},identity:{name:"Cliente",phone:booking.customerPhone}};
 const first=await processConversation({...ctx,message:"quero agendar"});
 assert.equal(bookCalls,0);assert.equal(saved.customerPhone,booking.customerPhone);assert.match(first.reply,/CONFIRMO/);
 const second=await processConversation({...ctx,conversation:{id:"one",pendingBooking:saved},message:" CONFIRMO! "});
 assert.equal(bookCalls,1);assert.equal(second.appointmentId,"real-id");assert.match(lastReply,/real-id/);
 await processConversation({...ctx,message:"quero agendar",allowBooking:false});assert.equal(bookCalls,1);
});
