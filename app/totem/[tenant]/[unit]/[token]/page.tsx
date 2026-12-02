import {notFound} from "next/navigation";
import {prisma} from "@/lib/prisma";
import {readWorkspace} from "@/lib/erp-workspace";
import {readTotems,validTotemToken,totemPath} from "@/lib/totem-config";
import {dayKey} from "@/lib/customer-reports-model";
import {requestTotemAppointment} from "./actions";
export const dynamic="force-dynamic";
export const metadata={title:"Totem · Agendamento",robots:{index:false,follow:false},referrer:"no-referrer"};
export default async function PublicTotem({params,searchParams}:{params:Promise<{tenant:string;unit:string;token:string}>;searchParams:Promise<Record<string,string|string[]|undefined>>}){
 const {tenant:raw,unit,token}=await params,tenant=raw.toUpperCase(),q=await searchParams;
 if(!validTotemToken(token))notFound();
 const shop=await prisma.barberShop.findUnique({where:{tenantCode:tenant},select:{tradeName:true,status:true,accessReleased:true,activePlan:true,requestedPlan:true,enabledFeatures:true,units:{where:{id:unit,active:true},select:{id:true,name:true}},services:{where:{active:true},select:{id:true,name:true},orderBy:{name:"asc"}},users:{where:{active:true,role:{in:["BARBER","OWNER","MANAGER"]},OR:[{unitId:unit},{unitId:null}]},select:{id:true,name:true},orderBy:{name:"asc"}}}});
 const cfg=shop?readTotems(shop.enabledFeatures)[unit]:null;
 if(!shop||shop.status!=="APPROVED"||!shop.accessReleased||(shop.activePlan??shop.requestedPlan)!=="PRO"||!shop.units.length||!cfg?.enabled||cfg.token!==token)notFound();
 const ws=readWorkspace(shop.enabledFeatures),services=shop.services.filter(s=>!ws.serviceCatalogSettings[s.id]?.hidden),today=dayKey(new Date());
 return <main className="gromma-public-totem" style={{background:cfg.background,color:cfg.text,"--totem-accent":cfg.accent} as React.CSSProperties}>
 <section><header>{cfg.logo&&<img src={cfg.logo} alt="Logotipo" referrerPolicy="no-referrer"/>}<p>{shop.units[0].name}</p><h1>{cfg.name||shop.tradeName}</h1><p>{cfg.welcome}</p></header>
 {q.enviado==="1"?<div className="totem-request-result" role="status"><h2>Solicitação recebida!</h2><p>A equipe confirmará o horário. Nenhum agendamento está confirmado ainda.</p><a href={totemPath(tenant,unit,token)}>Novo atendimento</a></div>:<form action={requestTotemAppointment}>
 <h2>Solicitar agendamento</h2><p>Informe seus dados e preferências. A equipe confirmará a disponibilidade.</p>
 {q.erro==="1"&&<p role="alert">Não foi possível enviar. Confira os dados ou procure a recepção.</p>}
 <input type="hidden" name="tenant" value={tenant}/><input type="hidden" name="unit" value={unit}/><input type="hidden" name="token" value={token}/>
 <label>Nome completo<input name="name" autoComplete="off" required minLength={3} maxLength={100}/></label><label>Telefone / WhatsApp<input name="phone" type="tel" autoComplete="off" required maxLength={30}/></label>
 <label>Serviço<select name="service" required><option value="">Selecione</option>{services.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
 <label>Profissional<select name="barber"><option value="">Sem preferência</option>{shop.users.map(u=><option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
 <label>Data desejada<input type="date" name="day" min={today} required/></label><label>Horário desejado (opcional)<input type="time" name="time"/></label>
 <small>Os dados serão utilizados pela barbearia para retornar e organizar o atendimento.</small><button type="submit" disabled={!services.length}>Enviar solicitação</button></form>}
 <footer>Autoatendimento · Gromma Barber</footer></section></main>;
}
