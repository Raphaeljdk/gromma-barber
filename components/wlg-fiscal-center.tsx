import type { ReactNode } from "react";
import Link from "next/link";
import { LayoutDashboard, FileText, FileDown, ListChecks, Settings, Workflow, Users, Calculator, LockKeyhole, AlertTriangle } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { documentCandidates, readFiscalDraft, WLG_PROFILE_KIND } from "@/lib/wlg-fiscal-config";
import { readWlgProtocols, WLG_PROTOCOL_KIND, WLG_PROTOCOL_LABELS, type WlgDocumentType } from "@/lib/wlg-fiscal-protocol";
import { wlgCredentialState } from "@/lib/wlg-fiscal-client";
import { loadFiscalRejections } from "@/lib/wlg-fiscal-alerts";
import { WlgFiscalSetup } from "./wlg-fiscal-setup";
import { WlgPilotPanel } from "./wlg-pilot-panel";
import { validCnpj,digits,parseRecord } from "@/lib/wlg-pilot-client";
import { WLG_REVIEW_QUEUE_KIND } from "@/lib/wlg-fiscal-review-queue";
import styles from "./wlg-fiscal.module.css";

type Unit={id:string;name:string;active:boolean;state:string};
type Props={tenantCode:string;shopId:string;units:Unit[];canEdit:boolean;canView:boolean;restrictedUnit?:string|null;query:Record<string,string|string[]|undefined>;legacyNotes?:ReactNode;legacyXml?:ReactNode};
const tabs=[["visao","Visão geral",LayoutDashboard],["emitidas","Notas emitidas",FileText],["recebidas","Notas recebidas",FileDown],["processamento","Processamento fiscal",ListChecks],["config","Configuração fiscal",Settings],["automacoes","Automações",Workflow],["parceiro","Salão-parceiro",Users],["contabilidade","Contabilidade",Calculator]] as const;
const first=(v:string|string[]|undefined)=>Array.isArray(v)?v[0]:v;
const brl=(n:number)=>n.toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
const date=(v:Date|null)=>v?.toLocaleDateString("pt-BR",{timeZone:"America/Sao_Paulo"})??"—";
export async function WlgFiscalCenter({tenantCode,shopId,units,canEdit,canView,restrictedUnit,query,legacyNotes,legacyXml}:Props){
 if(!canView)return <>{legacyNotes}{legacyXml}</>;
 const visible=units.filter(unit=>unit.active&&(!restrictedUnit||unit.id===restrictedUnit));
 const chosen=visible.find(unit=>unit.id===first(query.fiscalUnit))??visible[0];
 if(!chosen)return <div className="card" style={{padding:16}}>Cadastre uma filial ativa para preparar a configuração fiscal.</div>;
 const requested=first(query.fiscalTab);
 const tab=tabs.some(item=>item[0]===requested)?requested:(query.nfseOk||query.nfseErro?"emitidas":query.fiscalResult?"config":"visao");
 const rejectionOnly=tab==="processamento"&&first(query.fiscalAlert)==="1";
 const rejectionRows=canEdit||rejectionOnly?await loadFiscalRejections(shopId,[chosen.id]):[];
 const [item,commands]=await Promise.all([
  prisma.centralItem.findUnique({where:{shop_kind_subject:{shop:shopId,kind:WLG_PROFILE_KIND,subject:chosen.id}},select:{data:true}}),
  tab==="visao"||tab==="processamento"?prisma.serviceCommand.findMany({where:{barberShopId:shopId,unitId:chosen.id,status:"CLOSED",closedAt:{not:null},...(rejectionOnly?{id:{in:rejectionRows.map(row=>row.commandId)}}:{})},orderBy:{closedAt:"desc"},take:rejectionOnly?200:20,select:{id:true,total:true,closedAt:true,items:{select:{kind:true}}}}):Promise.resolve([])
 ]);
 const draft=readFiscalDraft(item?.data),result=first(query.fiscalResult);
 const existing=tab==="config"&&canEdit?await prisma.barberShop.findUnique({where:{id:shopId},select:{document:true,legalName:true,tradeName:true,email:true,phone:true,isDemo:true,units:{where:{active:true},select:{id:true}}}}):null;
 const prefill=existing&&!existing.isDemo&&existing.units.length===1&&existing.units[0].id===chosen.id&&validCnpj(digits(existing.document))?{cnpj:digits(existing.document),legalName:existing.legalName??""}:undefined;
 const href=(target:string)=>"/erp/"+encodeURIComponent(tenantCode)+"/financeiro-gromma-nf?fiscalUnit="+encodeURIComponent(chosen.id)+"&fiscalTab="+target;
 // Read-only: no API call, transmission, or fabricated protocol. Scope to selected shop and commands.
 const protocolItems=commands.length?await prisma.centralItem.findMany({where:{shop:shopId,kind:WLG_PROTOCOL_KIND,subject:{in:commands.map(command=>command.id)}},select:{subject:true,data:true}}):[];
 const queueItems=commands.length&&process.env.VERCEL_ENV==="preview"?await prisma.centralItem.findMany({where:{shop:shopId,kind:WLG_REVIEW_QUEUE_KIND,subject:{in:commands.map(c=>c.id)}},select:{subject:true,data:true}}):[];
 const queued=new Map(queueItems.map(r=>[r.subject,parseRecord(r.data)]));
 const protocolByCommand=new Map(protocolItems.map(record=>[record.subject,record.data]));
 const table=<div className={styles.tableScroll}><table className={styles.protocolTable}><thead><tr><th>Comanda</th><th>Fechamento</th><th>Total registrado</th><th>Documento sugerido</th><th>Situação do protocolo</th><th>Motivo</th></tr></thead><tbody>
 {commands.map(command=>{
  const candidate=documentCandidates(command.items.map(line=>line.kind));
  const types:WlgDocumentType[]=[]; if(candidate.nfse)types.push("NFS-e");if(candidate.nfce)types.push("NFC-e");
  const records=readWlgProtocols(protocolByCommand.get(command.id),chosen.id,command.id);
  const review=queued.get(command.id);const inReview=review?.status==="REVIEW_REQUIRED"&&review.unitId===chosen.id&&review.commandId===command.id&&review.closedAt===command.closedAt?.toISOString();
  return <tr key={command.id}><td>{command.id.slice(-6).toUpperCase()}</td><td>{date(command.closedAt)}</td><td>{brl(Number(command.total))}</td>
   <td>{[...types,...(candidate.requiresReview?["Revisar itens"]:[])].join(" · ")}</td>
   <td>{types.length?<div className={styles.protocolStack}>{types.map(type=>{const record=records.find(x=>x.type===type);return <div key={type}><strong>{type}</strong><span className={styles.protocolStatus} data-status={record?.status??"NOT_SENT"}>{record?WLG_PROTOCOL_LABELS[record.status]:inReview?"Fila de revisão — teste":"Sem transmissão registrada"}</span><span className={styles.protocolNumber}>{record?.protocol?"Protocolo: "+record.protocol:"Sem protocolo"}</span>{record&&<small className={styles.muted}>Atualizado em {date(new Date(record.updatedAt))}</small>}{record?.environment==="homologation"&&<small className={styles.muted}>Teste — sem validade fiscal</small>}</div>})}</div>:<span className={styles.pill}>Revisar itens</span>}</td>
   <td>{types.length?<div className={styles.protocolStack}>{types.map(type=>{const record=records.find(x=>x.type===type);const negative=record?.status==="REJECTED"||record?.status==="DENIED";return <div key={type}><strong>{type}</strong>{negative?<p className={styles.protocolReason}>{record?.code?"Código "+record.code+" · ":""}{record?.reason??"Motivo não informado pelo autorizador."}</p>:<span className={styles.muted}>—</span>}</div>})}</div>:"—"}</td>
  </tr>;
 })}
 {!commands.length&&<tr><td colSpan={6}>{rejectionOnly?"Nenhuma rejeição recente registrada nesta filial.":"Nenhuma comanda fechada nesta filial."}</td></tr>}</tbody></table></div>;
 const days=new Map<string,number>();for(const c of [...commands].reverse()){const key=date(c.closedAt);days.set(key,(days.get(key)??0)+1);}
 const max=Math.max(1,...days.values());
 return <div className={styles.shell}>
 <header className={styles.header}><div><h2>GROMMA NF</h2><p className={styles.muted}>Central fiscal multiempresa</p></div><form method="get"><input type="hidden" name="fiscalTab" value={tab}/><label htmlFor="fiscalUnit">Filial</label><select id="fiscalUnit" name="fiscalUnit" defaultValue={chosen.id}>{visible.map(u=><option key={u.id} value={u.id}>{u.name}</option>)}</select><button className="btn secondary">Selecionar</button></form><span className={styles.pill}>Emissão bloqueada</span></header>
 <div className={styles.layout}>
 <nav className={styles.nav} aria-label="Navegação fiscal">{tabs.map(([id,label,Icon])=>id==="parceiro"?<span key={id} className={styles.lockedTab} aria-disabled="true" title="Disponível futuramente"><Icon size={17} aria-hidden="true"/>{label}<LockKeyhole size={14} aria-hidden="true"/></span>:<Link key={id} href={href(id)} aria-current={tab===id?"page":undefined}><Icon size={17} aria-hidden="true"/>{label}</Link>)}</nav>
 <div className={styles.content}>
 {canEdit&&rejectionRows.length>0&&<div className={styles.rejectionAlert} role="alert"><AlertTriangle size={20} aria-hidden="true"/><div><strong>{rejectionRows.reduce((sum,row)=>sum+row.count,0)} documento(s) fiscal(is) com rejeição ou negativa recente</strong><p>Confira o motivo retornado pelo autorizador antes de corrigir ou reenviar.</p></div><Link className="btn secondary" href={href("processamento")+"&fiscalAlert=1"}>Revisar rejeições</Link></div>}
 <div className={styles.tabTitle}><h2>{tabs.find(t=>t[0]===tab)?.[1]}</h2><span className={styles.pill}>Preparação WLG</span></div>
 {tab==="visao"&&<><div className={styles.cards}>
 <article className={styles.panel+" "+styles.metric}><span className={styles.muted}>Total das comandas em conferência</span><strong>{brl(commands.reduce((sum,c)=>sum+Number(c.total),0))}</strong></article>
 <article className={styles.panel+" "+styles.metric}><span className={styles.muted}>Comandas fechadas (até 20)</span><strong>{commands.length}</strong></article>
 <article className={styles.panel+" "+styles.metric}><span className={styles.muted}>Emitente WLG</span><strong>{draft?"Rascunho":"Pendente"}</strong></article></div>
 <div className={styles.setupGrid}><section className={styles.panel}><h3>Comandas recentes por dia</h3><p className={styles.muted}>Amostra das últimas comandas fechadas, não notas emitidas.</p>{days.size?<div className={styles.chart} role="img" aria-label={[...days].map(([d,n])=>d+": "+n).join(", ")}>{[...days].slice(-7).map(([d,n])=><div key={d}><span>{n}</span><i style={{height:(n/max*60)+"px"}}/><span>{d.slice(0,5)}</span></div>)}</div>:<p className={styles.muted}>Sem registros para exibir.</p>}</section>
 <section className={styles.panel}><h3>Documentos fiscais</h3><p className={styles.muted}>O faturamento fiscal e os indicadores de autorização serão exibidos após homologação e conciliação dos documentos.</p><Link className="btn" href={href("config")}>Configurar emitente</Link></section></div>
 <section className={styles.panel}><h3>Últimas comandas</h3><p className={styles.muted}>Protocolos e retornos por documento. Sem registro significa que não há transmissão registrada pela Gromma; documentos externos podem existir.</p>{table}</section></>}
 {tab==="config"&&<>{result==="saved"&&<p role="status">Rascunho fiscal salvo. Nenhuma emissão foi realizada.</p>}{result==="invalid"&&<p role="alert" className={styles.warning}>Não foi possível salvar. Confira os dados.</p>}{result==="denied"&&<p role="alert" className={styles.warning}>Sem permissão para alterar o cadastro fiscal.</p>}
 {canEdit?<WlgFiscalSetup key={chosen.id+":"+String(draft?.savedAt??"")} tenantCode={tenantCode} unitId={chosen.id} unitState={chosen.state} unitName={chosen.name} draft={draft} prefill={prefill} initialStep={result==="saved"?2:0} credentialsConfigured={wlgCredentialState()} homologationEnabled={process.env.WLG_HOMOLOGATION_ENABLED==="true"}/>:<section className={styles.panel}><h3>Cadastro do emitente</h3><p>{draft?"Rascunho cadastrado pelo proprietário.":"Nenhum rascunho cadastrado."}</p><p className={styles.muted}>Somente o proprietário pode alterar os dados.</p></section>}{canEdit&&<WlgPilotPanel shopId={shopId} tenantCode={tenantCode} unitId={chosen.id} draft={draft} result={first(query.pilotResult)} contact={existing&&!existing.isDemo?{tradeName:existing.tradeName,email:existing.email,phone:existing.phone}:undefined}/>}</>}
 {tab==="processamento"&&<><section className={styles.panel}><h3>Fluxo de emissão previsto</h3><div className={styles.flow}>{["Comanda fechada","Validar dados","Fila fiscal","Transmissão","Autorização","Entrega"].map(t=><span key={t}>{t}</span>)}</div><p className={styles.warning}>A emissão automática não está ativa.</p></section><section className={styles.panel}><h3>{rejectionOnly?"Rejeições fiscais recentes":"Conferência de comandas finalizadas"}</h3>{rejectionOnly&&<Link className="btn secondary" href={href("processamento")}>Ver todas as comandas recentes</Link>}<p className={styles.muted}>{rejectionOnly?"Retornos de produção recentes da filial (amostra limitada).":"Até 20 registros da filial."} Não é fila de transmissão; registros de revisão do piloto não equivalem a documentos fiscais. Operações podem ter documentos emitidos por outro fluxo. Protocolos e motivos aparecem quando há retorno registrado do autorizador.</p>{table}</section></>}
 {tab==="automacoes"&&<section className={styles.panel}><h3>Emissão automática por origem</h3><p className={styles.muted}>Preferência de emissão: {draft?.wantsAutomation?"Solicitada":"Não solicitada"}. Nenhuma automação WLG está habilitada.</p><div className={styles.checklist}>{["Comanda","Frente de caixa","Totem","Assinaturas"].map(name=><div key={name}><strong>{name}</strong><span className={styles.pill}>Bloqueada</span></div>)}</div>{canEdit&&<Link className="btn secondary" href={href("config")}>Editar preferências</Link>}</section>}
 {tab==="parceiro"&&<section className={styles.panel}><h3><LockKeyhole size={18} aria-hidden="true"/> Salão-parceiro</h3><p>Funcionalidade bloqueada por enquanto. A liberação depende da validação fiscal e contábil do modelo.</p></section>}
 {tab==="emitidas"&&<><section className={styles.panel}><h3>Notas emitidas</h3><p className={styles.muted}>Nenhuma transmissão WLG está habilitada. Consulte abaixo os documentos vinculados pelo fluxo de assinaturas existente.</p><span className={styles.pill}>Emissão avulsa indisponível</span></section>{legacyNotes}</>}
 {tab==="recebidas"&&<><section className={styles.panel}><h3>Notas recebidas</h3><p className={styles.muted}>A consulta automática à API WLG será habilitada após homologação. Os arquivos existentes permanecem disponíveis para exportação.</p></section>{legacyXml}</>}
 {tab==="contabilidade"&&<><section className={styles.panel}><h3>Portal da contabilidade</h3><p className={styles.muted}>Documentos fiscais arquivados e acesso ao portal existente. Novos XMLs e PDFs WLG dependem de autorização fiscal.</p><Link className="btn secondary" href={"/erp/"+encodeURIComponent(tenantCode)+"/financeiro-portal-contador"}>Abrir portal do contador</Link></section>{legacyXml}</>}
 </div></div></div>;
}
