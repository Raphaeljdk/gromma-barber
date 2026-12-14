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
test("pagamento: valor, moeda, referência, modo e aprovação",()=>{
 const order={id:"order-1",amountCents:1900,liveMode:true};
 const payment={external_reference:"order-1",transaction_amount:19,currency_id:"BRL",live_mode:true,status:"approved"};
 assert.equal(p.classifyPayment(payment,order),"PAID");
 for(const tampered of [{transaction_amount:1},{currency_id:"USD"},{external_reference:"other"},{live_mode:false},{status:"pending"},{status:"rejected"}])assert.equal(p.classifyPayment({...payment,...tampered},order),null);
 assert.equal(p.classifyPayment({...payment,status:"refunded"},order),"REVERSED");
 assert.equal(p.classifyPayment({...payment,transaction_amount_refunded:1},order),"REVERSED");
});
test("webhook assinado e checkout restrito ao provedor",()=>{
 const sig="ts=123,v1="+crypto.createHmac("sha256","secret").update("id:123;request-id:request;ts:123;").digest("hex");
 assert.equal(p.validPaymentSignature("secret","123","request",sig),true);
 assert.equal(p.validPaymentSignature("secret","124","request",sig),false);
 assert.equal(p.validPaymentSignature("wrong","123","request",sig),false);
 assert.equal(p.trustedCheckoutUrl("https://www.mercadopago.com.br/checkout"),"https://www.mercadopago.com.br/checkout");
 assert.equal(p.trustedCheckoutUrl("https://www.mercadopago.com.br.evil.test/checkout"),null);
 assert.equal(p.trustedCheckoutUrl("http://www.mercadopago.com.br/checkout"),null);
 assert.equal(p.canCheckout({liveMode:true},false),true);
 assert.equal(p.canCheckout({liveMode:true},true),false);
 assert.equal(p.canCheckout({liveMode:false},false),false);
 assert.equal(p.canCheckout({liveMode:false},true),true);
});
