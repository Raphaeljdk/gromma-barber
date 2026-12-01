"use client";

import { useRef, useState } from "react";
import { registerStockInvoice } from "@/app/erp/[tenant]/stock-invoice-actions";
import { decodeInvoiceKey, onlyDigits, formatSupplierCnpj, parseInvoiceXml, matchInvoiceProduct, type InvoiceProduct } from "@/lib/stock-invoice-import";

type Option = { id: string; name: string };
type Row = { id: number; productId: string; quantity: string; unitCost: string; ncm: string; cfop: string; description: string; unit: string; imported: boolean };
const blank = (id: number): Row => ({ id, productId: "", quantity: "", unitCost: "", ncm: "", cfop: "", description: "", unit: "", imported: false });
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

export function StockInvoiceForm({ tenantCode, units, products, suppliers, receivedDate }: {
  tenantCode: string; units: Option[]; products: InvoiceProduct[]; suppliers: Record<string, string>; receivedDate: string;
}) {
  const [rows, setRows] = useState<Row[]>([blank(0)]);
  const next = useRef(1);
  const fileInput = useRef<HTMLInputElement>(null);
  const [header, setHeader] = useState({ number: "", series: "1", accessKey: "", supplier: "", supplierCnpj: "", issuedOn: "", receivedOn: receivedDate, total: "", notes: "" });
  const [unitId, setUnitId] = useState(units.length === 1 ? units[0].id : "");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [xmlBase64, setXmlBase64] = useState("");
  const setField = (key: keyof typeof header, value: string) => setHeader(old => ({ ...old, [key]: value }));
  const setRow = (id: number, patch: Partial<Row>) => setRows(old => old.map(row => row.id === id ? { ...row, ...patch } : row));
  function fillKey() {
    const key = decodeInvoiceKey(header.accessKey);
    if (!key) { setError("Confira os 44 dígitos da chave de uma NF-e modelo 55."); return; }
    setHeader(old => ({ ...old, ...key, supplier: old.supplierCnpj === key.supplierCnpj && old.supplier ? old.supplier : suppliers[key.supplierCnpj] ?? "" }));
    setError(""); setMessage("Número, série e CNPJ preenchidos pela chave. Confira o restante dos dados.");
  }
  async function importXml(file: File) {
    setBusy(true); setError(""); setMessage("");
    try {
      if (file.size > 2_000_000) throw Error("Arquivo acima do limite de 2 MB.");
      const bytes = new Uint8Array(await file.arrayBuffer());
      const data = parseInvoiceXml(new TextDecoder("utf-8", { fatal:true }).decode(bytes));
      let binary = ""; for (let i=0;i<bytes.length;i+=8192) binary += String.fromCharCode(...bytes.subarray(i,i+8192));
      setXmlBase64(data.hasAuthorizationProtocol ? btoa(binary) : "");
      setHeader({ number: data.number, series: data.series, accessKey: data.accessKey, supplier: data.supplier, supplierCnpj: data.supplierCnpj,
        issuedOn: data.issuedOn, receivedOn: today(), total: data.total, notes: data.notes.slice(0, 1000) });
      setRows(data.items.map(item => ({ id: next.current++, productId: matchInvoiceProduct(item, products), quantity: item.quantity,
        unitCost: item.unitCost, ncm: item.ncm, cfop: item.cfop, description: item.description, unit: item.unit, imported: true })));
      setMessage("XML lido. Confira a filial, o destinatário " + (data.recipientCnpj || "não informado") + ", a unidade de cada item e os vínculos sugeridos antes de registrar. " +
        (data.hasAuthorizationProtocol ? "O arquivo contém protocolo; não foi feita consulta à SEFAZ." : "Arquivo sem protocolo de autorização; confira a validade fiscal."));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível ler o XML."); }
    finally { setBusy(false); if (fileInput.current) fileInput.current.value = ""; }
  }
  return <form action={registerStockInvoice} className="erp-quick-form">
    <input type="hidden" name="tenantCode" value={tenantCode} />
    <input type="hidden" name="xmlBase64" value={xmlBase64} />
    <div className="card">
      <h3>Preenchimento automático</h3>
      <label><span className="label">Importar XML da NF-e</span>
        <input ref={fileInput} className="input" type="file" accept=".xml,application/xml,text/xml" disabled={busy}
          onChange={event => { const file = event.target.files?.[0]; if (file && (header.number || rows.some(r => r.productId)) &&
            !window.confirm("Substituir os dados atuais do formulário pelo XML?")) { event.target.value = ""; return; } if (file) void importXml(file); }} />
      </label>
      <p className="muted small">Importação opcional. XML com protocolo informado será arquivado junto à entrada após confirmação e conferência do CNPJ. Nenhuma entrada é efetuada até confirmar.</p>
      {message && <p role="status" className="notice">{message}</p>}
      {error && <p role="alert" className="notice error-notice">{error}</p>}
    </div>
    {xmlBase64 && <p className="small muted">XML original anexado. <button type="button" className="btn secondary" onClick={()=>setXmlBase64("")}>Remover anexo</button></p>}
    <div className="grid grid-2">
      <label><span className="label">Chave de acesso da NF-e (44 dígitos)</span><input className="input" name="accessKey" inputMode="numeric" pattern="[0-9]{44}" maxLength={44} value={header.accessKey} onChange={e => setField("accessKey", onlyDigits(e.target.value))} /></label>
      <div className="actions"><button type="button" className="btn secondary" disabled={busy || header.accessKey.length !== 44} onClick={fillKey}>Preencher pela chave</button></div>
    </div>
    <div className="grid grid-3">
      <label><span className="label">Número da nota</span><input className="input" name="number" required inputMode="numeric" pattern="[0-9]{1,9}" value={header.number} onChange={e => setField("number", e.target.value)} /></label>
      <label><span className="label">Série</span><input className="input" name="series" required inputMode="numeric" pattern="[0-9]{1,3}" value={header.series} onChange={e => setField("series", e.target.value)} /></label>
      <label><span className="label">Filial de entrada</span><select className="select" name="unitId" required value={unitId} onChange={e => setUnitId(e.target.value)}><option value="" disabled>Selecione</option>{units.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
    </div>
    <div className="grid grid-2">
      <label><span className="label">Fornecedor</span><input className="input" name="supplier" required maxLength={160} value={header.supplier} onChange={e => setField("supplier", e.target.value)} /></label>
      <label><span className="label">CNPJ do fornecedor</span><input className="input" name="supplierCnpj" required inputMode="numeric" pattern="[0-9]{2}[.][0-9]{3}[.][0-9]{3}/[0-9]{4}-[0-9]{2}" maxLength={18} placeholder="00.000.000/0000-00" title="Informe os 14 dígitos do CNPJ" value={formatSupplierCnpj(header.supplierCnpj)} onChange={e => {
        const value = onlyDigits(e.target.value).slice(0, 14);
        setHeader(old => ({ ...old, supplierCnpj: value, supplier: suppliers[value] ?? old.supplier }));
      }} /></label>
    </div>
    <div className="grid grid-3">
      <label><span className="label">Data de emissão</span><input className="input" name="issuedOn" type="date" required value={header.issuedOn} onChange={e => setField("issuedOn", e.target.value)} /></label>
      <label><span className="label">Data de entrada</span><input className="input" name="receivedOn" type="date" required value={header.receivedOn} onChange={e => setField("receivedOn", e.target.value)} /></label>
      <label><span className="label">Valor total da nota (R$)</span><input className="input" name="total" type="number" min="0" max="99999999.99" step="0.01" required value={header.total} onChange={e => setField("total", e.target.value)} /></label>
    </div>
    <h3>Produtos recebidos</h3>
    {rows.map((row, index) => <div className="card" key={row.id}>
      <div className="section-head"><strong>Item {index + 1}</strong>{rows.length > 1 && <button type="button" className="btn secondary" onClick={() => setRows(old => old.filter(v => v.id !== row.id))}>Remover</button>}</div>
      {row.imported && <p className="muted small">XML: {row.description} · unidade comercial: {row.unit || "não informada"}. {row.productId ? "Confira o vínculo com o cadastro." : "Sem correspondência segura: selecione o produto ou cadastre-o antes de confirmar."}</p>}
      <label><span className="label">Produto cadastrado</span><select className="select" name="productId" required value={row.productId} onChange={e => {
        const product = products.find(p => p.id === e.target.value);
        setRow(row.id, { productId: e.target.value, ...(!row.imported && product ? { unitCost: product.costPrice } : {}) });
      }}><option value="" disabled>Selecione</option>{products.map(p => <option key={p.id} value={p.id}>{p.name}{p.sku ? " — " + p.sku : ""}</option>)}</select></label>
      <div className="grid grid-2">
        <label><span className="label">Quantidade recebida</span><input className="input" name="quantity" type="number" min="0.001" max="9999999.999" step="0.001" required value={row.quantity} onChange={e => setRow(row.id, { quantity: e.target.value })} /></label>
        <label><span className="label">Custo unitário (R$)</span><input className="input" name="unitCost" type="number" min="0" max="99999999.99999999" step="any" required value={row.unitCost} onChange={e => setRow(row.id, { unitCost: e.target.value })} /></label>
        <label><span className="label">NCM (opcional)</span><input className="input" name="ncm" inputMode="numeric" pattern="[0-9]{8}" maxLength={8} value={row.ncm} onChange={e => setRow(row.id, { ncm: e.target.value })} /></label>
        <label><span className="label">CFOP (opcional)</span><input className="input" name="cfop" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} value={row.cfop} onChange={e => setRow(row.id, { cfop: e.target.value })} /></label>
      </div>
      {row.imported && /^\d+\.\d{4,}$/.test(row.quantity) && <p role="alert" className="notice error-notice">A quantidade do XML tem mais de três casas decimais. Confira a conversão para a unidade do estoque.</p>}
    </div>)}
    <button type="button" className="btn secondary" disabled={rows.length >= 50 || busy} onClick={() => { const id = next.current++; setRows(old => [...old, blank(id)]); }}>+ Adicionar produto</button>
    <label><span className="label">Observações</span><textarea className="input" name="notes" maxLength={1000} rows={3} value={header.notes} onChange={e => setField("notes", e.target.value)} /></label>
    <p className="muted small">O total fiscal pode incluir frete, descontos e tributos. Confira o valor e as quantidades recebidas; não há consulta à SEFAZ nem geração de contas a pagar.</p>
    <label><input type="checkbox" required name="reviewed" value="yes" /> Conferi os dados, os produtos e as quantidades da entrada.</label>
    <button type="submit" className="btn" disabled={busy || !products.length || !units.length || rows.some(row => !row.productId)}>Registrar nota e dar entrada</button>
  </form>;
}
