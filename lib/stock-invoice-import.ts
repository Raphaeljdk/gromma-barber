export type InvoiceProduct = { id: string; name: string; sku: string | null; barcode: string | null; costPrice: string };
export type ImportedItem = { description: string; code: string; barcode: string; quantity: string; unitCost: string; ncm: string; cfop: string; unit: string };
export const onlyDigits = (value: string) => value.replace(/\D/g, "");
/** The 14 numeric positions are counted independently of display punctuation. */
export function formatSupplierCnpj(raw: string): string {
  const digits = onlyDigits(raw).slice(0, 14);
  return [digits.slice(0, 2), digits.slice(2, 5), digits.slice(5, 8)].filter(Boolean).join(".")
    + (digits.length > 8 ? "/" + digits.slice(8, 12) : "")
    + (digits.length > 12 ? "-" + digits.slice(12, 14) : "");
}
export function decodeInvoiceKey(raw: string) {
  const key = onlyDigits(raw);
  if (!/^\d{44}$/.test(key) || key.slice(20, 22) !== "55" || !/^(0[1-9]|1[0-2])$/.test(key.slice(4, 6))) return null;
  let sum = 0;
  for (let i = 42, weight = 2; i >= 0; i--, weight = weight === 9 ? 2 : weight + 1) sum += Number(key[i]) * weight;
  const digit = 11 - sum % 11;
  if (Number(key[43]) !== (digit >= 10 ? 0 : digit)) return null;
  return { accessKey: key, supplierCnpj: key.slice(6, 20), series: String(Number(key.slice(22, 25))), number: String(Number(key.slice(25, 34))) };
}
const normalizedName = (name: string) => name.normalize("NFKC").trim().replace(/\s+/g, " ").toLocaleLowerCase("pt-BR");
const gtin = (value: string) => /^\d{8}$|^\d{12,14}$/.test(value) && !/^0+$/.test(value) ? value.padStart(14, "0") : "";
export function matchInvoiceProduct(item: ImportedItem, products: InvoiceProduct[]): string {
  const barcode = gtin(item.barcode);
  if (barcode) {
    const matches = products.filter(p => gtin(p.barcode ?? "") === barcode);
    if (matches.length) return matches.length === 1 ? matches[0].id : "";
  }
  const eligible = products.filter(p => !barcode || !gtin(p.barcode ?? "") || gtin(p.barcode ?? "") === barcode);
  const nameMatches = eligible.filter(p => normalizedName(p.name) === normalizedName(item.description));
  if (nameMatches.length === 1) return nameMatches[0].id;
  const exact = nameMatches.filter(p => p.sku && p.sku === item.code);
  return exact.length === 1 ? exact[0].id : "";
}
export function normalizeInvoiceDecimal(value: string) {
  return /^\d+\.\d+$/.test(value) ? value.replace(/0+$/, "").replace(/\.$/, "") : value;
}
const child = (parent: Element | undefined, name: string) => parent && Array.from(parent.children).find(node => node.localName === name);
const field = (parent: Element | undefined, name: string) => child(parent, name)?.textContent?.trim() ?? "";
export function parseInvoiceXml(raw: string) {
  if (raw.length > 2_000_000 || /<!DOCTYPE|<!ENTITY/i.test(raw)) throw Error("XML inválido ou acima do limite de 2 MB.");
  const doc = new DOMParser().parseFromString(raw, "application/xml");
  if (doc.getElementsByTagNameNS("*", "parsererror").length) throw Error("XML inválido.");
  const root = doc.documentElement;
  const nfe = root.localName === "NFe" ? root : root.localName === "nfeProc" ? child(root, "NFe") : undefined;
  const inf = child(nfe, "infNFe");
  const ide = child(inf, "ide"), emit = child(inf, "emit"), dest = child(inf, "dest");
  const total = child(child(inf, "total"), "ICMSTot");
  const key = decodeInvoiceKey((inf?.getAttribute("Id") ?? "").replace(/^NFe/, ""));
  const number = field(ide, "nNF"), series = field(ide, "serie"), supplierCnpj = field(emit, "CNPJ");
  if (!inf || field(ide, "mod") !== "55" || !key || Number(number) !== Number(key.number) ||
      Number(series) !== Number(key.series) || supplierCnpj !== key.supplierCnpj) throw Error("Arquivo não corresponde a uma NF-e modelo 55 com chave consistente.");
  const items = Array.from(inf.children).filter(node => node.localName === "det").map(node => {
    const prod = child(node, "prod");
    return { description: field(prod, "xProd"), code: field(prod, "cProd"), barcode: field(prod, "cEAN"),
      quantity: normalizeInvoiceDecimal(field(prod, "qCom")), unitCost: normalizeInvoiceDecimal(field(prod, "vUnCom")),
      ncm: field(prod, "NCM"), cfop: field(prod, "CFOP"), unit: field(prod, "uCom") };
  });
  if (!items.length || items.length > 50 || items.some(item => !item.description || !item.quantity || !item.unitCost)) throw Error("A nota deve conter de 1 a 50 itens válidos.");
  const protocol = child(child(root, "protNFe"), "infProt");
  const status = field(protocol, "cStat");
  if (status && !["100", "150"].includes(status)) throw Error("O protocolo do XML não indica autorização de uso.");
  if (protocol && field(protocol, "chNFe") !== key.accessKey) throw Error("Chave do protocolo não corresponde à nota.");
  return { ...key, supplier: field(emit, "xNome"), issuedOn: (field(ide, "dhEmi") || field(ide, "dEmi")).slice(0, 10),
    total: normalizeInvoiceDecimal(field(total, "vNF")), recipientCnpj: field(dest, "CNPJ"),
    notes: field(child(inf, "infAdic"), "infCpl"), items, hasAuthorizationProtocol: Boolean(status) };
}
