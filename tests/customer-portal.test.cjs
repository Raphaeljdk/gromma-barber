const test=require("node:test"), assert=require("node:assert/strict"), fs=require("node:fs"), path=require("node:path"), ts=require("typescript"), Module=require("node:module");
const source=p=>fs.readFileSync(path.resolve(__dirname,"..",p),"utf8");
function authWith(prisma){
 const mod=new Module("customer-portal-auth",module);
 mod.require=id=>{
 if(id==="next/headers")return {cookies:async()=>({get:()=>({value:"a".repeat(64)})})};
 if(id==="@/lib/prisma")return {prisma};
 if(id==="@/lib/totem-booking-model")return {validCpf:cpf=>cpf==="52998224725"};
 if(id==="@/lib/unit-operations-policy")return {isValidCnpj:cnpj=>cnpj==="11222333000181"};
 if(id==="@/lib/totem-config")return {phoneDigits:s=>s.replace(/\D/g,"")};
 return require(id);
 };
 mod._compile(ts.transpileModule(source("lib/customer-portal-auth.ts"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,"customer-portal-auth.js");
 return mod.exports;
}
test("passwords use random salts and reject wrong credentials",async()=>{
 const a=authWith({});const hash=await a.passwordHash("senha-teste123");assert.notEqual(hash,await a.passwordHash("senha-teste123"));assert.equal(await a.verifyPassword("senha-teste123",hash),true);assert.equal(await a.verifyPassword("senha-errada",hash),false);assert.equal(await a.verifyPassword("senha-teste123"),false);
});
test("session lookup is scoped to the company and active customer",async()=>{
 const queries=[];const a=authWith({customerPortalAccount:{findFirst:async q=>{queries.push(q);return null;}}});
 await a.portalAccount({id:"shop-a"});await a.portalAccount({id:"shop-b"});
 assert.deepEqual(queries.map(q=>[q.where.barberShopId,q.where.customer.barberShopId,q.where.customer.active]),[["shop-a","shop-a",true],["shop-b","shop-b",true]]);
 assert.equal(queries[0].where.sessionHash,queries[1].where.sessionHash);assert.ok(queries[0].where.sessionExpiry.gt instanceof Date);
});
test("identity uniqueness and customer-owned bookings are restricted by tenant",()=>{
 const schema=source("prisma/schema.prisma");for(const field of ["email","document","phone"])assert.ok(schema.includes("@@unique([barberShopId, "+field+"])"));
 const booking=source("lib/customer-portal-booking.ts");assert.match(booking,/barberShopId:shop\.id,customerId,source:"CUSTOMER_PORTAL"/);assert.match(booking,/tx\.barberShopUnit\.findFirst\(\{where:\{id:unitId,barberShopId:shop\.id/);assert.match(booking,/commandPayments\.some/);
 assert.match(source("app/barbearia/[tenant]/cliente/actions.ts"),/isolationLevel:"Serializable"/);
});
test("only admin can provision free full-feature owner pilot, without renewal date",()=>{
 const a=source("app/admin/(panel)/actions.ts");assert.match(a,/await requireAdmin\(\)/);assert.match(a,/if \(ownerPilot\) selectedPlan = "PRO"/);assert.match(a,/monthlyAmount = ownerPilot \? 0/);assert.match(a,/setupAmount = ownerPilot \? 0/);assert.match(a,/nextBillingAt: ownerPilot \? null/);
});
