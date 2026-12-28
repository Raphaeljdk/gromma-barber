const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const read=p=>fs.readFileSync(path.join(__dirname,"..",p),"utf8");
test("fiscal navigation contains all approved sections and uses query-scoped links",()=>{
 const s=read("components/wlg-fiscal-center.tsx");
 for(const name of ["visao","emitidas","recebidas","processamento","config","automacoes","parceiro","contabilidade"])assert.ok(s.includes('["'+name+'"'));
 assert.match(s,/barberShopId:shopId,unitId:chosen.id,status:"CLOSED"/);
 assert.match(s,/unit.active&&\(!restrictedUnit\|\|unit.id===restrictedUnit\)/);
 assert.match(s,/Emissão bloqueada/);
 assert.match(s,/Não é fila de transmissão/);
 assert.doesNotMatch(s,/fetch\(|createWlgHomologationClient/);
});
test("wizard keeps the data fields, saves only through draft action and never collects secrets",()=>{
 const s=read("components/wlg-fiscal-setup.tsx");
 for(const step of ["Empresa","Tributação","Certificado","Integração","Homologação"])assert.ok(s.includes(step));
 assert.match(s,/action=\{saveWlgFiscalDraft\}/);assert.match(s,/validGroup\(0\)\|\|!validGroup\(1\)/);
 assert.doesNotMatch(s,/type="(?:file|password)"/);assert.match(s,/Emissão real bloqueada/);
});
test("legacy subscription and export paths respect assigned unit",()=>{
 assert.match(read("app/erp/[tenant]/financeiro-gromma-nf/exportar/route.ts"),/staff.unitId&&unitId!==staff.unitId/);
 assert.match(read("app/erp/[tenant]/club-invoice-actions.ts"),/current.unitId&&current.unitId!==entry.unitId/);
 assert.match(read("components/subscription-fiscal-center.tsx"),/r.entry.unitId===restrictedUnit/);
});
