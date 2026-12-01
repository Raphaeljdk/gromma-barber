import Link from "next/link";
import {prisma} from "@/lib/prisma";
import {detailsOf} from "@/lib/inventory-notifications";
import {sendAccountantRequest,closeAccountantRequest,sendAccountantDocument} from "@/app/erp/[tenant]/contador-actions";
import styles from "./accounting-views.module.css";
export async function AccountantPortal({tenantCode,shopId,isOwner,canImport,tab}:{tenantCode:string;shopId:string;isOwner:boolean;canImport:boolean;tab:string}){
 const base="/erp/"+encodeURIComponent(tenantCode)+"/financeiro-portal-contador";
 if(!canImport)return null;
 const showRequests=tab==="solicitacoes",showDocs=tab==="documentos";
 const logs=showRequests?await prisma.adminAuditLog.findMany({where:{barberShopId:shopId,action:{in:["ACCOUNTANT_REQUESTED","ACCOUNTANT_REQUEST_RESOLVED"]}},orderBy:{createdAt:"desc"},select:{id:true,action:true,adminEmail:true,createdAt:true,details:true}}):[];
 const responses=new Map(logs.filter(l=>l.action==="ACCOUNTANT_REQUEST_RESOLVED").map(l=>[String(detailsOf(l.details).requestId),String(detailsOf(l.details).response)]));
 const documents=showDocs?await prisma.adminAuditLog.findMany({where:{barberShopId:shopId,action:"ACCOUNTANT_DOCUMENT_SHARED"},orderBy:{createdAt:"desc"},select:{id:true,adminEmail:true,createdAt:true,details:true},take:100}):[];
 return <>
 <nav className={styles.nav} aria-label="Módulos do portal do contador">
 {["relatorios","documentos","solicitacoes"].map((item,i)=><Link key={item} scroll={false} href={base+"?portal="+item} className={(tab===item||(!tab&&i===0))?styles.current:""}>{["Relatórios e XML","Enviar faturas e relatórios","Solicitações do contador"][i]}</Link>)}
 </nav>
 {showDocs&&<div className={styles.moduleCard}>
 <h3>Enviar fatura ou relatório</h3><p>Compartilhamento privado com o contador e proprietário. PDF de até 700 KB; máximo de 100 arquivos.</p>
 <form action={sendAccountantDocument} className={styles.inline}>
 <input type="hidden" name="tenantCode" value={tenantCode}/>
 <label>Tipo<select name="kind" className="select"><option value="FATURA">Fatura</option><option value="RELATORIO">Relatório</option></select></label>
 <label>Título<input name="title" className="input" required minLength={3} maxLength={120}/></label>
 <label>PDF<input name="document" type="file" accept=".pdf,application/pdf" required/></label><button className="btn">Enviar documento</button>
 </form>
 <div className={styles.tableWrap}><table className={styles.table}><thead><tr><th>Tipo</th><th>Documento</th><th>Enviado por</th><th>Data</th><th>Arquivo</th></tr></thead><tbody>
 {documents.map(item=>{const d=detailsOf(item.details);return <tr key={item.id}><td>{d.kind==="FATURA"?"Fatura":"Relatório"}</td><td>{String(d.title??"")}</td><td>{item.adminEmail}</td><td>{item.createdAt.toLocaleDateString("pt-BR",{timeZone:"America/Sao_Paulo"})}</td><td><a href={"/api/erp/"+encodeURIComponent(tenantCode)+"/accountant-documents/"+item.id}>Baixar PDF</a></td></tr>})}
 {!documents.length&&<tr><td colSpan={5}>Nenhum documento enviado.</td></tr>}</tbody></table></div></div>}
 {showRequests&&<div className={styles.moduleCard}><h3>Solicitações do contador</h3><p>As novas solicitações aparecem no sino de notificações do proprietário.</p>
 {!isOwner&&<form action={sendAccountantRequest} className={styles.inline}><input type="hidden" name="tenantCode" value={tenantCode}/>
 <label>Assunto<input className="input" name="subject" required minLength={3} maxLength={120}/></label>
 <label>Solicitação<textarea className="input" name="message" required minLength={5} maxLength={2000}/></label>
 <label>Prazo (opcional)<input className="input" name="deadline" type="date"/></label>
 <button type="submit" className="btn">Enviar solicitação</button></form>}
 {logs.filter(l=>l.action==="ACCOUNTANT_REQUESTED").map(item=>{const d=detailsOf(item.details),response=responses.get(item.id);return <article className={styles.moduleCard} key={item.id}><strong>{String(d.subject??"")} · {response?"Respondida":"Pendente"}</strong><p>{String(d.message??"")}</p><p>Enviado por {item.adminEmail} · Prazo: {String(d.deadline||"Não informado")}</p>
 {response?<p>Resposta: {response}</p>:isOwner&&<form action={closeAccountantRequest} className={styles.inline}><input type="hidden" name="tenantCode" value={tenantCode}/><input type="hidden" name="requestId" value={item.id}/><label>Resposta<textarea name="response" className="input" required minLength={3} maxLength={2000}/></label><button className="btn">Responder e concluir</button></form>}</article>})}
 {!logs.some(l=>l.action==="ACCOUNTANT_REQUESTED")&&<p>Nenhuma solicitação registrada.</p>}</div>}
 </>;
}
