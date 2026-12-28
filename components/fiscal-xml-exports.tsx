import styles from "./wlg-fiscal.module.css";
import Link from "next/link";

export function FiscalXmlExports({ tenantCode, units, today, restrictedUnit }: { tenantCode:string; units:{id:string;name:string}[]; today:string; restrictedUnit?:string|null }) {
 const base="/erp/"+encodeURIComponent(tenantCode);
 return <div className={"card "+styles.legacy} style={{padding:16,margin:"12px 0"}}>
  <div className="section-head"><div><h3>Exportação de XML</h3><p className="small muted">Baixe os XMLs fiscais arquivados em ZIP, separados por entrada e saída. Período pela data de emissão.</p></div><Link className="btn secondary" href={base+"/financeiro-portal-contador"}>Importar XML no Portal do Contador</Link></div>
  <div className="grid grid-2">{(["entrada","saida"] as const).map(type=><article className="card" key={type}>
   <h3>XML de {type==="entrada"?"entrada":"saída"}</h3>
   <p className="small muted">{type==="entrada"?"Notas recebidas de fornecedores.":"Notas emitidas pela empresa e já arquivadas. A emissão própria ainda não está habilitada."}</p>
   <form method="get" action={base+"/financeiro-gromma-nf/exportar"} className="erp-quick-form">
    <input type="hidden" name="tipo" value={type}/>
    <label><span className="label">Filial</span><select className="select" name="filial" defaultValue={restrictedUnit??""}>{!restrictedUnit&&<option value="">Todas as filiais</option>}{units.map(u=><option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
    <div className="grid grid-2"><label><span className="label">De</span><input className="input" type="date" name="de" defaultValue={today.slice(0,8)+"01"} required/></label><label><span className="label">Até</span><input className="input" type="date" name="ate" defaultValue={today} required/></label></div>
    <button className="btn" type="submit">Exportar XML de {type==="entrada"?"entrada":"saída"}</button>
   </form>
  </article>)}</div>
  <p className="small muted">Somente NF-e modelo 55 com XML original arquivado, protocolo informado no arquivo e CNPJ correspondente. Não há consulta à SEFAZ. Lançamentos manuais sem XML não geram documento fiscal.</p>
 </div>;
}
