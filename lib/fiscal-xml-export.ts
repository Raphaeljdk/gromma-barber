import { decodeInvoiceKey } from "./stock-invoice-import";

export function fiscalXmlMetadata(xml: string) {
  if (!xml || /<!DOCTYPE|<!ENTITY|<script\b|<\?xml-stylesheet/i.test(xml)) return null;
  const block = (source: string, tag: string) => source.match(new RegExp("<(?:[\\w.-]+:)?" + tag + "\\b[^>]*>([\\s\\S]*?)<\\/(?:[\\w.-]+:)?" + tag + ">", "i"))?.[1] ?? "";
  const value = (source: string, tag: string) => block(source, tag).trim();
  const nfe = block(xml, "infNFe");
  const accessKey = xml.match(/<(?:[\w.-]+:)?infNFe\b[^>]*\bId=["']NFe(\d{44})["']/i)?.[1] ?? "";
  const key = decodeInvoiceKey(accessKey);
  if (!nfe || !key) return null;
  const ide = block(nfe, "ide");
  const issuer = value(block(nfe, "emit"), "CNPJ");
  const recipient = value(block(nfe, "dest"), "CNPJ");
  const issueDate = (value(ide, "dhEmi") || value(ide, "dEmi")).slice(0, 10);
  const protocol = block(xml, "infProt");
  const status = value(protocol, "cStat");
  if (issuer !== key.supplierCnpj || value(ide, "mod") !== "55" ||
    Number(value(ide, "nNF")) !== Number(key.number) || Number(value(ide, "serie")) !== Number(key.series) ||
    !validFiscalDate(issueDate) || !["100","150"].includes(status) || value(protocol, "chNFe") !== accessKey) return null;
  return { accessKey, issuer, recipient, issueDate };
}
export function validFiscalDate(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10) === value;
}
export function matchesFiscalDirection(meta: { issuer: string; recipient: string }, documents: string[], direction: "entrada" | "saida") {
  const ids = documents.map(d => d.replace(/\D/g, "")).filter(d => /^\d{14}$/.test(d));
  return ids.includes(direction === "entrada" ? meta.recipient : meta.issuer);
}
