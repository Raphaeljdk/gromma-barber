"use client";
import { useState } from "react";
import { applyStockAdjustment } from "@/app/erp/[tenant]/stock-adjustment-actions";
import { parseCountMilli, formatQuantityMilli, STOCK_ADJUSTMENT_REASONS } from "@/lib/stock-balance";

export function StockAdjustmentForm({tenantCode,unitId,productId,current}:{tenantCode:string;unitId:string;productId:string;current:number}) {
 const [count,setCount]=useState("");
 const parsed=parseCountMilli(count);
 const delta=parsed===null?null:parsed-current;
 return <form action={applyStockAdjustment} className="erp-quick-form">
   <input type="hidden" name="tenantCode" value={tenantCode}/><input type="hidden" name="unitId" value={unitId}/><input type="hidden" name="productId" value={productId}/><input type="hidden" name="expectedMilli" value={current}/>
   <div className="grid grid-3">
     <label><span className="label">Saldo atual (somente leitura)</span><input className="input" readOnly value={formatQuantityMilli(current)}/></label>
     <label><span className="label">Quantidade física / saldo correto</span><input className="input" type="number" name="count" min="0" max="9999999.999" step="0.001" required value={count} onChange={e=>setCount(e.target.value)} placeholder="Informe a contagem"/></label>
     <div><span className="label">Diferença a movimentar</span><h3 aria-live="polite">{delta===null?"—":(delta>0?"+":"")+formatQuantityMilli(delta)}</h3><small className="muted">{delta===null?"Aguardando contagem":delta>0?"Entrada por ajuste":delta<0?"Saída por ajuste":"Sem divergência"}</small></div>
   </div>
   <label><span className="label">Motivo obrigatório</span><select className="select" name="reason" required defaultValue=""><option value="" disabled>Selecione o motivo</option>{STOCK_ADJUSTMENT_REASONS.map(r=><option key={r}>{r}</option>)}</select></label>
   <label><span className="label">Observações (obrigatórias para Outros)</span><textarea className="input" name="note" maxLength={500} rows={3} placeholder="Descreva o ocorrido e referências da conferência"/></label>
   <label><input type="checkbox" name="confirmed" value="yes" required/> Conferi a quantidade e autorizo a movimentação do estoque.</label>
   <button type="submit" className="btn" disabled={delta===null||delta===0||Math.abs(delta)>9999999999}>Confirmar ajuste de estoque</button>
 </form>;
}
