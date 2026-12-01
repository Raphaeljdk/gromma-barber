"use strict";
// Official SEFAZ/SP endpoints, homologation only. Never accept URLs from clients.
const https = require("node:https");
const { createSecureContext } = require("node:tls");
const NS = "http://www.portalfiscal.inf.br/nfe";
const WSDL = NS + "/wsdl/NFeStatusServico4";
const ENDPOINTS = Object.freeze({
  "55": "https://homologacao.nfe.fazenda.sp.gov.br/ws/nfestatusservico4.asmx",
  "65": "https://homologacao.nfce.fazenda.sp.gov.br/ws/NFeStatusServico4.asmx",
});
function statusRequest({ uf, model, environment = "homologacao" }) {
  if (uf !== "SP" || !Object.hasOwn(ENDPOINTS, model) || environment !== "homologacao") {
    throw new Error("Somente SP, modelos 55/65 e homologação estão habilitados nesta etapa.");
  }
  const body = '<?xml version="1.0" encoding="UTF-8"?>' +
    '<soap12:Envelope xmlns:soap12="http://www.w3.org/2003/05/soap-envelope">' +
    '<soap12:Body><nfeDadosMsg xmlns="' + WSDL + '">' +
    '<consStatServ xmlns="' + NS + '" versao="4.00">' +
    '<tpAmb>2</tpAmb><cUF>35</cUF><xServ>STATUS</xServ>' +
    '</consStatServ></nfeDadosMsg></soap12:Body></soap12:Envelope>';
  return { url: ENDPOINTS[model], body, contentType: 'application/soap+xml; charset=utf-8; action="' + WSDL + '/nfeStatusServicoNF"' };
}
// Only extract numeric status and validate the returned environment/UF.
// Unrecognized, ambiguous, faulty or unexpected responses fail closed.
function parseStatus(xml) {
  if (typeof xml !== "string" || /<!DOCTYPE|<!ENTITY|<(?:[\w.-]+:)?Fault\b/i.test(xml)) throw new Error("Resposta SOAP inválida.");
  const matches = [...xml.matchAll(/<(?:[\w.-]+:)?retConsStatServ\b[^>]*>([\s\S]*?)<\/(?:[\w.-]+:)?retConsStatServ\s*>/g)];
  if (matches.length !== 1) throw new Error("Retorno de status não reconhecido.");
  const part = matches[0][1];
  const get = (name) => {
    const found = [...part.matchAll(new RegExp("<(?:[\\w.-]+:)?" + name + ">\\s*(\\d+)\\s*</(?:[\\w.-]+:)?" + name + ">", "g"))];
    if (found.length !== 1) throw new Error("Campo de retorno inválido: " + name);
    return found[0][1];
  };
  const cStat = get("cStat");
  if (get("tpAmb") !== "2" || get("cUF") !== "35" || !/^\d{3}$/.test(cStat)) throw new Error("Ambiente, UF ou status divergente.");
  return { cStat, available: cStat === "107", environment: "homologacao", uf: "SP" };
}
async function queryStatus({ uf, model, environment, pfx, passphrase }) {
  const request = statusRequest({ uf, model, environment });
  if (!Buffer.isBuffer(pfx) || pfx.length === 0 || pfx.length > 1024 * 1024 || typeof passphrase !== "string") {
    throw new Error("Certificado A1 e senha necessários.");
  }
  const secureContext = createSecureContext({ pfx, passphrase, minVersion: "TLSv1.2" });
  const xml = await new Promise((resolve, reject) => {
    const req = https.request(request.url, {
      method: "POST", secureContext, rejectUnauthorized: true, minVersion: "TLSv1.2",
      agent: false, headers: { "Content-Type": request.contentType, "Content-Length": Buffer.byteLength(request.body) }
    }, (res) => {
      if (res.statusCode !== 200) {
        res.resume();
        reject(new Error("SEFAZ respondeu HTTP " + res.statusCode));
        return;
      }
      let size = 0;
      const chunks = [];
      res.on("data", chunk => {
        size += chunk.length;
        if (size > 256 * 1024) { req.destroy(new Error("Resposta excedeu o limite.")); return; }
        chunks.push(chunk);
      });
      res.on("error", reject);
      res.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    });
    const timer = setTimeout(() => req.destroy(new Error("Tempo limite SEFAZ.")), 15000);
    req.on("close", () => clearTimeout(timer));
    req.on("error", reject);
    req.end(request.body);
  });
  return parseStatus(xml);
}
module.exports = { statusRequest, parseStatus, queryStatus };
