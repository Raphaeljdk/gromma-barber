"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { loadCustomerSlots, bookCustomerAppointment, cancelCustomerAppointment } from "@/app/barbearia/[tenant]/cliente/actions";
type Visit={id:string;unitId:string;unitName:string;barberId:string;barberName:string;serviceIds:string[];serviceName:string;day:string;time:string;status:string;editable:boolean};
type Props={slug:string;units:{id:string;name:string}[];professionals:{id:string;name:string;unitId:string|null}[];services:{id:string;name:string;price:number;duration:number}[];visits:Visit[];today:string;maxDate:string;};
const statusNames:Record<string,string>={SCHEDULED:"Agendado",CONFIRMED:"Confirmado",CHECKED_IN:"No local",IN_SERVICE:"Em atendimento",COMPLETED:"Concluído",CANCELED:"Cancelado",NO_SHOW:"Não compareceu"};
const money=(n:number)=>n.toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
export function CustomerPortalBooking({slug,units,professionals,services,visits,today,maxDate}:Props){
 const router=useRouter(),[unitId,setUnit]=useState(""),[barberId,setBarber]=useState(""),[serviceIds,setServices]=useState<string[]>([]),[day,setDay]=useState(today),[time,setTime]=useState(""),[times,setTimes]=useState<string[]>([]),[searched,setSearched]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState(""),[appointmentId,setAppointment]=useState("");
 const chosen=services.filter(s=>serviceIds.includes(s.id));
 const input={unitId,barberId,serviceIds,day,time,appointmentId:appointmentId||undefined};
 function clearTimes(){setTime("");setTimes([]);setSearched(false);setMessage("");}
 function reset(){setUnit("");setBarber("");setServices([]);setDay(today);setAppointment("");clearTimes();}
 async function search(){setBusy(true);clearTimes();try{const result=await loadCustomerSlots(slug,input);if(result.ok){setTimes(result.times);setSearched(true);}else setMessage(result.error);}catch{setMessage("Não foi possível consultar os horários.");}finally{setBusy(false);}}
 async function save(){if(!time)return;setBusy(true);setMessage("");try{const result=await bookCustomerAppointment(slug,input);if(result.ok){reset();setMessage("Agendamento salvo! Consulte a confirmação em Meus agendamentos.");router.refresh();}else{setMessage(result.error);setTime("");setTimes([]);setSearched(false);}}catch{setMessage("Não foi possível confirmar a reserva.");}finally{setBusy(false);}}
 async function cancel(id:string){if(!window.confirm("Cancelar este agendamento?"))return;setBusy(true);setMessage("");try{const result=await cancelCustomerAppointment(slug,id);if(result.ok){setMessage("Agendamento cancelado.");router.refresh();}else setMessage(result.error);}catch{setMessage("Não foi possível cancelar.");}finally{setBusy(false);}}
 function edit(v:Visit){setAppointment(v.id);setUnit(v.unitId);setBarber(v.barberId);setServices(v.serviceIds);setDay(v.day>=today?v.day:today);clearTimes();document.getElementById("portal-booking")?.scrollIntoView({behavior:"smooth"});}
 return <>
 <section className="customer-portal-card" id="portal-booking"><h2>{appointmentId?"Remarcar horário":"Novo agendamento"}</h2>
 <fieldset disabled={busy} className="customer-portal-fields">
 <label>Filial<select value={unitId} onChange={e=>{setUnit(e.target.value);setBarber("");clearTimes();}}><option value="">Selecione</option>{units.map(u=><option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
 <div><strong>Serviços</strong><div className="customer-portal-services">{services.map(s=><label key={s.id} className="customer-portal-service"><input type="checkbox" checked={serviceIds.includes(s.id)} onChange={e=>{setServices(ids=>e.target.checked?[...ids,s.id].slice(0,8):ids.filter(x=>x!==s.id));clearTimes();}}/><span>{s.name}<small>{s.duration} min</small></span><b>{money(s.price)}</b></label>)}</div>{chosen.length>0&&<p>{chosen.length} serviço(s) · {chosen.reduce((a,s)=>a+s.duration,0)} min · {money(chosen.reduce((a,s)=>a+s.price,0))}</p>}</div>
 <label>Profissional<select value={barberId} disabled={!unitId||busy} onChange={e=>{setBarber(e.target.value);clearTimes();}}><option value="">Selecione</option>{professionals.filter(p=>!p.unitId||p.unitId===unitId).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
 <label>Data<input type="date" min={today} max={maxDate} value={day} onChange={e=>{setDay(e.target.value);clearTimes();}}/></label>
 <button type="button" className="customer-portal-primary" disabled={busy||!unitId||!barberId||!chosen.length||!day} onClick={search}>Buscar horários disponíveis</button>
 {searched&&<div><strong>Horários</strong>{times.length?<div className="customer-portal-times">{times.map(t=><button type="button" key={t} aria-pressed={time===t} onClick={()=>setTime(t)}>{t}</button>)}</div>:<p>Nenhum horário disponível para esta seleção.</p>}</div>}
 {time&&<><p>Confirme {units.find(u=>u.id===unitId)?.name} · {professionals.find(p=>p.id===barberId)?.name} · {day.split("-").reverse().join("/")} às {time}. Total estimado: {money(chosen.reduce((a,s)=>a+s.price,0))}. Pagamento diretamente na barbearia.</p><button type="button" className="customer-portal-primary" onClick={save}>Confirmar {appointmentId?"remarcação":"agendamento"}</button></>}
 {appointmentId&&<button type="button" className="customer-portal-secondary" onClick={reset}>Desistir da remarcação</button>}
 </fieldset>{message&&<p role="status" className="customer-portal-message">{message}</p>}
 </section>
 <section className="customer-portal-card"><h2>Meus agendamentos</h2>{!visits.length&&<p>Ainda não há agendamentos.</p>}{visits.map(v=><article className="customer-portal-visit" key={v.id}><strong>{v.serviceName}</strong><span>{v.day.split("-").reverse().join("/")} às {v.time} · {v.unitName}</span><span>{v.barberName} · {statusNames[v.status]||v.status}</span>{v.editable&&<div className="customer-portal-visit-actions"><button disabled={busy} className="customer-portal-secondary" type="button" onClick={()=>edit(v)}>Remarcar</button><button disabled={busy} className="customer-portal-secondary" type="button" onClick={()=>cancel(v.id)}>Cancelar</button></div>}</article>)}</section>
 </>;
}
