"use client";
import {useActionState,useState} from "react";
import {previewCustomerPdf,commitCustomerPdf} from "@/app/erp/[tenant]/customer-import-actions";
import type {ImportCustomer} from "@/lib/customer-pdf-import";
export function CustomerPdfImport({tenantCode,units}:{tenantCode:string;units:{id:string;name:string}[]}){
  const [preview,previewAction,reading]=useActionState(previewCustomerPdf.bind(null,tenantCode),{rows:[],message:""});
  return <details className="erp-quick-create"><summary className="btn secondary">Importar clientes (PDF / Excel / CSV)</summary>
    <form className="erp-quick-form" action={previewAction}><p className="small muted">Importe PDF com texto selecionável ou Excel (.xls, .xlsx) ou CSV, até 5 MB. A leitura não cadastra clientes até sua confirmação.</p>
      <input name="pdf" type="file" accept=".pdf,.xls,.xlsx,.csv" required/><button className="btn" disabled={reading}>{reading?"Lendo arquivo…":"Ler e conferir"}</button>
    </form>{preview.message&&<p role="status">{preview.message}</p>}
    {preview.rows.length>0&&<Review key={JSON.stringify(preview.rows)} tenantCode={tenantCode} units={units} initial={preview.rows}/>}
  </details>;
}
function Review({tenantCode,units,initial}:{tenantCode:string;units:{id:string;name:string}[];initial:ImportCustomer[]}){
  const [page,setPage]=useState(0);
  const [rows,setRows]=useState(initial.map(row=>({...row,selected:true})));
  const [result,action,pending]=useActionState(commitCustomerPdf.bind(null,tenantCode),{imported:0,skipped:0,message:""});
  const fields:{key:keyof ImportCustomer;label:string}[]=[{key:"name",label:"Nome"},{key:"phone",label:"Telefone"},{key:"email",label:"E-mail"},{key:"cpf",label:"CPF"},{key:"birthDate",label:"Nascimento"},{key:"address",label:"Endereço"}];
  const selected=rows.filter(r=>r.selected).map(({selected:_,...r})=>r);
  return <form action={action} className="erp-quick-form">
    <label>Filial de destino<select className="select" name="unitId" required defaultValue=""><option disabled value="">Selecione uma filial</option>{units.map(u=><option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
    <label><input type="checkbox" checked={rows.every(r=>r.selected)} onChange={e=>setRows(rows.map(r=>({...r,selected:e.target.checked})))}/> Selecionar todos</label>
    <div className="table-wrap"><table><thead><tr><th>Importar</th>{fields.map(f=><th key={f.key}>{f.label}</th>)}</tr></thead><tbody>{rows.slice(page*50,(page+1)*50).map((row,index)=>{const i=page*50+index;return <tr key={i}><td><input type="checkbox" aria-label={"Importar "+row.name} checked={row.selected} onChange={e=>setRows(old=>old.map((r,j)=>j===i?{...r,selected:e.target.checked}:r))}/></td>{fields.map(f=><td key={f.key}><input className="input" aria-label={f.label+" "+(i+1)} type={f.key==="birthDate"?"date":"text"} value={row[f.key]??""} onChange={e=>setRows(old=>old.map((r,j)=>j===i?{...r,[f.key]:e.target.value}:r))}/></td>)}</tr>})}</tbody></table></div>
    <div className="small muted">Página {page+1} de {Math.ceil(rows.length/50)} · {selected.length} selecionados</div><div><button type="button" className="btn secondary" disabled={page===0} onClick={()=>setPage(page-1)}>Anterior</button> <button type="button" className="btn secondary" disabled={(page+1)*50>=rows.length} onClick={()=>setPage(page+1)}>Próxima</button></div>
    <input type="hidden" name="rows" value={JSON.stringify(selected)}/>
    <button className="btn" disabled={pending||!selected.length}>{pending?"Importando…":"Confirmar importação de "+selected.length+" clientes"}</button>
    {result.message&&<p role="status">{result.message}</p>}
  </form>;
}
