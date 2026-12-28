"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { registerPilotShop } from "./pilot-actions";
import { LoginPassword } from "@/components/login-password";

const states = "AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" ");

export function PilotForm() {
  const [error, action, pending] = useActionState(registerPilotShop, "");
  const [fields, setFields] = useState<Record<string, string>>({});
  const [consent, setConsent] = useState(false);
  function field(name: string, label: string, type = "text", maxLength = 120, required = true, autoComplete?: string) {
    return <label><span className="label">{label}{required ? " *" : ""}</span>
      <input className="input" name={name} type={type} required={required} maxLength={maxLength}
        autoComplete={autoComplete} value={fields[name] ?? ""}
        onChange={e => setFields(previous => ({ ...previous, [name]: e.target.value }))} />
    </label>;
  }
  return <form action={action} className="card grid signup-form">
    <h2>Dados da barbearia</h2>
    <div className="grid grid-2">
      {field("tradeName", "Nome da barbearia", "text", 120, true, "organization")}
      {field("document", "CPF ou CNPJ", "text", 20)}
      {field("legalName", "Razão social", "text", 180, false)}
      {field("city", "Cidade", "text", 120, true, "address-level2")}
      <label><span className="label">UF *</span>
        <select className="input" name="state" required value={fields.state ?? ""}
          onChange={e => setFields(previous => ({ ...previous, state: e.target.value }))}>
          <option value="">Selecione</option>
          {states.map(state => <option key={state} value={state}>{state}</option>)}
        </select>
      </label>
      {field("address", "Endereço", "text", 250, false, "street-address")}
    </div>
    <h2>Seu acesso de proprietário</h2>
    <div className="grid grid-2">
      {field("ownerName", "Nome do responsável", "text", 120, true, "name")}
      {field("email", "E-mail de acesso", "email", 254, true, "email")}
      {field("phone", "Telefone com DDD", "tel", 20, true, "tel")}
      {field("whatsapp", "WhatsApp", "tel", 20, false)}
      <label><span className="label">Senha *</span><LoginPassword autoComplete="new-password" minLength={10} maxLength={128} /></label>
      <label><span className="label">Confirme a senha *</span><LoginPassword name="confirmation" autoComplete="new-password" minLength={10} maxLength={128} /></label>
    </div>
    <p className="muted small">Use pelo menos 10 caracteres. A senha será utilizada para entrar na sua barbearia.</p>
    <label><input type="checkbox" name="pilotConsent" required checked={consent}
      onChange={e => setConsent(e.target.checked)} /> Entendo que criar uma conta não contrata um plano. A contratação será disponibilizada separadamente.</label>
    {error && <p className="notice error-notice" role="alert">{error}</p>}
    <button className="btn full" type="submit" disabled={pending}>{pending ? "Criando seu ambiente…" : "Criar conta"}</button>
    <p className="small">Já tem uma conta? <Link className="login-secondary-link" href="/cliente/login">Entrar no ERP</Link></p>
  </form>;
}
