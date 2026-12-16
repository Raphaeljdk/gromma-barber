const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),ts=require("typescript"),Module=require("node:module");
const src=p=>fs.readFileSync(path.resolve(__dirname,"..",p),"utf8");
const mod=new Module("club-plan-contract-file",module);
mod._compile(ts.transpileModule(src("lib/club-plan-contract-file.ts"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,"club-plan-contract-file.js");
const read=mod.exports.readClubContractFile;
test("contract validates actual signature, limit and sanitized name",async()=>{
 const pdf=await read(new File(["%PDF-1.7\nexample"],"contrato atual.pdf",{type:"application/pdf"}));
 assert.equal(pdf.contentType,"application/pdf");assert.equal(pdf.fileName,"contrato atual.pdf");
 const png=await read(new File([Uint8Array.from([137,80,78,71,13,10,26,10,0,0,0,0])],"foto.png",{type:"image/png"}));assert.equal(png.contentType,"image/png");
 await assert.rejects(()=>read(new File(["<html>"],"fake.pdf",{type:"application/pdf"})),/Selecione/);
 await assert.rejects(()=>read(new File([new Uint8Array(3*1024*1024+1)],"big.pdf")),/3 MB/);
 assert.equal(await read(new File([],"")),null);
});
test("plan save and contract download remain tenant restricted",()=>{
 const a=src("app/erp/[tenant]/module-actions.ts"),r=src("app/api/erp/[tenant]/club-plan-contract/[planId]/route.ts");
 assert.match(a,/if \(after\) await after\(tx\)/);
 assert.match(a,/clubPlanContract\.upsert\(\{where:\{barberShopId_planId:\{barberShopId:shop\.id,planId\}\}/);
 assert.match(r,/viewer\.barberShopId!==shop\.id\|\|viewer\.role!=="OWNER"/);
 assert.match(r,/barberShopId_planId:\{barberShopId:shop\.id,planId\}/);
 assert.match(r,/private, no-store/);
});
test("dashboard has no-show and independent colored indicators",()=>{
 const b=src("components/erp-agenda-board.tsx");
 assert.match(b,/label: "Não compareceu",\s*tone: "red",\s*value: dayAppointments\.filter\(\(item\) => item\.status === "NO_SHOW"\)/);
 assert.match(b,/label: "Agendados",\s*tone: "green"/);
 assert.match(b,/label: "Finalizados",\s*tone: "gray"/);
 assert.match(b,/label: "Clientes com plano",\s*tone: "orange"/);
 assert.match(b,/label: "No local",\s*tone: "blue"/);
 assert.match(b,/planColor\(item\.planName,planNames\)/);
 assert.match(b,/agenda-kpi-dot/);
});
