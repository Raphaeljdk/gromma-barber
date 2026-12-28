"use client";
import {useState} from "react";
import {Search} from "lucide-react";
import {lookupCustomerCpf} from "@/app/erp/[tenant]/customer-cpf-actions";
import styles from "./wlg-fiscal.module.css";
export function CustomerCpfLookup({tenantCode,enabled}:{tenantCode:string;enabled:boolean}){
 const [confirmed,setConfirmed]=useState(false),[pending,setPending]=useState(false),[message,setMessage]=useState("");
 const [result,setResult]=useState<{name:string;status:string|null;cpf:string;birthDate:string}|null>(null);
 return <div className={styles.cpfLookup}>
  {enabled&&<label><input type="checkbox" checked={confirmed} onChange={e=>{setConfirmed(e.target.checked);setResult(null);}}/> O titular foi informado e há finalidade e base legal para esta consulta de cadastro.</label>}
  <button className="btn secondary" type="button" disabled={!enabled||!confirmed||pending} onClick={async e=>{
    const form=e.currentTarget.closest("form");if(!form)return;
    const values=new FormData(form),cpf=String(values.get("cpf")??""),birthDate=String(values.get("birthDate")??"");
    setMessage("");setResult(null);setPending(true);
    try{const data=await lookupCustomerCpf(tenantCode,cpf,birthDate,confirmed);if(data.ok)setResult({...data,cpf,birthDate});else setMessage(data.message);}
    catch{setMessage("Consulta indisponível. Continue com o cadastro manual.");}finally{setPending(false);}
  }}><Search size={15} aria-hidden="true"/>{pending?"Consultando…":"Consultar CPF na Receita (Serpro)"}</button>
  <small>{enabled?"Informe CPF e data de nascimento. A consulta oficial não fornece endereço ou telefone.":"Consulta oficial bloqueada até contratação, credenciais e autorização da empresa. Cadastro manual disponível."}</small>
  {message&&<p role="status">{message}</p>}
  {result&&<div role="status"><strong>{result.name}</strong>{result.status&&<p>Situação cadastral: {result.status}</p>}<button className="btn secondary" type="button" onClick={e=>{
   const form=e.currentTarget.closest("form");if(!form)return;
   const values=new FormData(form);
   if(String(values.get("cpf")??"")!==result.cpf||String(values.get("birthDate")??"")!==result.birthDate){setResult(null);setMessage("Os dados mudaram. Faça uma nova consulta.");return;}
   const name=form.elements.namedItem("name");if(name instanceof HTMLInputElement){name.value=result.name;name.dispatchEvent(new Event("input",{bubbles:true}));}
   setResult(null);setMessage("Nome preenchido. Revise e salve o cliente.");
  }}>Usar nome retornado</button></div>}
 </div>;
}
