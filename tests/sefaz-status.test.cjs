"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { statusRequest, parseStatus, queryStatus } = require("../lib/fiscal/sefaz-status.cjs");
test("consultas usam exclusivamente endpoints oficiais SP de homologação", () => {
  const nfe = statusRequest({uf:"SP",model:"55"});
  const nfce = statusRequest({uf:"SP",model:"65"});
  assert.equal(new URL(nfe.url).hostname,"homologacao.nfe.fazenda.sp.gov.br");
  assert.equal(new URL(nfce.url).hostname,"homologacao.nfce.fazenda.sp.gov.br");
  assert.match(nfe.body, /<tpAmb>2<\/tpAmb><cUF>35<\/cUF>/);
  assert.match(nfe.contentType, /NFeStatusServico4\/nfeStatusServicoNF/);
  for (const args of [{uf:"RJ",model:"55"},{uf:"SP",model:"65",environment:"producao"},{uf:"SP",model:"NFS-e"},{uf:"SP",model:"__proto__"}]) assert.throws(()=>statusRequest(args));
});
const response = (code,amb="2",uf="35") => '<retConsStatServ xmlns="http://www.portalfiscal.inf.br/nfe"><tpAmb>'+amb+'</tpAmb><cUF>'+uf+'</cUF><cStat>'+code+'</cStat></retConsStatServ>';
test("107 indica disponibilidade, não autorização de nota",()=>{
  assert.equal(parseStatus(response("107")).available,true);
  assert.equal(parseStatus(response("108")).available,false);
});
test("resposta inesperada, duplicada ou de produção é rejeitada",()=>{
  for(const xml of [response("107","1"),response("107","2","33"),response("107")+response("107"),"<Fault/>","<!DOCTYPE xml>"+response("107"),response("9999")]) assert.throws(()=>parseStatus(xml));
});
test("sem certificado ou com PFX inválido a consulta falha antes da rede",async()=>{
  await assert.rejects(queryStatus({uf:"SP",model:"55"}));
  await assert.rejects(queryStatus({uf:"SP",model:"55",pfx:Buffer.from("invalid"),passphrase:"invalid"}));
});
