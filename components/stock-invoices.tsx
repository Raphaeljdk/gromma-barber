import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { StockInvoiceForm } from "@/components/stock-invoice-form";

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
const str = (value: unknown) => typeof value === "string" ? value : "—";
const money = (value: unknown) => typeof value === "string" && Number.isFinite(Number(value))
  ? Number(value).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }) : "—";

export async function StockInvoices({ shopId, tenantCode, canManage, result }: {
  shopId: string; tenantCode: string; canManage: boolean; result: string;
}) {
  if (!canManage) return <section className="demo-section"><p className="notice">Seu perfil não possui acesso às notas de entrada.</p></section>;
  const [units, products, invoices] = await Promise.all([
    prisma.barberShopUnit.findMany({ where: { barberShopId: shopId, active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.product.findMany({ where: { barberShopId: shopId, active: true }, select: { id: true, name: true, sku: true, barcode: true, costPrice: true }, orderBy: { name: "asc" } }),
    prisma.adminAuditLog.findMany({ where: { barberShopId: shopId, action: "STOCK_INVOICE_RECEIVED" }, orderBy: { createdAt: "desc" }, take: 100 }),
  ]);
  const suppliers: Record<string, string> = {};
  for (const invoice of invoices) { const d = record(invoice.details); if (typeof d.supplierCnpj === "string" && /^\d{14}$/.test(d.supplierCnpj) && typeof d.supplier === "string" && !suppliers[d.supplierCnpj]) suppliers[d.supplierCnpj] = d.supplier; }
  const receivedDate = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const messages: Record<string, string> = {
    registrada: "Nota registrada e estoque atualizado.",
    duplicada: "Esta nota já foi registrada. Nenhuma nova entrada foi realizada.",
    invalido: "Confira os dados da nota, os produtos e a filial.",
    xml: "XML não arquivado: confira chave, data, protocolo e CNPJ destinatário da filial. Configure o CNPJ ou remova o anexo para lançar manualmente.",
    permissao: "Seu perfil não possui permissão.",
    erro: "Não foi possível confirmar a entrada. Confira o histórico antes de tentar novamente.",
  };
  return <section className="demo-section">
    <div className="section-head"><div><div className="eyebrow">Estoque / Entrada fiscal</div><h2>Notas fiscais de entrada</h2></div><Link className="btn secondary" href={"/erp/" + encodeURIComponent(tenantCode) + "/estoque"}>Voltar aos produtos</Link></div>
    {messages[result] && <p role="status" className={"notice " + (result === "registrada" ? "success" : "error-notice")}>{messages[result]}</p>}
    <details className="erp-quick-create"><summary>+ Registrar nota fiscal <small>Entrada de mercadorias</small></summary>
      {(!products.length || !units.length) && <p className="muted">Cadastre produtos e uma filial ativa antes de registrar a nota.</p>}
      <StockInvoiceForm tenantCode={tenantCode} units={units} products={products.map(p => ({ ...p, costPrice: p.costPrice.toString() }))} suppliers={suppliers} receivedDate={receivedDate} />
    </details>
    <h3>Histórico de entradas (últimos 100 lançamentos)</h3>
    <div className="table-wrap"><table><thead><tr><th>Nota / Série</th><th>Fornecedor</th><th>Filial</th><th>Entrada</th><th>Valor</th><th>Detalhes</th></tr></thead>
      <tbody>{invoices.length ? invoices.map(invoice => {
        const d = record(invoice.details);
        return <tr key={invoice.id}><td>{str(d.number)} / {str(d.series)}</td><td>{str(d.supplier)}</td><td>{str(d.unitName)}</td><td>{str(d.receivedOn)}</td><td>{money(d.total)}</td>
          <td><details><summary>Conferir</summary><p>Chave: {str(d.accessKey) || "—"}</p><p>CNPJ: {str(d.supplierCnpj)} · Emissão: {str(d.issuedOn)}</p>
            {Array.isArray(d.items) && d.items.map((raw, i) => { const item = record(raw); return <p key={i}>{str(item.productName)} — {str(item.quantity)} un. · {money(item.unitCost)} · NCM {str(item.ncm) || "—"} · CFOP {str(item.cfop) || "—"}</p>; })}
            <p>Observações: {str(d.notes) || "—"}</p><p>Registrado por: {invoice.adminEmail}</p></details></td></tr>;
      }) : <tr><td colSpan={6} className="muted">Nenhuma nota registrada.</td></tr>}</tbody></table></div>
  </section>;
}
