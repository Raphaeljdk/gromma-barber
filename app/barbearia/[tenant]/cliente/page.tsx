import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { shopFor, portalPath, portalAccount } from "@/lib/customer-portal-auth";
import { readWorkspace } from "@/lib/erp-workspace";
import { agendaDateKey, addAgendaDays, agendaTime } from "@/lib/agenda";
import { effectiveServiceMinutes } from "@/lib/service-scheduling";
import { canCancelOnline, unitPolicy } from "@/lib/unit-operations-policy";
import { createCustomerAccess, loginCustomerAccess, logoutCustomerAccess } from "./actions";
import { CustomerPortalBooking } from "@/components/customer-portal-booking";

export const dynamic="force-dynamic";
export default async function CustomerPortal({params,searchParams}:{params:Promise<{tenant:string}>;searchParams:Promise<{cadastro?:string;erro?:string}>}){
 const {tenant}=await params,qs=await searchParams,s=await shopFor(tenant);
 if(!s)notFound();
 const slug=s.slug||s.tenantCode!;
 if(tenant!==slug)redirect(portalPath(s));
 const path=portalPath(s),ws=readWorkspace(s.enabledFeatures),account=await portalAccount(s);
 const registration=qs.cadastro==="1";
 return <main className="customer-portal" style={{"--portal-accent":ws.branding.accentColor} as React.CSSProperties}>
 <div className="customer-portal-wrap">
 <header className="customer-portal-header">
 <Link href={"/barbearia/"+encodeURIComponent(slug)}>{ws.branding.logoUrl?<img src={ws.branding.logoUrl} alt="" width={44} height={44}/>:<span className="customer-portal-monogram">{s.tradeName[0]}</span>}<strong>{s.tradeName}</strong></Link>
 {account?<form action={logoutCustomerAccess.bind(null,slug)}><button className="customer-portal-secondary" type="submit">Sair</button></form>:<Link href={"/barbearia/"+encodeURIComponent(slug)}>Voltar ao site</Link>}
 </header>
 {!account? <section className="customer-portal-card customer-portal-auth">
 <h1>{registration?"Crie sua conta":"Minha conta"}</h1>
 <p>{registration?"Seu acesso é válido em todas as filiais desta barbearia.":"Entre para agendar e acompanhar seus atendimentos."}</p>
 {qs.erro&&<p role="alert" className="customer-portal-message">{String(qs.erro).slice(0,180)}</p>}
 <form action={(registration?createCustomerAccess:loginCustomerAccess).bind(null,slug)} className="customer-portal-fields">
 {registration&&<><label>Nome completo ou razão social<input name="name" autoComplete="name" required minLength={3} maxLength={120}/></label>
 <label>CPF ou CNPJ<input name="document" inputMode="numeric" required maxLength={30}/></label>
 <label>Celular com DDD<input name="phone" type="tel" autoComplete="tel" required maxLength={30}/></label>
 <label>Data de nascimento (pessoa física, opcional)<input type="date" name="birthDate" max={agendaDateKey(new Date())}/></label></>}
 <label>E-mail<input type="email" name="email" autoComplete="email" required maxLength={180}/></label>
 <label>Senha<input type="password" name="password" autoComplete={registration?"new-password":"current-password"} required minLength={registration?10:1} maxLength={128}/></label>
 {registration&&<label>Confirme sua senha<input type="password" name="confirmPassword" autoComplete="new-password" required minLength={10} maxLength={128}/></label>}
 <button className="customer-portal-primary" type="submit">{registration?"Criar conta":"Entrar"}</button>
 </form>
 <Link href={registration?path:path+"?cadastro=1"}>{registration?"Já tenho conta":"Ainda não tenho conta — cadastrar"}</Link>
 {registration&&<p className="customer-portal-small">Já possui cadastro presencial? Procure a recepção para vincular seu acesso com segurança.</p>}
 </section>:<PortalHome slug={slug} shop={s} account={account}/>}
 </div></main>;
}
async function PortalHome({slug,shop,account}:{slug:string;shop:NonNullable<Awaited<ReturnType<typeof shopFor>>>;account:NonNullable<Awaited<ReturnType<typeof portalAccount>>>}){
 const ws=readWorkspace(shop.enabledFeatures),now=new Date();
 const [units,services,professionals,appointments]=await Promise.all([
 prisma.barberShopUnit.findMany({where:{barberShopId:shop.id,active:true},select:{id:true,name:true},orderBy:{name:"asc"}}),
 prisma.service.findMany({where:{barberShopId:shop.id,active:true},select:{id:true,name:true,price:true,durationMinutes:true},orderBy:{name:"asc"}}),
 prisma.shopUser.findMany({where:{barberShopId:shop.id,active:true,role:{in:["OWNER","MANAGER","BARBER"]}},select:{id:true,name:true,unitId:true},orderBy:{name:"asc"}}),
 prisma.appointment.findMany({where:{barberShopId:shop.id,customerId:account.customerId},orderBy:{startsAt:"desc"},take:100,select:{id:true,source:true,startsAt:true,status:true,unit:{select:{id:true,name:true}},service:{select:{id:true,name:true}},barber:{select:{id:true,name:true}}}})
 ]);
 const visits=appointments.map(a=>({id:a.id,unitId:a.unit.id,unitName:a.unit.name,barberId:a.barber?.id||"",barberName:a.barber?.name||"Não definido",serviceIds:ws.bookedServices.find(b=>b.appointmentId===a.id)?.services.map(x=>x.id)??(a.service?[a.service.id]:[]),serviceName:ws.bookedServices.find(b=>b.appointmentId===a.id)?.services.map(x=>x.name).join(", ")||a.service?.name||"Atendimento",day:agendaDateKey(a.startsAt),time:agendaTime(a.startsAt),status:a.status,editable:a.source==="CUSTOMER_PORTAL"&&["SCHEDULED","CONFIRMED"].includes(a.status)&&a.startsAt>now&&canCancelOnline(a.startsAt,now,unitPolicy(ws,a.unit.id).cancellationMinutes)}));
 const membership=ws.clubMembers.find(m=>m.customerId===account.customerId&&m.status==="ACTIVE"),plan=membership?ws.clubPlans.find(p=>p.id===membership.planId):null;
 return <>
 <div className="customer-portal-heading"><h1>Olá, {account.customer.name.split(" ")[0]}!</h1><p>Agende em qualquer filial de {shop.tradeName}.</p></div>
 <CustomerPortalBooking slug={slug} units={units} professionals={professionals} services={services.filter(s=>!ws.serviceCatalogSettings[s.id]?.hidden).map(s=>({id:s.id,name:s.name,price:Number(s.price),duration:effectiveServiceMinutes(s.durationMinutes,ws.serviceCatalogSettings[s.id])})).filter(s=>s.duration>0)} visits={visits} today={agendaDateKey(now)} maxDate={addAgendaDays(agendaDateKey(now),90)}/>
 <section className="customer-portal-card"><h2>Minha assinatura</h2>{plan?<p>{plan.name} · Consulte os benefícios e condições com sua unidade.</p>:<p>Nenhuma assinatura ativa.</p>}<p>Contratação e pagamentos online indisponíveis durante a fase de testes.</p></section>
 <section className="customer-portal-card"><h2>Meu cadastro</h2><p>{account.customer.name}</p><p>{account.email} · {account.phone}</p><p>CPF/CNPJ: •••••{account.document.slice(-4)}</p></section>
 </>;
}
