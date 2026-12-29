"use client";
import Link from "next/link";
import { useActionState,useState } from "react";
import { recoverPassword } from "@/app/cliente/recuperar-senha/actions";
import type { RecoveryState,RecoveryChannel } from "@/lib/password-recovery";
const initial:RecoveryState={stage:"request",message:"",challenge:""};
export function PasswordRecoveryForm({channels}:{channels:{email:boolean;sms:boolean}}){
  const [email,setEmail]=useState(""),[document,setDocument]=useState("");
  const [channel,setChannel]=useState<RecoveryChannel>(channels.email?"email":"sms");
  const [state,action,pending]=useActionState(recoverPassword,initial);
  if(state.stage==="done")return <div className="grid"><p role="status" className="notice">{state.message}</p><Link href="/cliente/login" className="btn full">Voltar ao login</Link></div>;
  if(!channels.email&&!channels.sms)return <div className="grid"><p className="notice" role="status">A recuperação automática está temporariamente indisponível. Entre em contato com o suporte da Gromma para recuperar o acesso com segurança.</p><Link className="btn full" href="/cliente/login">Voltar ao login</Link></div>;
  return <form action={action} className="grid review-form">
    {state.stage==="request"?<>
      <label><span className="label">E-mail cadastrado no login</span><input className="input" type="email" autoComplete="username" name="email" value={email} onChange={e=>setEmail(e.target.value)} maxLength={254} required/></label>
      <label><span className="label">CPF/CNPJ do cadastro da barbearia matriz</span><input className="input" name="document" inputMode="numeric" value={document} onChange={e=>setDocument(e.target.value)} maxLength={18} required/></label>
      <label><span className="label">Receber código pelo contato cadastrado</span><select className="select" name="channel" value={channel} onChange={e=>setChannel(e.target.value as RecoveryChannel)}>
        <option value="email" disabled={!channels.email}>E-mail{!channels.email?" (indisponível)":""}</option>
        <option value="sms" disabled={!channels.sms}>SMS{!channels.sms?" (indisponível)":""}</option>
      </select></label>
      <button name="op" value="request" className="btn full" disabled={pending} type="submit">{pending?"Solicitando...":"Solicitar código"}</button>
    </>:<>
      <input type="hidden" name="email" value={email}/><input type="hidden" name="document" value={document}/>
      <input type="hidden" name="channel" value={channel}/><input type="hidden" name="challenge" value={state.challenge}/>
      <label><span className="label">Código de seis dígitos</span><input className="input" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required/></label>
      <label><span className="label">Nova senha</span><input className="input" type="password" name="password" autoComplete="new-password" minLength={10} maxLength={128} required/></label>
      <label><span className="label">Confirmar senha</span><input className="input" type="password" name="confirmation" autoComplete="new-password" minLength={10} maxLength={128} required/></label>
      <button name="op" value="verify" className="btn full" disabled={pending} type="submit">{pending?"Redefinindo...":"Redefinir senha"}</button>
      <button name="op" value="request" formNoValidate className="btn secondary" disabled={pending} type="submit">Solicitar outro código</button>
      <small>O código expira em 10 minutos. Aguarde pelo menos 90 segundos antes de solicitar outro.</small>
    </>}
    {state.message&&<p className={"notice"+(state.error?" error-notice":"")} role={state.error?"alert":"status"}>{state.message}</p>}
    <Link href="/cliente/login">Voltar ao login</Link>
  </form>;
}
