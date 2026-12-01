"use client";

import { useState } from "react";
import Link from "next/link";
import { PRODUCT_COMMISSION_CATEGORIES } from "@/lib/product-commission-rules";
import { createProduct } from "@/app/erp/[tenant]/actions";

type Product = { id: string; name: string; sku: string | null; category: string };
const NEW_PRODUCT = "__new__";

export function StockProductCategoryForm({ tenantCode, products }: {
  tenantCode: string;
  products: Product[];
}) {
  const [category, setCategory] = useState("");
  const [selection, setSelection] = useState("");
  const available = products.filter(product => product.category === category);
  const selected = available.find(product => product.id === selection);
  const path = "/erp/" + encodeURIComponent(tenantCode) + "/estoque";
  return <div className="erp-quick-form">
    <label><span className="label">Categoria de item</span>
      <select className="select" value={category} onChange={event => {
        setCategory(event.target.value);
        setSelection("");
      }}>
        <option value="" disabled>Selecione a categoria</option>
        {PRODUCT_COMMISSION_CATEGORIES.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
      </select>
    </label>
    {category && <>
      <label><span className="label">Produto</span>
        <select className="select" value={selection} onChange={event => setSelection(event.target.value)}>
          <option value="" disabled>Selecione um produto cadastrado</option>
          {available.map(product => <option key={product.id} value={product.id}>{product.name}{product.sku ? " — " + product.sku : ""}</option>)}
          <option value={NEW_PRODUCT}>+ Cadastrar novo produto</option>
        </select>
      </label>
      <p className="muted small">{available.length ? available.length + " produto(s) cadastrado(s) nesta categoria." : "Nenhum produto cadastrado nesta categoria."} <Link href={path + "?estoqueCategoria=" + encodeURIComponent(category) + "#estoque"}>Ver catálogo da categoria</Link></p>
      {selected && <div className="notice">
        <strong>{selected.name}</strong>{selected.sku && <span> · SKU: {selected.sku}</span>}
        <p>Este produto já está cadastrado. Não é necessário cadastrá-lo novamente.</p>
      </div>}
      {selection === NEW_PRODUCT && <form key={category} action={createProduct} className="erp-quick-form">
        <input type="hidden" name="tenantCode" value={tenantCode} />
        <input type="hidden" name="productCategory" value={category} />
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
        <button className="btn" type="submit">Salvar produto</button>
      </form>}
    </>}
  </div>;
}
