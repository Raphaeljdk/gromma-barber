"use client";

import { useState } from "react";
import Link from "next/link";
import { PRODUCT_COMMISSION_CATEGORIES, PRODUCT_ENTRY_FORMATS, entryFormatName } from "@/lib/product-commission-rules";
import { createProduct } from "@/app/erp/[tenant]/actions";
import { assignProductCategory, assignProductEntryFormat } from "@/app/erp/[tenant]/product-category-actions";

type Product = { id: string; name: string; sku: string | null; category: string; entryFormat: string };
const NEW_PRODUCT = "__new__";

export function StockProductCategoryForm({ tenantCode, products }: {
  tenantCode: string;
  products: Product[];
}) {
  const [category, setCategory] = useState("");
  const [selection, setSelection] = useState("");
  const [entryFormat, setEntryFormat] = useState("");
  const available = products.filter(product => product.category === category);
  const selected = available.find(product => product.id === selection);
  const path = "/erp/" + encodeURIComponent(tenantCode) + "/estoque";
  return <div className="erp-quick-form">
    <div className="grid grid-3">
    <label><span className="label">Categoria</span>
      <select className="select" value={category} onChange={event => {
        setCategory(event.target.value);
        setSelection("");
        setEntryFormat("");
      }}>
        <option value="" disabled>Selecione a categoria</option>
        {PRODUCT_COMMISSION_CATEGORIES.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
      </select>
    </label>
    <label><span className="label">Item da categoria</span>
      <select className="select" disabled={!category} value={selection} onChange={event => { const id=event.target.value; setSelection(id); setEntryFormat(available.find(product=>product.id===id)?.entryFormat??""); }}>
        <option value="" disabled>Selecione o item da categoria</option>
        {available.map(product=><option key={product.id} value={product.id}>{product.name}{product.sku?" — "+product.sku:""}</option>)}
        <option value={NEW_PRODUCT}>+ Cadastrar novo produto</option>
      </select>
    </label>
    <label><span className="label">Formato de entrada</span>
      <select className="select" value={entryFormat} onChange={event => setEntryFormat(event.target.value)}>
        <option value="" disabled>Selecione o formato</option>
        {PRODUCT_ENTRY_FORMATS.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
      </select>
    </label>
    </div>
    {category && <>
      <p className="muted small">{available.length ? available.length + " produto(s) cadastrado(s) nesta categoria." : "Nenhum produto cadastrado nesta categoria."} <Link href={path + "?estoqueCategoria=" + encodeURIComponent(category) + "#estoque"}>Ver catálogo da categoria</Link></p>
      {selected && <div className="notice">
        <strong>{selected.name}</strong>{selected.sku && <span> · SKU: {selected.sku}</span>}
        <p>Este produto já está cadastrado. Formato atual: {entryFormatName(selected.entryFormat)}.</p>
        <form action={assignProductEntryFormat}>
          <input type="hidden" name="tenantCode" value={tenantCode} />
          <input type="hidden" name="productId" value={selected.id} />
          <input type="hidden" name="entryFormat" value={entryFormat} />
          <button className="btn secondary" type="submit" disabled={!entryFormat || entryFormat === selected.entryFormat}>Salvar formato de entrada</button>
        </form>
      </div>}
      {selection === NEW_PRODUCT && <form key={category} action={createProduct} className="erp-quick-form">
        <input type="hidden" name="tenantCode" value={tenantCode} />
        <input type="hidden" name="productCategory" value={category} />
        <input type="hidden" name="entryFormat" value={entryFormat} />
        <label><span className="label">Nome do novo produto</span><input className="input" name="name" required maxLength={140} placeholder="Nome do produto" /></label>
        <div className="grid grid-2">
          <label><span className="label">SKU</span><input className="input" name="sku" maxLength={80} placeholder="Código interno" /></label>
          <label><span className="label">Código de barras</span><input className="input" name="barcode" maxLength={80} placeholder="Opcional" /></label>
        </div>
        <div className="grid grid-3">
          <label><span className="label">Custo</span><input className="input" name="costPrice" type="number" min="0" step="0.01" defaultValue="0" /></label>
          <label><span className="label">Venda</span><input className="input" name="salePrice" type="number" min="0" step="0.01" defaultValue="0" /></label>
          <label><span className="label">Estoque mínimo</span><input className="input" name="stockMin" type="number" min="0" step="0.001" defaultValue="0" /></label>
        </div>
        <button className="btn" type="submit" disabled={!entryFormat}>Salvar produto</button>
      </form>}
    </>}
    <details className="erp-quick-create"><summary>Classificar produto existente <small>Cadastro de produtos</small></summary>
      <form action={assignProductCategory} className="erp-quick-form">
        <input type="hidden" name="tenantCode" value={tenantCode}/>
        <label><span className="label">Produto</span><select name="productId" className="select" required defaultValue=""><option value="" disabled>Selecione</option>{products.map(p=><option key={p.id} value={p.id}>{p.name} {p.sku??""}</option>)}</select></label>
        <label><span className="label">Categoria</span><select name="productCategory" className="select" required defaultValue=""><option value="" disabled>Selecione</option>{PRODUCT_COMMISSION_CATEGORIES.map(c=><option key={c.id} value={c.id}>{c.label}</option>)}</select></label>
        <button className="btn secondary" type="submit">Salvar categoria no cadastro</button>
      </form>
    </details>
  </div>;
}
