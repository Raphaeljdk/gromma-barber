const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),ts=require("typescript");
const root=path.resolve(__dirname,".."),src=fs.readFileSync(path.join(root,"lib/professional-reports-model.ts"),"utf8"),mod={exports:{}};
new Function("module","exports",ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(mod,mod.exports);
const {ticket,professionalMargin,validReceipt}=mod.exports;
test("MC operacional deduz comissão e taxas; ticket usa denominador escolhido",()=>{assert.equal(professionalMargin(6000,2400,180),3420);assert.equal(professionalMargin(6000,2400,null),null);assert.equal(ticket(18000,2),9000);assert.equal(ticket(18000,3),6000);assert.equal(ticket(18000,0),null);});
test("recebimentos só integram relatórios quando conciliados",()=>{const d=new Date("2026-11-30T20:00:00Z");assert.equal(validReceipt(6000,{PIX:3000,CREDIT:3000},d.toISOString(),d),true);assert.equal(validReceipt(6000,{PIX:5000},d.toISOString(),d),false);assert.equal(validReceipt(6000,{PIX:-1,CREDIT:6001},d.toISOString(),d),false);});
