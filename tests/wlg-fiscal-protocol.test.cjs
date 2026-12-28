const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),ts=require("typescript");
const read=p=>fs.readFileSync(path.join(__dirname,"..",p),"utf8");
const compiled=ts.transpileModule(read("lib/wlg-fiscal-protocol.ts"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const mod={exports:{}};new Function("exports","module",compiled)(mod.exports,mod);
const {readWlgProtocols,WLG_PROTOCOL_LABELS}=mod.exports;
const doc={type:"NFS-e",status:"AUTHORIZED",environment:"production",protocol:"P123",code:null,reason:null,updatedAt:"2026-12-28T10:00:00Z"};
const raw=(documents=[doc],extra={})=>JSON.stringify({version:1,source:"WLG",unitId:"u1",commandId:"c1",documents,...extra});
test("no provider record does not produce a fiscal status",()=>{
 assert.deepEqual(readWlgProtocols(null,"u1","c1"),[]);
 assert.deepEqual(readWlgProtocols("bad","u1","c1"),[]);
});
test("protocols are scoped to command and unit and differentiate document types",()=>{
 const result=readWlgProtocols(raw([doc,{...doc,type:"NFC-e",status:"REJECTED",protocol:null,code:"E123",reason:"Dados fiscais inválidos"}]),"u1","c1");
 assert.equal(result.length,2);assert.equal(result[0].protocol,"P123");assert.equal(result[1].reason,"Dados fiscais inválidos");
 assert.equal(WLG_PROTOCOL_LABELS[result[1].status],"Rejeitada");
 assert.deepEqual(readWlgProtocols(raw(),"u2","c1"),[]);
 assert.deepEqual(readWlgProtocols(raw(),"u1","c2"),[]);
});
test("no authorization without protocol, no duplicate document or untrusted source",()=>{
 assert.deepEqual(readWlgProtocols(raw([{...doc,protocol:null}]),"u1","c1"),[]);
 assert.deepEqual(readWlgProtocols(raw([doc,doc]),"u1","c1"),[]);
 assert.deepEqual(readWlgProtocols(raw([doc],{source:"USER"}),"u1","c1"),[]);
 assert.deepEqual(readWlgProtocols(raw([{...doc,status:"FAKE"}]),"u1","c1"),[]);
});
test("homologation stays explicit, and unsafe error details are discarded",()=>{
 const result=readWlgProtocols(raw([{...doc,status:"DENIED",environment:"homologation",protocol:null,reason:"<bad>"}]),"u1","c1");
 assert.equal(result[0].environment,"homologation");
 assert.equal(result[0].reason,null);
 assert.equal(WLG_PROTOCOL_LABELS[result[0].status],"Negada");
});
test("ERP reads scoped protocol records, displays return codes and does not transmit",()=>{
 const s=read("components/wlg-fiscal-center.tsx");
 assert.match(s,/shop:shopId,kind:WLG_PROTOCOL_KIND,subject:\{in:commands.map/);
 assert.match(s,/readWlgProtocols\(protocolByCommand.get\(command.id\),chosen.id,command.id\)/);
 assert.match(s,/<th>Situação do protocolo<\/th><th>Motivo<\/th>/);assert.doesNotMatch(s,/<th>Protocolo<\/th>/);
 assert.match(s,/Sem transmissão registrada/);assert.match(s,/Motivo não informado pelo autorizador/);
 assert.match(s,/Teste — sem validade fiscal/);assert.match(s,/Emissão bloqueada/);
 assert.doesNotMatch(s,/centralItem\.(?:create|update|upsert)|fetch\(/);
});

test("owner rejection alerts filter production records by shop and unit and lock partner tab",()=>{const source=read("lib/wlg-fiscal-alerts.ts");assert.match(source,/shop:shopId,kind:WLG_PROTOCOL_KIND/);assert.match(source,/barberShopId:shopId,unitId:\{in:unitIds\}/);assert.match(source,/d.environment==="production"/);assert.match(source,/d.status==="REJECTED"\|\|d.status==="DENIED"/);const center=read("components/wlg-fiscal-center.tsx");assert.match(center,/id==="parceiro"\?<span/);assert.match(center,/aria-disabled="true"/);assert.match(center,/fiscalAlert=1/);assert.match(read("app/erp/[tenant]/page.tsx"),/isOwner && <Suspense fallback=\{null\}><WlgFiscalRejectionAlert/);});
