"use client";

import { useState } from "react";
import { registerStockInvoice } from "@/app/erp/[tenant]/stock-invoice-actions";

type Option = { id: string; name: string };
export function StockInvoiceForm({ tenantCode, units, products }: {
  tenantCode: string; units: Option[]; products: Option[];
}) {
  const [rows, setRows] = useState([0]);
  const [next, setNext] = useState(1);
  return <form action={registerStockInvoice} className="erp-quick-form">
    <input type="hidden" name="tenantCode" value={tenantCode} />
    <div className="grid grid-3">
      <label><span className="label">Número da nota</span><input className="input" name="number" required inputMode="numeric" pattern="[0-9]{1,9}" /></label>
      <label><span className="label">Série</span><input className="input" name="series" required inputMode="numeric" pattern="[0-9]{1,3}" defaultValue="1" /></label>
      <label><span className="label">Filial de entrada</span><select className="select" name="unitId" required defaultValue={units.length === 1 ? units[0].id : ""}><option value="" disabled>Selecione</option>{units.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
    </div>
    <label><span className="label">Chave de acesso da NF-e (44 dígitos, quando disponível)</span><input className="input" name="accessKey" inputMode="numeric" pattern="[0-9]{44}" maxLength={44} /></label>
    <div className="grid grid-2">
      <label><span className="label">Fornecedor</span><input className="input" name="supplier" required maxLength={160} /></label>
      <label><span className="label">CNPJ do fornecedor</span><input className="input" name="supplierCnpj" required inputMode="numeric" pattern="[0-9]{14}" maxLength={14} placeholder="Somente números" /></label>
    </div>
    <div className="grid grid-3">
      <label><span className="label">Data de emissão</span><input className="input" name="issuedOn" type="date" required /></label>
      <label><span className="label">Data de entrada</span><input className="input" name="receivedOn" type="date" required /></label>
      <label><span className="label">Valor total da nota (R$)</span><input className="input" name="total" type="number" min="0" max="99999999.99" step="0.01" required /></label>
    </div>
    <h3>Produtos recebidos</h3>
    {rows.map((id, index) => <div className="card" key={id}>
      <div className="section-head"><strong>Item {index + 1}</strong>{rows.length > 1 && <button type="button" className="btn secondary" onClick={() => setRows(old => old.filter(v => v !== id))}>Remover</button>}</div>
      <label><span className="label">Produto cadastrado</span><select className="select" name="productId" required defaultValue=""><option value="" disabled>Selecione</option>{products.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      <div className="grid grid-2">
        <label><span className="label">Quantidade recebida</span><input className="input" name="quantity" type="number" min="0.001" max="9999999.999" step="0.001" required /></label>
        <label><span className="label">Custo unitário (R$)</span><input className="input" name="unitCost" type="number" min="0" max="99999999.99" step="0.01" required /></label>
        <label><span className="label">NCM (opcional)</span><input className="input" name="ncm" inputMode="numeric" pattern="[0-9]{8}" maxLength={8} /></label>
        <label><span className="label">CFOP (opcional)</span><input className="input" name="cfop" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} /></label>
      </div>
    </div>)}
    <button type="button" className="btn secondary" disabled={rows.length >= 50} onClick={() => { setRows(old => [...old, next]); setNext(old => old + 1); }}>+ Adicionar produto</button>
    <label><span className="label">Observações</span><textarea className="input" name="notes" maxLength={1000} rows={3} /></label>
    <p className="muted small">Ao confirmar, as quantidades serão acrescentadas ao estoque da filial. O lançamento é manual e não valida a nota na SEFAZ nem gera contas a pagar.</p>
    <button type="submit" className="btn" disabled={!products.length || !units.length}>Registrar nota e dar entrada</button>
  </form>;
}
