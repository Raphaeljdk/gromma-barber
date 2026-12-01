const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),ts=require("typescript");
const root=path.resolve(__dirname,".."),read=p=>fs.readFileSync(path.join(root,p),"utf8");
const mod={exports:{}};
new Function("module","exports",ts.transpileModule(read("lib/club-integration-config.ts"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(mod,mod.exports);
const {clubIntegrationConfig,clubIntegrationUnit,safeCheckoutUrl}=mod.exports;
const keys=["CLUB_INTEGRATION_BRIDGE_ORIGIN","CLUB_INTEGRATION_BRIDGE_TOKEN","CLUB_CHECKOUT_ORIGIN","CLUB_INTEGRATION_UNITS"];
function environment(fn){
 const saved=Object.fromEntries(keys.map(k=>[k,process.env[k]]));try{keys.forEach(k=>delete process.env[k]);fn();}finally{for(const k of keys){if(saved[k]===undefined)delete process.env[k];else process.env[k]=saved[k];}}
}
test("gateway and fiscal integration stay disabled without credentials",()=>environment(()=>{assert.equal(clubIntegrationConfig(),null);assert.equal(clubIntegrationUnit("SHOP","u1","payments"),null);}));
test("explicit unit flags, HTTPS and unique tenant/branch configuration",()=>environment(()=>{
 process.env.CLUB_INTEGRATION_BRIDGE_ORIGIN="https://bridge.example.test";
 process.env.CLUB_INTEGRATION_BRIDGE_TOKEN="x".repeat(32);
 process.env.CLUB_CHECKOUT_ORIGIN="https://pay.example.test";
 const unit={tenant:"SHOP",unitId:"u1",merchantCnpj:"12345678000199",payments:true,fiscal:false};
 process.env.CLUB_INTEGRATION_UNITS=JSON.stringify([unit]);
 assert.equal(clubIntegrationUnit("SHOP","u1","payments").unit.merchantCnpj,unit.merchantCnpj);
 assert.equal(clubIntegrationUnit("SHOP","u1","fiscal"),null);
 assert.equal(clubIntegrationUnit("OTHER","u1","payments"),null);
 assert.equal(clubIntegrationUnit("SHOP","u2","payments"),null);
 process.env.CLUB_INTEGRATION_UNITS=JSON.stringify([unit,unit]);assert.equal(clubIntegrationConfig(),null);
 process.env.CLUB_INTEGRATION_UNITS=JSON.stringify([unit]);process.env.CLUB_INTEGRATION_BRIDGE_ORIGIN="http://bridge.example.test";assert.equal(clubIntegrationConfig(),null);
}));
test("checkout cannot redirect to a different or insecure origin",()=>{
 const origin="https://pay.example.test";
 assert.equal(safeCheckoutUrl(origin+"/checkout/123",origin),origin+"/checkout/123");
 for(const url of ["http://pay.example.test/x","https://pay.example.test.evil.test/x","https://evil.test/x","https://user:pass@pay.example.test/x","javascript:alert(1)"])assert.equal(safeCheckoutUrl(url,origin),null);
});
test("runner requires an authenticated cron, paid entries for fiscal, verified settlement and serializable updates",()=>{
 const cron=read("app/api/cron/club-integrations/route.ts"),runner=read("lib/club-integration-runner.ts"),bridge=read("lib/club-integration-bridge.ts");
 assert.match(cron,/timingSafeEqual/);assert.match(cron,/secret.length<32/);assert.match(runner,/entry.status==="PAID"&&entry.paidAt&&unit.fiscal/);
 assert.match(runner,/status:"PENDING",amount:entry.amount/);assert.match(runner,/isolationLevel:"Serializable"/);
 assert.match(bridge,/Idempotency-Key/);assert.match(bridge,/r.status!=="SETTLED"/);assert.match(bridge,/r.status!=="AUTHORIZED"/);assert.match(bridge,/r.amountCents!==c.amountCents/);
});
test("sidebar uses the same font and row sizing across all sectors",()=>{
 const css=read("app/gromma-sidebar-unified.css"),sidebar=read("components/erp-sidebar.tsx");
 assert.match(css,/font-size:12px!important;font-weight:400!important/);assert.match(css,/min-height:44px!important;font-size:13px!important/);
 assert.doesNotMatch(css,/data-sector=/);assert.match(sidebar,/<Icon size=\{16\} strokeWidth=\{1.7\}/);assert.match(read("app/layout.tsx"),/gromma-sidebar-unified.css/);
});
