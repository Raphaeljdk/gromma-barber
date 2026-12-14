const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),ts=require("typescript"),crypto=require("node:crypto");
const load=(name,mocks={})=>{
 const src=fs.readFileSync(path.join(__dirname,"..",name),"utf8"),mod={exports:{}};
 new Function("require","module","exports",ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(n=>Object.hasOwn(mocks,n)?mocks[n]:require(n),mod,mod.exports);
 return mod.exports;
};
const credit=load("lib/gromma-ai/token-credits.ts",{"@/lib/prisma":{prisma:{}}});
const p=load("lib/gromma-ai/token-payments.ts",{"@/lib/prisma":{prisma:{}},"./token-credits":credit});
test("preço controlado no servidor e compra em pacotes válidos",()=>{
 assert.deepEqual(credit.purchaseQuote(1,999),{tokens:10000,amountCents:999});
 assert.deepEqual(credit.purchaseQuote(2,999),{tokens:20000,amountCents:1998});
 for(const qty of [0,-1,1.5,3,101,Infinity])assert.equal(credit.purchaseQuote(qty,999),null);
 assert.equal(credit.purchaseQuote(1,0),null);
});
test("franquia de 15 mil e 10 mil extras: consome os incluídos antes dos extras",()=>{
 assert.equal(credit.extraUsage(15000,15000),0);
 assert.equal(credit.extraUsage(22000,15000),7000);
 assert.equal(10000-credit.extraUsage(22000,15000),3000);
 assert.equal(10000-credit.extraUsage(21000,15000),4000);
});
const testOrder={id:"6a41183f-47d0-4ade-a34c-19cd423135fa",amountCents:1900,tokens:10000,providerChargeId:"123",paymentMethod:"pix",liveMode:true,paymentId:null};
const testCharge={myId:testOrder.id,galaxPayId:123,value:1900,mainPaymentMethodId:"pix",Transactions:[{galaxPayId:456,value:1900,status:"payedPix"}]};
test("Celcoin: valor, cobrança, modo PIX/cartão e captura integral",()=>{
 assert.deepEqual(p.classifyCharge(testCharge,testOrder),{state:"PAID",paymentId:"live:456"});
 for(const changes of [{value:1},{myId:"other"},{galaxPayId:222},{mainPaymentMethodId:"creditcard"},{payedOutsideGalaxPay:true},{Transactions:[{galaxPayId:456,value:1900,status:"pendingPix"}]},{Transactions:[{galaxPayId:456,value:1,status:"payedPix"}]},{Transactions:[{galaxPayId:456,value:1900,status:"payExternal"}]}]){
  assert.equal(p.classifyCharge({...testCharge,...changes},testOrder),null);
 }
 const card={...testOrder,paymentMethod:"creditcard"};
 assert.equal(p.classifyCharge({...testCharge,mainPaymentMethodId:"creditcard",Transactions:[{galaxPayId:456,value:1900,status:"authorized"}]},card),null);
 assert.deepEqual(p.classifyCharge({...testCharge,mainPaymentMethodId:"creditcard",Transactions:[{galaxPayId:456,value:1900,status:"captured"}]},card),{state:"PAID",paymentId:"live:456"});
 assert.deepEqual(p.classifyCharge({...testCharge,Transactions:[{galaxPayId:456,value:1900,status:"reversed"}]},{...testOrder,paymentId:"live:456"}),{state:"REVERSED",paymentId:"live:456"});
});
test("verificação do webhook Celcoin e host de checkout",()=>{
 assert.equal(p.validPaymentWebhook("secret","secret","54.232.59.251",true),true);
 assert.equal(p.validPaymentWebhook("secret","wrong","54.232.59.251",true),false);
 assert.equal(p.validPaymentWebhook("secret","secret","1.2.3.4",true),false);
 assert.equal(p.validPaymentWebhook("secret","secret","54.207.173.93",true),false);
 assert.equal(p.validPaymentWebhook("secret","secret","54.207.173.93",false),true);
 assert.equal(p.trustedCheckoutUrl("https://cel.cash/c/test"),"https://cel.cash/c/test");
 assert.equal(p.trustedCheckoutUrl("https://cel.cash.evil.test/c/test"),null);
 assert.equal(p.trustedCheckoutUrl("http://cel.cash/c/test"),null);
 assert.equal(p.canCheckout({liveMode:true},false),true);
 assert.equal(p.canCheckout({liveMode:true},true),false);
 assert.equal(p.canCheckout({liveMode:false},false),false);
 assert.equal(p.canCheckout({liveMode:false},true),true);
 assert.deepEqual(p.webhookReference({event:"transaction.updateStatus",Transaction:{chargeMyId:testOrder.id}}),{orderId:testOrder.id,paymentId:null});
 assert.equal(p.webhookReference({event:"company.cashOut",Charge:{myId:testOrder.id}}),null);
});
test("payload PIX e cartão não inclui informações do cartão",()=>{
 const customer={name:"Barbearia Teste", document:"12345678901",email:"teste@example.test"};
 const pix=p.chargePayload(testOrder,customer,new Date("2026-12-14T12:00:00Z"));
 assert.equal(pix.value,1900);assert.equal(pix.payday,"2026-12-14");assert.equal(pix.mainPaymentMethodId,"pix");
 assert.equal(pix.PaymentMethodCreditCard,undefined);
 const card=p.chargePayload({...testOrder,paymentMethod:"creditcard"},customer,new Date("2026-12-14T12:00:00Z"));
 assert.deepEqual(card.PaymentMethodCreditCard,{qtdInstallments:1});
 assert.equal(card.PaymentMethodPix,undefined);
});
test("webhook repetido não duplica crédito, pendência não libera e estorno revoga",async()=>{
 const order={...testOrder,barberShopId:"shop-A",status:"PENDING"};
 let writes=0,audits=0,locks=[];
 const orderTable={
  findUnique:async({where})=>where.id===order.id||(where.paymentId!==undefined&&where.paymentId===order.paymentId)?{...order}:null,
  findUniqueOrThrow:async()=>({...order}),
  update:async({data})=>{Object.assign(order,data);writes++;return {...order};},
 };
 const db={grommaAiTokenOrder:orderTable,adminAuditLog:{create:async()=>{audits++;}},$queryRaw:async(_,id)=>{locks.push(id);return [{id}]}};
 db.$transaction=async fn=>fn(db);
 const mod=load("lib/gromma-ai/token-payments.ts",{"@/lib/prisma":{prisma:db},"./token-credits":credit});
 let incoming={...testCharge,Transactions:[{galaxPayId:456,value:1900,status:"pendingPix"}]};
 const originalFetch=global.fetch;
 global.fetch=async(url)=>new Response(JSON.stringify(url.endsWith("/token")?{access_token:"mock-token"}:{Charges:[incoming]}),{status:200});
 try{
  const cfg={liveMode:true,id:"test-id",hash:"test-hash",base:"https://mock.example"};
  await mod.reconcileTokenPayment(cfg,order.id);assert.equal(writes,0);
  incoming={...incoming,Transactions:[{galaxPayId:456,value:1900,status:"payedPix"}]};
  await mod.reconcileTokenPayment(cfg,order.id);await mod.reconcileTokenPayment(cfg,order.id);
  assert.equal(order.status,"PAID");assert.equal(writes,1);assert.equal(audits,1);
  incoming={...incoming,Transactions:[{galaxPayId:456,value:1900,status:"chargeback"}]};
  await mod.reconcileTokenPayment(cfg,order.id);await mod.reconcileTokenPayment(cfg,order.id);
  assert.equal(order.status,"REVERSED");assert.equal(writes,2);assert.equal(audits,2);assert.ok(locks.every(id=>id==="shop-A"));
 }finally{global.fetch=originalFetch;}
});
test("saldo acumulado filtra os pedidos e consumo pela própria barbearia",async()=>{
 const db={barberShop:{findUniqueOrThrow:async({where})=>{assert.equal(where.id,"A");return {isDemo:false};}},
  grommaAiTokenOrder:{aggregate:async({where})=>{assert.deepEqual(where,{barberShopId:"A",status:"PAID",liveMode:true});return {_sum:{tokens:20000}};}},
  grommaAiUsage:{aggregate:async({where})=>{assert.deepEqual(where,{barberShopId:"A"});return {_sum:{extraTokens:7000}};}}};
 assert.equal(await credit.creditBalance("A",db),13000);
});
