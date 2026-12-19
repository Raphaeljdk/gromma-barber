"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import {CheckCircle2,Scissors,ArrowLeft} from "lucide-react";
import {modules} from "./totem-modules";
import type {Access,Identity} from "@/lib/totem-booking";
import type {TotemConfig} from "@/lib/totem-config";
import {totemStyle} from "@/lib/totem-theme";
import {getSlots,confirmBooking,confirmCheckin,lookupBooking,listArrivals,refreshCheckout,findCheckout} from "@/app/totem/[tenant]/[unit]/[token]/actions";
type Brand=Omit<TotemConfig,"token"|"enabled">&{branch:string};
type Catalog={services:{id:string;name:string;price:number;duration:number}[];users:{id:string;name:string}[]};
type Slot={time:string;barberId:string;barberName:string};
type Checkout={expires:number;signature:string;revision:string;pending:string|null;catalog:{code:string;price:number;name:string}[];id:string;total:number;subtotal:number;discount:number;items:{id:string;description:string;unitPrice:number;quantity:number;total:number}[]};
const currency=(n:number)=>n.toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
type Done={code:string;service:string;professional:string;day:string;time:string};
const blank=(mode:Identity["mode"]):Identity=>({mode,name:"",phone:"",cpf:"",email:"",birthDate:""});

export function PublicTotemFlow({access,brand,catalog,today}:{access:Access;brand:Brand;catalog:Catalog;today:string}){
 const [masked,mask]=useState<string|null>(null);
 const [options,setOptions]=useState<{id:string;label:string}[]|null>(null);
 const [screen,S]=useState<"profile"|"identify"|"home"|"schedule"|"times"|"confirm"|"checkin"|"checkout"|"done"|"arrived"|"checkoutFound">("home"),[identity,I]=useState(blank("booking")),[service,V]=useState(""),[barber,B]=useState(""),[day,D]=useState(today),[slots,L]=useState<Slot[]>([]),[selected,P]=useState<Slot|null>(null),[done,F]=useState<Done|null>(null),[checkMethod,CM]=useState<"phone"|"cpf">("phone"),[busy,U]=useState(false),[error,E]=useState(""),[searched,Q]=useState(false);
 const [checkout,setCheckout]=useState<Checkout|null>(null),[page,setPage]=useState(0),[week,setWeek]=useState(0);
 const lock=useRef(false);
 const [moduleChoice,setModuleChoice]=useState<"booking"|"checkin"|"checkout">("booking");
 const reset=useCallback(()=>{if(lock.current)return;mask(null);setOptions(null);S("home");I(blank("booking"));V("");B("");D(today);L([]);P(null);F(null);CM("phone");E("");Q(false);setCheckout(null);setPage(0);setWeek(0);},[today]);
 useEffect(()=>{if(screen==="home"||busy)return;let timer:ReturnType<typeof setTimeout>;const restart=()=>{clearTimeout(timer);timer=setTimeout(reset,screen==="done"||screen==="arrived"?12000:screen==="checkoutFound"?60000:180000);};restart();window.addEventListener("pointerdown",restart);window.addEventListener("keydown",restart);return()=>{clearTimeout(timer);window.removeEventListener("pointerdown",restart);window.removeEventListener("keydown",restart);};},[screen,busy,reset]);
 useEffect(()=>{
   if(screen!=="checkoutFound"||busy||!checkout?.pending||!checkout.signature)return;
   const {id,expires,signature,revision}=checkout;
   let disposed=false;
   let timer:ReturnType<typeof setTimeout>;
   async function poll(){
     if(disposed||Date.now()>=expires)return;
     if(!document.hidden){
       const result=await refreshCheckout(access,id,expires,signature,revision).catch(()=>undefined);
       if(disposed||lock.current)return;
       if(result===null){reset();return;}
       if(result){
         setCheckout(prev=>prev&&prev===checkout?{...prev,...result}:prev);
         setPage(0);
         return;
       }
     }
     timer=setTimeout(poll,8000);
   }
   timer=setTimeout(poll,8000);
   return ()=>{disposed=true;clearTimeout(timer);};
 },[screen,checkout,access,busy,reset]);
 function choose(id:typeof modules[number]["id"]){I(i=>({...i,mode:id==="booking"?"booking":"existing"}));E("");setModuleChoice(id);S("identify");}
 function clear(){L([]);P(null);Q(false);E("");setPage(0);}
 async function run(fn:()=>Promise<void>){if(lock.current)return;lock.current=true;U(true);E("");try{await fn();}catch{E("Não foi possível concluir. Confira com a recepção antes de tentar novamente.");}finally{lock.current=false;U(false);}}
 const field=(k:keyof Identity,v:string)=>I(i=>({...i,[k]:v}));
 const fields=<><label>Nome completo<input autoComplete="off" required minLength={3} maxLength={120} value={identity.name} onChange={e=>field("name",e.target.value)}/></label><label>Telefone com DDD<input autoComplete="off" type="tel" maxLength={40} value={identity.phone} onChange={e=>field("phone",e.target.value)}/></label><label>CPF (alternativa ao telefone para clientes cadastrados)<input autoComplete="off" inputMode="numeric" maxLength={20} value={identity.cpf} onChange={e=>field("cpf",e.target.value)}/></label>{identity.mode==="new"&&<><label>E-mail (opcional)<input type="email" value={identity.email} onChange={e=>field("email",e.target.value)}/></label><label>Nascimento (opcional)<input type="date" max={today} value={identity.birthDate} onChange={e=>field("birthDate",e.target.value)}/></label></>}</>;
 const style=totemStyle(brand);
 return <main className="gromma-kiosk" data-totem-brand style={style}><div className="kiosk-shell"><header><div className="kiosk-logo" style={{justifyContent:brand.logoPosition==="left"?"flex-start":brand.logoPosition==="right"?"flex-end":"center"}}>{brand.logo?<img src={brand.logo} alt="Logotipo" referrerPolicy="no-referrer" style={{width:brand.logoSize??100,height:brand.logoSize??100}}/>:<Scissors size={42}/>}</div><p>{brand.branch}</p><h1>{brand.name}</h1><p>{brand.welcome==="Bem-vindo! Solicite seu atendimento."?"Bem-vindo! Escolha seu atendimento.":brand.welcome}</p></header>
 {screen!=="home"&&<button type="button" className="kiosk-back" disabled={busy} onClick={reset}><ArrowLeft size={18}/> Início</button>}
 {error&&<p className="kiosk-error" role="alert">{error}</p>}
 {screen==="identify"&&<form onSubmit={e=>{e.preventDefault();const n=(checkMethod==="cpf"?identity.cpf:identity.phone).replace(/\D/g,"");if(checkMethod==="cpf"?n.length!==11:!/^\d{10,11}$/.test(n)){E("Informe telefone com DDD ou CPF válido.");return;}E("");if(moduleChoice!=="booking"){S(moduleChoice);return;}
 void run(async()=>{
 const r=await lookupBooking(access,{phone:checkMethod==="phone"?n:"",cpf:checkMethod==="cpf"?n:""});
 if(!r.ok){E(r.error);return;}
 mask(r.data);I({...blank(r.data?"existing":"new"),[checkMethod]:n});S("profile");
 });}}><h2>Identifique-se</h2><div className="kiosk-check-method" role="group" aria-label="Forma de identificação"><button type="button" aria-pressed={checkMethod==="phone"} onClick={()=>{CM("phone");I(blank("booking"));}}>Telefone com DDD</button><button type="button" aria-pressed={checkMethod==="cpf"} onClick={()=>{CM("cpf");I(blank("booking"));}}>CPF</button></div><label>{checkMethod==="cpf"?"CPF":"Telefone com DDD"}<input required autoComplete="off" inputMode="numeric" placeholder={checkMethod==="cpf"?"000.000.000-00":"(11) 99999-9999"} value={checkMethod==="cpf"?identity.cpf:identity.phone} onChange={e=>field(checkMethod==="cpf"?"cpf":"phone",e.target.value)}/></label><button disabled={busy} className="kiosk-primary">Continuar</button></form>}
 {screen==="profile"&&<form onSubmit={e=>{e.preventDefault();if(identity.mode==="new"&&!identity.phone){E("Informe telefone com DDD.");return;}clear();S("schedule")}}>
 <h2>{masked?"Confirme seu cadastro · "+masked:"Novo cadastro"}</h2><p>Confirme seu nome completo. O cadastro será salvo junto com o agendamento.</p>
 {fields}<button className="kiosk-primary">Continuar</button><button type="button" onClick={()=>S("identify")}>Voltar</button></form>}
 {screen==="schedule"&&<button type="button" disabled={busy} onClick={()=>S("profile")}>Voltar</button>}
 {screen==="times"&&<button type="button" onClick={()=>S("schedule")}>Voltar para datas</button>}
 {screen==="confirm"&&<button type="button" onClick={()=>S("times")}>Voltar para horários</button>}
 {screen==="home"&&<><h2>Como podemos ajudar?</h2><div className="kiosk-modules">{modules.map(m=><button key={m.id} onClick={()=>choose(m.id)}><m.icon size={32}/><strong>{m.title}</strong><span>{m.description}</span></button>)}</div></>}
 {screen==="schedule"&&<><form onSubmit={e=>{e.preventDefault();void run(async()=>{clear();const r=await getSlots(access,service,barber,day);if(r.ok){L(r.data);Q(true);S("times");}else E(r.error);});}}><h2>Escolha seu atendimento</h2><fieldset disabled={busy}><label>Serviço<select required value={service} onChange={e=>{V(e.target.value);clear();}}><option value="">Selecione</option>{catalog.services.map(s=><option key={s.id} value={s.id}>{s.name} · {s.duration} min · {s.price.toLocaleString("pt-BR",{style:"currency",currency:"BRL"})}</option>)}</select></label><label>Profissional<select value={barber} onChange={e=>{B(e.target.value);clear();}}><option value="">Sem preferência</option>{catalog.users.map(u=><option key={u.id} value={u.id}>{u.name}</option>)}</select></label><label>Escolha o dia</label><div className="kiosk-slots">{Array.from({length:7},(_,i)=>{const d=new Date(today+"T12:00:00Z");d.setUTCDate(d.getUTCDate()+week*7+i);const key=d.toISOString().slice(0,10);return <button type="button" key={key} disabled={week*7+i>90} aria-pressed={day===key} onClick={()=>{D(key);clear();}}><strong>{d.getUTCDate()}</strong><span>{d.toLocaleDateString("pt-BR",{weekday:"short",month:"short",timeZone:"UTC"})}</span></button>})}</div><div className="kiosk-check-method"><button type="button" disabled={week===0} onClick={()=>{setWeek(w=>w-1);D("");clear();}}>Semana anterior</button><button type="button" disabled={week>=12} onClick={()=>{setWeek(w=>w+1);D("");clear();}}>Próxima semana</button></div><button className="kiosk-primary" disabled={!service||!day||busy}>{busy?"Consultando…":"Ver horários disponíveis"}</button></fieldset></form>
 </>}
 {screen==="times"&&searched&&<section className="kiosk-panel"><h2>Horários disponíveis</h2>{!slots.length?<p>Nenhum horário disponível. Escolha outra data ou profissional.</p>:<div className="kiosk-slots">{slots.slice(page*10,page*10+10).map(s=><button key={s.time+s.barberId} disabled={busy} aria-pressed={selected?.time===s.time&&selected?.barberId===s.barberId} onClick={()=>{P(s);S("confirm");}}><strong>{s.time}</strong><span>{s.barberName}</span></button>)}</div>}{slots.length>10&&<div className="kiosk-check-method"><button disabled={page===0} onClick={()=>setPage(p=>p-1)}>Anterior</button><span>{page+1} de {Math.ceil(slots.length/10)}</span><button disabled={(page+1)*10>=slots.length} onClick={()=>setPage(p=>p+1)}>Próxima</button></div>}</section>}
 {screen==="confirm"&&selected&&<form onSubmit={e=>{e.preventDefault();void run(async()=>{const r=await confirmBooking(access,{identity,serviceId:service,barberId:selected.barberId,day,time:selected.time});if(r.ok){F(r.data);I(blank("booking"));S("done");}else{clear();S("schedule");E(r.error);}});}}><h2>Confirmar · {selected.time} · {selected.barberName}</h2><fieldset disabled={busy}><p>{brand.branch} · {catalog.services.find(s=>s.id===service)?.name} · {day.split("-").reverse().join("/")}</p><button className="kiosk-primary">{busy?"Confirmando…":"Confirmar agendamento"}</button></fieldset><small>Seu cadastro será usado somente para organizar o atendimento.</small></form>}
 {(screen==="checkin"||screen==="checkout")&&<form onSubmit={e=>{e.preventDefault();const form=new FormData(e.currentTarget);void run(async()=>{
 const identification={phone:checkMethod==="cpf"?"":identity.phone,cpf:checkMethod==="cpf"?identity.cpf:""};
 if(screen==="checkout"){const r=await findCheckout(access,{...identification,password:String(form.get("password")||"")});if(!r.ok){E(r.error);return;}setCheckout(r.data);setPage(0);S("checkoutFound");}
 else{if(!options){const r=await listArrivals(access,identification);if(!r.ok){E(r.error);return;}setOptions(r.data);return;}
 const r=await confirmCheckin(access,{...identification,code:String(form.get("slot")||"")});if(!r.ok){E(r.error);return;}I(blank("booking"));S("arrived");}
 });}}><h2>{screen==="checkout"?"Localizar comanda":"Realizar check-in"}</h2><p>{screen==="checkin"?"Confirme sua chegada para o agendamento de hoje.":"Consulte a comanda vinculada ao seu cadastro."}</p><fieldset disabled={busy}><button type="button" className="kiosk-back" onClick={()=>{setOptions(null);E("");S("identify");}}>Alterar identificação</button>
 {screen==="checkout"?<label>Senha do portal do cliente<input required type="password" autoComplete="off" name="password" maxLength={128}/></label>:options?.length===0?<p>Sem horários aguardando check-in hoje nesta filial. <button type="button" onClick={()=>{reset();setModuleChoice("booking");S("identify")}}>Novo agendamento</button></p>:options?.map(o=><label key={o.id}><input type="radio" name="slot" value={o.id} required/>{o.label}</label>)}
 <button hidden={screen==="checkin"&&options?.length===0} className="kiosk-primary">{busy?"Validando…":screen==="checkout"?"Localizar comanda":options?"Confirmar check-in":"Consultar horários de hoje"}</button></fieldset></form>}
 {screen==="done"&&done&&<section className="kiosk-panel kiosk-success"><CheckCircle2 size={48}/><h2>Agendamento confirmado!</h2><p>{done.service} · {done.professional}</p><strong>{done.day.split("-").reverse().join("/")} às {done.time}</strong><small>Código para check-in: {done.code}</small><button className="kiosk-primary" onClick={reset}>Voltar ao início</button></section>}
 {screen==="arrived"&&<section className="kiosk-panel kiosk-success"><CheckCircle2 size={48}/><h2>Check-in realizado!</h2><p>Seu atendimento está marcado como No local na agenda.</p><button className="kiosk-primary" onClick={reset}>Voltar ao início</button></section>}
 {screen==="checkoutFound"&&checkout&&<section className="kiosk-panel kiosk-success"><CheckCircle2 size={48}/><h2>Comanda localizada</h2><div>{checkout.items.slice(page*6,page*6+6).map(item=><p key={item.id}>{item.quantity} × {item.description} ({currency(item.unitPrice)}) — {currency(item.total)}</p>)}</div>{checkout.items.length>6&&<div className="kiosk-check-method"><button disabled={page===0} onClick={()=>setPage(p=>p-1)}>Anterior</button><span>{page+1} de {Math.ceil(checkout.items.length/6)}</span><button disabled={(page+1)*6>=checkout.items.length} onClick={()=>setPage(p=>p+1)}>Próxima</button></div>}<p>Subtotal: {currency(checkout.subtotal)} · Desconto: {currency(checkout.discount)}</p><h2 aria-live="polite">Total: {currency(checkout.total)}</h2><p>Finalize na recepção enquanto a integração estiver indisponível.</p><details><summary className="kiosk-primary">Adicionar mais itens</summary>
 <form onSubmit={e=>{
 e.preventDefault();const form=new FormData(e.currentTarget);e.currentTarget.reset();
 const item=checkout.catalog.find(x=>x.code===form.get("item"));
 void run(async()=>{
 const r=await findCheckout(access,{phone:checkMethod==="phone"?identity.phone:"",cpf:checkMethod==="cpf"?identity.cpf:"",password:String(form.get("secret")??""),request:item?{revision:checkout.revision,code:item.code,price:item.price}:undefined});
 if(!r.ok){E(r.error);return;}setCheckout(r.data);setPage(0);
 });
 }}>
 {checkout.pending?<p>Aguardando aprovação da equipe · {checkout.pending}</p>:<label>Solicitar uma unidade<select name="item"><option value="">Apenas atualizar comanda</option>{checkout.catalog.map(x=><option key={x.code} value={x.code}>{x.name} · {currency(x.price)}</option>)}</select></label>}
 <label>Confirme a senha do portal<input type="password" autoComplete="off" name="secret" required maxLength={128}/></label>
 <button disabled={busy} className="kiosk-primary">{checkout.pending?"Atualizar comanda":"Enviar à equipe ou atualizar"}</button></form></details>
 <details><summary className="kiosk-primary">Pagar comanda</summary><div className="kiosk-check-method"><button disabled>Débito</button><button disabled>Crédito</button><button disabled>PIX</button></div><small>Pagamento na maquininha: integração pendente. A comanda permanece aberta até a confirmação do pagamento.</small><p>Cupom fiscal: impressão após autorização fiscal.</p><button disabled>Enviar nota fiscal por e-mail</button></details><button className="kiosk-primary" onClick={reset}>Voltar ao início</button></section>}
 <footer>Autoatendimento · Gromma Barber</footer></div></main>;
}
