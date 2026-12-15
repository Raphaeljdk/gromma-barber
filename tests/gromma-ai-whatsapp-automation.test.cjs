const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),ts=require("typescript"),crypto=require("node:crypto");
const load=(name,mocks={})=>{
 const source=fs.readFileSync(path.join(__dirname,"..",name),"utf8");
 const m={exports:{}};
 new Function("require","module","exports",ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(n=>Object.hasOwn(mocks,n)?mocks[n]:require(n),m,m.exports);
 return m.exports;
};
const p=load("lib/gromma-ai/policy.ts");
test("Meta HMAC rejects changed payload, missing key and forged signature",()=>{
 const body='{"object":"whatsapp_business_account"}',secret="test-only",sig="sha256="+crypto.createHmac("sha256",secret).update(body).digest("hex");
 assert.equal(p.validMetaSignature(body,sig,secret),true);
 assert.equal(p.validMetaSignature(body+" ",sig,secret),false);
 assert.equal(p.validMetaSignature(body,sig,""),false);
 assert.equal(p.validMetaSignature(body,"sha256=abc",secret),false);
});
test("normalization, explicit confirmation and revocation",()=>{
 assert.equal(p.brazilPhone("(11) 99999-1234"),"5511999991234");
 assert.equal(p.brazilPhone("+55 11 99999-1234"),"5511999991234");
 assert.equal(p.brazilPhone("123"),null);
 for(const s of ["CONFIRMO","sim, confirmo"," confirmo! "])assert.equal(p.isConfirmation(s),true);
 for(const s of ["não confirmo","confirme por mim","sim","cancelar"])assert.equal(p.isConfirmation(s),false);
 assert.equal(p.isOptOut("SAIR"),true);
 assert.equal(p.isOptOut("quero cancelar meu horário"),false);
});
test("delinquency dates are D+1, D+4, D+7, D+10, not due date or other days",()=>{
 assert.deepEqual(Array.from({length:11},(_,d)=>p.delinquencyCycle(d)),[null,0,null,null,1,null,null,2,null,null,3]);
 assert.equal(p.businessDay(new Date("2026-12-13T01:30:00Z")),"2026-12-12");
 assert.equal(p.dayDifference("2027-01-01","2026-12-31"),1);
});
test("templates disabled by default, custom inactivity periods validated, product intervals isolated",()=>{
 const {readAutomationConfig}=load("lib/gromma-ai/automation-config.ts");
 assert.deepEqual(readAutomationConfig(null).followupDays,[30,60,90]);
 assert.ok(Object.values(readAutomationConfig(null).templates).every(x=>x===""));
 const c=readAutomationConfig({grommaAiAutomationConfig:{templates:{birthday:"birthday_v1",confirmation:"bad name"},followupDays:[90,30,30,0,400],productRepurchaseDays:{p1:20,p2:-1},birthdayMessage:"Feliz aniversário!"}});
 assert.deepEqual(c.followupDays,[30,90]);assert.equal(c.templates.confirmation,"");assert.deepEqual(c.productRepurchaseDays,{p1:20});
 assert.equal(readAutomationConfig(null).birthdayMessage,"");
});
test("Meta registry fails closed for duplicate tenant or number",()=>{
 const {metaConnections}=load("lib/gromma-ai/meta.ts",{"@/lib/prisma":{prisma:{}},"./policy":p});
 const old=process.env.GROMMA_META_CONNECTIONS;
 try{
 const a={shopId:"s1",phoneNumberId:"123",wabaId:"456",accessToken:"test-only-token-123456789"};
 process.env.GROMMA_META_CONNECTIONS=JSON.stringify([a]);assert.equal(metaConnections().length,1);
 process.env.GROMMA_META_CONNECTIONS=JSON.stringify([a,{...a,shopId:"s2"}]);assert.equal(metaConnections().length,0);
 process.env.GROMMA_META_CONNECTIONS="not-json";assert.equal(metaConnections().length,0);
 }finally{if(old===undefined)delete process.env.GROMMA_META_CONNECTIONS;else process.env.GROMMA_META_CONNECTIONS=old;}
});
test("simulator confirmation regex accepts actual CONFIRMO and isolates WhatsApp conversations",()=>{
 const source=fs.readFileSync(path.join(__dirname,"../app/api/erp/[tenant]/gromma-ai/route.ts"),"utf8");
 const expression=source.match(/pending && (\/.*?\/i)\.test\(message\)/)[1];
 assert.equal(Function("return "+expression)().test("CONFIRMO"),true);
 assert.match(source,/whatsappKey: null/);
});

test("janela de campanha respeita horário local e não atravessa a madrugada",()=>{
 const {inSendWindow}=load("lib/gromma-ai/automation-config.ts");
 assert.equal(inSendWindow(new Date("2026-12-13T12:00:00Z"),"America/Sao_Paulo",9,18),true);
 assert.equal(inSendWindow(new Date("2026-12-13T21:00:00Z"),"America/Sao_Paulo",9,18),false);
 assert.equal(inSendWindow(new Date("2026-12-13T12:00:00Z"),"America/Sao_Paulo",22,8),false);
});
test("limites de uso, custo parametrizado e reserva conservadora",()=>{
 const {readUsageConfig,costMicros,tokenReservation,hasRates}=load("lib/gromma-ai/usage-config.ts");
 const c=readUsageConfig(null);assert.equal(c.monthlyTokens,250000);assert.equal(hasRates(c),false);
 const d=readUsageConfig({grommaAiUsageConfig:{inputRateCents:100,outputRateCents:200,monthlyTokens:-1}});
 assert.equal(d.monthlyTokens,250000);assert.equal(costMicros(1000,500,d),2000);assert.equal(hasRates(d),true);
 assert.ok(tokenReservation([{role:"user",content:"Olá"}],550).input>256);
});

test("credenciais Meta: criptografia autenticada, escopo por empresa e aprovação fechada por padrão",()=>{
 const m=load("lib/gromma-ai/meta-credentials.ts");
 const previous=process.env.GROMMA_META_ENCRYPTION_KEY, approval=process.env.META_EMBEDDED_SIGNUP_APPROVED;
 try {
  delete process.env.META_EMBEDDED_SIGNUP_APPROVED;assert.equal(m.embeddedApproved(),false);
  delete process.env.GROMMA_META_ENCRYPTION_KEY;assert.throws(()=>m.credentialKey());
  process.env.GROMMA_META_ENCRYPTION_KEY=crypto.randomBytes(32).toString("hex");
  const ctx=m.credentialContext("shop-a","12345","67890"),value="dummy-test-credential";
  const sealed=m.sealMeta(value,ctx);assert.notEqual(sealed,m.sealMeta(value,ctx));
  assert.equal(m.openMeta(sealed,ctx),value);assert.equal(sealed.includes(value),false);
  assert.throws(()=>m.openMeta(sealed,m.credentialContext("shop-b","12345","67890")));
  const parts=sealed.split(".");parts[1]=Buffer.alloc(16).toString("base64url");
  assert.throws(()=>m.openMeta(parts.join("."),ctx));
 } finally {
  if(previous===undefined)delete process.env.GROMMA_META_ENCRYPTION_KEY;else process.env.GROMMA_META_ENCRYPTION_KEY=previous;
  if(approval===undefined)delete process.env.META_EMBEDDED_SIGNUP_APPROVED;else process.env.META_EMBEDDED_SIGNUP_APPROVED=approval;
 }
});
