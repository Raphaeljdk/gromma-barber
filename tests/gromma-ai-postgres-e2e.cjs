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

const {bookWithGrommaAi}=load("lib/gromma-ai/booking.ts");
test("Gromma I.A. cria agendamento, comanda e item reais uma única vez no PostgreSQL isolado",async()=>{
 const shop=await prisma.barberShop.create({data:{tenantCode:"QAGROMMA",tradeName:"QA IA",document:"qa-ia",ownerName:"QA",email:"qa-ia@example.invalid",phone:"000",city:"Teste",state:"SP",status:"APPROVED",accessReleased:true}});
 try{
  const unit=await prisma.barberShopUnit.create({data:{barberShopId:shop.id,code:"QA",name:"QA",city:"Teste",state:"SP"}});
  const barber=await prisma.shopUser.create({data:{barberShopId:shop.id,unitId:unit.id,name:"QA",email:"qa-barber@example.invalid",role:"BARBER",active:true}});
  const service=await prisma.service.create({data:{barberShopId:shop.id,name:"Corte",price:50,durationMinutes:30}});
  const customer=await prisma.customer.create({data:{barberShopId:shop.id,name:"QA Cliente",phone:"(11) 99999-9999"}});
  const day=new Date(Date.now()+86400000*3).toISOString().slice(0,10);
  const proposal={serviceId:service.id,unitId:unit.id,barberId:barber.id,start:day+"T14:00:00-03:00",customerName:"QA Cliente",customerPhone:"5511999999999"};
  const conversation=await prisma.grommaAiConversation.create({data:{barberShopId:shop.id,pendingBooking:proposal}});
  const results=await Promise.allSettled([bookWithGrommaAi(shop.id,conversation.id,proposal),bookWithGrommaAi(shop.id,conversation.id,proposal)]);
  assert.equal(results.filter(x=>x.status==="fulfilled").length,1);
  const appointments=await prisma.appointment.findMany({where:{barberShopId:shop.id}});
  assert.equal(appointments.length,1);assert.equal(appointments[0].customerId,customer.id);
  const commands=await prisma.serviceCommand.findMany({where:{barberShopId:shop.id},include:{items:true}});
  assert.equal(commands.length,1);assert.equal(commands[0].appointmentId,appointments[0].id);assert.equal(commands[0].items.length,1);assert.equal(Number(commands[0].total),50);
  assert.equal(await prisma.customer.count({where:{barberShopId:shop.id}}),1);
  const another=await prisma.grommaAiConversation.create({data:{barberShopId:shop.id,pendingBooking:proposal}});
  await assert.rejects(bookWithGrommaAi(shop.id,another.id,proposal));
  assert.equal(await prisma.appointment.count({where:{barberShopId:shop.id}}),1);
 } finally {await prisma.barberShop.delete({where:{id:shop.id}});}
});
test.after(async()=>{await prisma.$disconnect();});
