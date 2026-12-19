const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const ts=require("typescript");
const root=path.resolve(__dirname,"..");
function load(file,mocks={},cache=new Map()){
  const target=path.join(root,file);
  if(cache.has(target))return cache.get(target);
  const compiled=ts.transpileModule(fs.readFileSync(target,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true},fileName:target}).outputText;
  const m={exports:{}};cache.set(target,m.exports);
  const req=(name)=>{
    if(Object.hasOwn(mocks,name))return mocks[name];
    if(name.startsWith("@/")||name.startsWith(".")){
      const absolute=name.startsWith("@/")?path.join(root,name.slice(2)):path.resolve(path.dirname(target),name);
      for(const ext of [".ts",".tsx",".js"])if(fs.existsSync(absolute+ext))return load(path.relative(root,absolute+ext),mocks,cache);
    }
    return require(name);
  };
  new Function("require","module","exports",compiled)(req,m,m.exports);
  cache.set(target,m.exports);return m.exports;
}
const model=load("lib/commercial-performance-model.ts");
test("quatro meses calendários, inclusive mudança de ano e fuso brasileiro",()=>{
  assert.deepEqual(model.fourMonths("2027-01"),["2026-10","2026-11","2026-12","2027-01"]);
  assert.equal(model.monthOf(new Date("2027-01-01T01:00:00Z")),"2026-12");
  assert.throws(()=>model.fourMonths("2026-13"));
});
test("metas em centavos, atingimento real sem dividir por zero, cinco metas mensais",()=>{
  assert.equal(model.goalCents("1500,50"),150050);
  assert.equal(model.goalCents(""),undefined);
  assert.throws(()=>model.goalCents("-1"));
  assert.throws(()=>model.goalCents("40.001"));
  assert.equal(model.attainment(15000,10000),150);
  assert.equal(model.attainment(100,0),null);
  assert.equal(model.GOAL_METRICS.length,5);
  assert.ok(model.GOAL_METRICS.some(x=>x.key==="subscriberSales"));
});
test("metas por pessoa e barbearia são independentes e preservam meses anteriores",()=>{
  let book=model.updateGoalBook({},"2026-11",null,{revenue:12300});
  book=model.updateGoalBook(book,"2026-12","a",{revenue:1000,subscriberSales:200});
  book=model.updateGoalBook(book,"2026-12","b",{revenue:2000});
  book=model.updateGoalBook(book,"2026-12",null,{revenue:9999});
  assert.equal(book["2026-11"].shop.revenue,12300);
  assert.equal(book["2026-12"].professionals.a.subscriberSales,200);
  assert.equal(book["2026-12"].professionals.b.revenue,2000);
  assert.equal(book["2026-12"].shop.revenue,9999);
});
test("vendas do assinante são subconjunto da receita; mensalidade não duplica venda",()=>{
  const month="2026-12";
  const sales=[
    {month,professionalId:"a",kind:"walkIn",category:"Corte",cents:5000,quantity:1,subscriber:true},
    {month,professionalId:"a",kind:"extra",category:"Barba",cents:2500,quantity:1,subscriber:true},
    {month,professionalId:"b",kind:"product",category:"Bebidas",cents:1000,quantity:2,subscriber:true},
    {month,professionalId:"a",kind:"subscription",category:"Clube",cents:10000,quantity:1,subscriber:true},
    {month,professionalId:null,kind:"subscription",category:"Clube",cents:20000,quantity:1},
    {month,professionalId:null,kind:"subscription",category:"Clube",cents:-2000,quantity:-1},
  ];
  const shop=model.summarizeSales([month],sales).months[month];
  const a=model.summarizeSales([month],sales,"a").months[month];
  assert.equal(shop.revenue,36500);
  assert.equal(shop.subscriberSales,8500);
  assert.equal(shop.services,7500);
  assert.equal(shop.products,1000);
  assert.equal(shop.subscription,28000);
  assert.equal(a.revenue,17500);
  assert.equal(a.subscriberSales,7500);
  assert.equal(a.extras,2500);
  assert.equal(model.serviceKind("corte","Corte","barba","Barba"),"extra");
  assert.equal(model.serviceKind("corte","Corte","corte","Corte"),"walkIn");
});
test("relatório usa recibo conciliado, atribui vendedor, verifica ciclo pago e usa rateio do pote",async()=>{
  const paid=new Date("2026-12-04T12:00:00Z"), closed=new Date("2026-12-10T12:00:00Z");
  const commands=[
    {id:"c1",total:80,closedAt:closed,customerId:"client",appointment:{id:"a1",barberId:"a",serviceId:"s",status:"COMPLETED",service:{name:"Corte"}},items:[{id:"i1",kind:"SERVICE",description:"Corte",total:50,quantity:1},{id:"i2",kind:"SERVICE",description:"Barba",total:20,quantity:1},{id:"i3",kind:"PRODUCT",description:"Pomada",total:30,quantity:1}]},
    {id:"unpaid",total:500,closedAt:closed,customerId:null,appointment:null,items:[]},
  ];
  const assertScope=q=>assert.equal(q.where.barberShopId,"tenant1");
  const prisma={
    shopUser:{findMany:async q=>{assertScope(q);return [{id:"a",name:"A",active:true,unitId:"u"},{id:"b",name:"B",active:true,unitId:"u"}]}},
    serviceCommand:{findMany:async q=>{assertScope(q);return commands}},
    financialEntry:{findMany:async q=>{assertScope(q);return [{id:"invoice",amount:100,paidAt:paid}]}},
    service:{findMany:async q=>{assertScope(q);return [{id:"s",name:"Corte"},{id:"extra",name:"Barba"}]}},
  };
  const ws={
    clubRefunds:[],clubCharges:[{entryId:"invoice",memberId:"m",periodStart:"2026-12-01T00:00:00-03:00",periodEnd:"2027-01-01T00:00:00-03:00",planName:"Clube"}],
    clubMembers:[{id:"m",customerId:"client",startedAt:"2026-12-01T00:00:00-03:00"}],clubSales:[{memberId:"m",sellerId:"a",at:"2026-12-01",id:"sale"}],
    serviceLines:[],productLines:[{itemId:"i3",productId:"p"}],productCategoryAssignments:{p:"COSMETICS"},productSellerAssignments:[{itemId:"i3",userId:"b"}],
    serviceCatalogSettings:{},bookedServices:[],commandPayments:[{commandId:"c1",paidAt:closed.toISOString(),amounts:{PIX:8000}}],
  };
  const {loadCommercialPerformance}=load("lib/commercial-performance.ts",{"@/lib/prisma":{prisma},"@/lib/subscription-commission-pool":{loadPotWindow:async()=>({}),calculateSubscriptionPot:async(db,id,workspace,start,end,ids)=>{
    assert.equal(id,"tenant1");assert.deepEqual(ids,["a","b"]);return {percent:40,potCents:4000,assignedCents:4000,distributions:{a:{sharePercent:75,amountCents:3000},b:{sharePercent:25,amountCents:1000}}};
  }}});
  const now=new Date("2026-12-14T18:00:00Z");
  const report=await loadCommercialPerformance("tenant1",ws,undefined,undefined,now);
  const m="2026-12";
  assert.equal(report.shop.months[m].revenue,18000);
  assert.equal(report.shop.months[m].subscriberSales,8000);
  assert.equal(report.shop.months[m].extras,1600);
  assert.equal(report.omitted,1);
  assert.equal(report.professionals[0].series.months[m].revenue,15600);
  assert.equal(report.professionals[1].series.months[m].subscriberSales,2400);
  assert.equal(report.professionals[0].series.pot[m].percent,75);
  const own=await loadCommercialPerformance("tenant1",ws,undefined,"a",now);
  assert.equal(own.shop,null);assert.deepEqual(own.professionals.map(p=>p.id),["a"]);
  assert.equal(own.professionals[0].series.months[m].revenue,15600);
  ws.clubRefunds=[{entryId:"invoice",status:"COMPLETED",completedAt:"2026-12-09T12:00:00Z"}];
  const refunded=await loadCommercialPerformance("tenant1",ws,undefined,undefined,now);
  assert.equal(refunded.shop.months[m].subscriberSales,0);
  assert.equal(refunded.shop.months[m].subscription,0);
});
test("gravação das metas: gestor autorizado, isolamento, auditoria e preservação de outras configurações",async()=>{
  let viewer={type:"TENANT",role:"MANAGER",userId:"manager",barberShopId:"tenant1",email:"manager@example.invalid"};
  const shop={id:"tenant1",status:"APPROVED",accessReleased:true,enabledFeatures:{existing:"preservar",operations:{rolePermissions:{}}}};
  const audits=[];
  const tx={barberShop:{findUnique:async()=>shop,update:async q=>{assert.equal(q.where.id,"tenant1");shop.enabledFeatures=q.data.enabledFeatures}},
    shopUser:{findFirst:async q=>{assert.equal(q.where.barberShopId,"tenant1");return q.where.id==="manager"?{role:"MANAGER"}:q.where.id==="a"?{id:"a"}:null}},
    adminAuditLog:{create:async q=>audits.push(q.data)}};
  const prisma={$transaction:async(fn,opts)=>{assert.equal(opts.isolationLevel,"Serializable");return fn(tx)}};
  const {savePerformanceGoals}=load("app/erp/[tenant]/performance-actions.ts",{"@/lib/prisma":{prisma},"@/lib/tenant-auth":{requireTenantAccess:async()=>viewer},"next/cache":{revalidatePath:()=>{}},"next/navigation":{redirect:url=>{throw Object.assign(new Error("redirect"),{url})},notFound:()=>{throw Error("notFound")}}});
  async function submit(scope,professional){
    const form=new FormData();for(const [k,v] of Object.entries({tenantCode:"ABC",month:"2026-12",scope,professional:professional??"",revenue:"1000",subscription:"200",extras:"",products:"",subscriberSales:"35.25"}))form.set(k,v);
    try{await savePerformanceGoals(form);assert.fail("redirect expected")}catch(e){if(e.url)return new URL(e.url,"https://example.invalid");throw e}
  }
  assert.equal((await submit("professional","a")).searchParams.get("ok"),"meta");
  assert.equal((await submit("shop")).searchParams.get("ok"),"meta");
  assert.equal(shop.enabledFeatures.existing,"preservar");
  assert.equal(shop.enabledFeatures.performanceGoals["2026-12"].professionals.a.subscriberSales,3525);
  assert.equal(shop.enabledFeatures.performanceGoals["2026-12"].shop.revenue,100000);
  assert.equal((await submit("professional","foreign")).searchParams.get("erro"),"meta");
  viewer={...viewer,role:"BARBER",userId:"a"};
  await assert.rejects(()=>submit("shop"),/notFound/);
  assert.equal(audits.length,2);
});
test("Skills utiliza chapéu de formatura e área profissional recebe apenas seu próprio ID",()=>{
  const read=p=>fs.readFileSync(path.join(root,p),"utf8");
  assert.match(read("components/erp-sidebar.tsx"),/skills: GraduationCap/);
  assert.match(read("components/erp-command-palette.tsx"),/id: "skills", label: "Skills", group: "Inteligência", icon: GraduationCap/);
  assert.match(read("app/erp/[tenant]/profissional/page.tsx"),/<PersonalPerformance shopId=\{shop.id\} professionalId=\{professional.id\}/);
});

test("recortes inclusivos em São Paulo e compatibilidade com links mensais",()=>{
 const now=new Date("2026-12-20T01:30:00Z");
 const r=model.reportDates("2024-02-29","2024-03-01",now);
 assert.equal(r.start.toISOString(),"2024-02-29T03:00:00.000Z");
 assert.equal(r.end.toISOString(),"2024-03-02T03:00:00.000Z");
 assert.equal(model.reportDates("2026-01","2026-12",now).endDay,"2026-12-19");
 for(const dates of [["2025-02-29","2025-03-01"],["2026-12-19","2026-12-18"],["2025-12","2026-12"],["2026-12-19","2026-12-20"]])assert.throws(()=>model.reportDates(...dates,now));
});
test("leitura temporária da comanda expira e não atravessa clientes, filiais ou empresas",t=>{
 const previous=process.env.SESSION_SECRET;
 t.after(()=>{if(previous===undefined)delete process.env.SESSION_SECRET;else process.env.SESSION_SECRET=previous});
 process.env.SESSION_SECRET="x".repeat(32);
 const {checkoutSignature,validCheckoutRead}=load("lib/kiosk-refresh.ts");
 const row={id:"1",unitId:"2",customerId:"3",appointmentId:null,barberShopId:"4"};
 const expires=Date.now()+60000,signature=checkoutSignature(row,expires);
 assert.ok(validCheckoutRead(row,expires,signature));
 for(const key of Object.keys(row))assert.ok(!validCheckoutRead({...row,[key]:"other"},expires,signature));
 assert.ok(!validCheckoutRead(row,0,checkoutSignature(row,0)));
 assert.ok(!validCheckoutRead(row,expires+1,signature));
});
