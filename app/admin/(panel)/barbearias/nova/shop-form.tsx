"use client";

import {useActionState,useState} from "react";
import {createShop} from "./actions";

export default function ShopForm(){
 const [error,action,pending]=useActionState(createShop,"");
 const [fields,setFields]=useState<Record<string,string>>({});
 function field(name:string,label:string,type="text",required=true,maxLength=120){
  return <label><span className="label">{label}{required?" *":""}</span>
   <input className="input" type={type} name={name} required={required} maxLength={maxLength}
     value={fields[name]??""} onChange={e=>setFields({...fields,[name]:e.target.value})}/></label>;
 }
 return <form action={action} className="card grid signup-form">
   <h2>01 · Empresa</h2>
   <div className="grid grid-2">{field("tradeName","Nome da barbearia")}{field("document","CPF ou CNPJ","text",true,20)}
   {field("legalName","Razão social","text",false,180)}
   <label><span className="label">Plano solicitado *</span><select name="plan" className="input" value={fields.plan??"ESSENTIAL"} onChange={e=>setFields({...fields,plan:e.target.value})}><option value="ESSENTIAL">Essencial</option><option value="PRO">Pro</option></select></label>
   {field("city","Cidade")}{field("state","UF","text",true,2)}</div>
   {field("address","Endereço da matriz","text",false,250)}
   <h2>02 · Proprietário</h2><div className="grid grid-2">{field("ownerName","Responsável")}{field("email","E-mail de acesso","email",true,254)}
   {field("phone","Telefone com DDD","tel")}{field("whatsapp","WhatsApp","tel",false)}</div>
   {error&&<p className="notice error-notice" role="alert">{error}</p>}
   <button className="btn" type="submit" disabled={pending}>{pending?"Criando…":"Criar e revisar acesso"}</button>
 </form>;
}