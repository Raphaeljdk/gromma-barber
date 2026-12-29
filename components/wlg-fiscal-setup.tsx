"use client";
import { useRef, useState } from "react";
import type { FormEvent } from "react";
import { TAX_GROUPS, XML_CHECKLIST } from "@/lib/wlg-fiscal-tax";
import type { FiscalDraft } from "@/lib/wlg-fiscal-config";
import { saveWlgFiscalDraft } from "@/app/erp/[tenant]/fiscal-wlg-actions";
import styles from "./wlg-fiscal.module.css";
const steps=["Empresa","Tributação","Integração","Certificado","Homologação"];
export function WlgFiscalSetup({tenantCode,unitId,unitState,unitName,draft,prefill,initialStep,credentialsConfigured,homologationEnabled}:{tenantCode:string;unitId:string;unitState:string;unitName:string;draft:FiscalDraft|null;prefill?:{cnpj:string;legalName:string};initialStep:number;credentialsConfigured:boolean;homologationEnabled:boolean}){
 const [step,setStep]=useState(initialStep);
 const [message,setMessage]=useState("");
 const form=useRef<HTMLFormElement>(null);
 function validGroup(group:number){
  const inputs=Array.from(form.current?.querySelectorAll<HTMLInputElement|HTMLSelectElement>(`[data-step="${group}"] input, [data-step="${group}"] select`)??[]);
  const invalid=inputs.find(input=>!input.checkValidity());
  if(invalid){invalid.closest("details")?.setAttribute("open","");setStep(group);setMessage("Confira os campos obrigatórios ou inválidos desta etapa.");return false;}
  return true;
 }
 function validate(event:FormEvent<HTMLFormElement>){
  if(!validGroup(0)||!validGroup(1)){event.preventDefault();return;}
  setMessage("");
 }
 return <>
 <nav className={styles.steps} aria-label="Etapas da configuração">{steps.map((name,i)=><button key={name} type="button" aria-current={step===i?"step":undefined} className={step===i?styles.activeStep:""} onClick={()=>{setStep(i);setMessage("");}}><span>{i+1}</span>{name}</button>)}</nav>
 {message&&<p role="alert" className={styles.warning}>{message}</p>}
 <div className={styles.setupGrid}>
 <section className={styles.panel}>
 <form ref={form} action={saveWlgFiscalDraft} onSubmit={validate} noValidate>
 <input type="hidden" name="tenantCode" value={tenantCode}/><input type="hidden" name="unitId" value={unitId}/>
 <fieldset data-step="0" hidden={step!==0}><legend>Dados do emitente</legend><p className={styles.muted}>Informe os dados da empresa que emitirá as notas fiscais.</p>{!draft&&prefill&&<p className={styles.muted}>CNPJ e razão social sugeridos pelo cadastro existente da barbearia. Confira antes de salvar.</p>}<div className={styles.fields}>
        <label>CNPJ<input className="input" name="cnpj" defaultValue={draft?.cnpj??prefill?.cnpj??""} required maxLength={24}/></label>
        <label>Razão social<input className="input" name="legalName" defaultValue={draft?.legalName??prefill?.legalName??""} required maxLength={150}/></label>
        <label>Inscrição municipal<input className="input" name="municipalRegistration" defaultValue={draft?.municipalRegistration??""} maxLength={30}/></label>
        <label>Inscrição estadual<input className="input" name="stateRegistration" defaultValue={draft?.stateRegistration??""} maxLength={30}/></label>
        <label>Código IBGE do município<input className="input" name="municipalityCode" defaultValue={draft?.municipalityCode??""} required pattern="[0-9]{7}" inputMode="numeric"/></label>
        <label>UF<input className="input" name="state" defaultValue={draft?.state??unitState} required maxLength={2}/></label>
        <label>CEP<input className="input" name="zip" defaultValue={draft?.zip??""} required maxLength={9}/></label>
        <label>Logradouro<input className="input" name="street" defaultValue={draft?.street??""} required maxLength={150}/></label>
        <label>Número<input className="input" name="number" defaultValue={draft?.number??""} required maxLength={20}/></label>
        <label>Bairro<input className="input" name="district" defaultValue={draft?.district??""} required maxLength={80}/></label>

 </div><div className={styles.actions}><button type="button" className="btn" onClick={()=>{if(validGroup(0)){setStep(1);setMessage("");}}}>Continuar</button></div></fieldset>
 <fieldset data-step="1" hidden={step!==1}><legend>Tributação e documentos</legend><p className={styles.muted}>Defina as preferências com a contabilidade. Nenhuma emissão será habilitada.</p><div className={styles.fields}>

        <label>Regime tributário<select className="input" name="regime" defaultValue={draft?.regime??""} required>
          <option value="">Selecione com o contador</option><option value="MEI">MEI</option><option value="SIMPLES">Simples Nacional</option>
          <option value="PRESUMIDO">Lucro Presumido</option><option value="REAL">Lucro Real</option></select></label>
        <label>Código de serviço (a validar)<input className="input" name="serviceCode" maxLength={30} defaultValue={draft?.serviceCode??""}/></label>
        <label>NBS (a validar)<input className="input" name="nbs" maxLength={20} defaultValue={draft?.nbs??""}/></label>
        <label><input type="checkbox" name="wantsNfse" defaultChecked={draft?.wantsNfse??true}/> Preparar NFS-e (serviços)</label>
        <label><input type="checkbox" name="wantsNfce" defaultChecked={draft?.wantsNfce??false}/> Preparar NFC-e (produtos)</label>
        {draft?.wantsPartner&&<input type="hidden" name="wantsPartner" value="on"/>}
        <label><input type="checkbox" name="wantsAutomation" defaultChecked={draft?.wantsAutomation??false}/> Solicitar emissão automática após homologação</label>

 </div>
 <div className={styles.taxGroups}>
 <p className={styles.warning}>Rascunho para conferência contábil. Os campos variam por produto, serviço, UF, município e regime. Nenhuma regra será aplicada automaticamente às vendas.</p>
 {TAX_GROUPS.map((group,index)=><details key={group.title} className={styles.taxGroup} open={index===0?true:undefined}><summary>{group.title}</summary><p className={styles.muted}>{group.description}</p><div className={styles.fields}>{group.fields.map(field=><label key={field.key}>{field.label}{field.kind==="flag"?<select className="input" name={"tax_"+field.key} defaultValue={draft?.tax?.[field.key]??""}><option value="">A definir</option><option value="SIM">Sim</option><option value="NAO">Não</option></select>:<input className="input" name={"tax_"+field.key} defaultValue={draft?.tax?.[field.key]??""} maxLength={field.max??(field.kind==="rate"?12:120)} pattern={field.pattern??(field.kind==="rate"?"[0-9]{1,3}([.,][0-9]{1,4})?":undefined)} inputMode={field.kind==="rate"?"decimal":field.pattern?"numeric":undefined} placeholder="A definir pelo contador"/>}</label>)}</div></details>)}
 <details className={styles.taxGroup}><summary>Checklist de validação XML / DPS</summary><ul className={styles.xmlList}>{XML_CHECKLIST.map(item=><li key={item}>{item}</li>)}</ul><p className={styles.warning}>A validação XSD e as regras do autorizador ainda dependem da integração e homologação. Salvar este rascunho não garante autorização fiscal.</p></details>
 </div><div className={styles.actions}><button type="button" className="btn secondary" onClick={()=>setStep(0)}>Voltar</button><button type="submit" className="btn">Salvar rascunho e continuar</button></div></fieldset>
 </form>
 {step===3&&<><h3>Certificado digital A1</h3><p className={styles.muted}>Cada emitente deverá enviar seu certificado com autorização de uso.</p><div className={styles.upload}><strong>Arquivo .pfx</strong><span>Envio seguro pelo painel de implantação abaixo, após cadastro do emitente.</span><span className={styles.warning}>Não envie certificados nem senhas por chat.</span></div><div className={styles.actions}><button className="btn secondary" type="button" onClick={()=>setStep(2)}>Voltar</button><button className="btn" type="button" onClick={()=>setStep(4)}>Continuar</button></div></>}
 {step===2&&<><h3>Cadastro automático do emitente</h3><p>O cadastro na WLG será feito pelo servidor após validação dos dados e credenciais da integração, antes do certificado.</p><div className={styles.checklist}><div><strong>Credenciais WLG</strong><span>{credentialsConfigured?"Configuradas":"Não configuradas"}</span></div><div><strong>Token de autenticação</strong><span>{credentialsConfigured&&homologationEnabled?"Não validado nesta tela":"Bloqueado"}</span></div></div><p className={styles.warning}>Use o painel de implantação abaixo para verificar o cadastro da filial piloto.</p><div className={styles.actions}><button type="button" className="btn secondary" onClick={()=>setStep(1)}>Voltar</button><button type="button" className="btn" onClick={()=>setStep(3)}>Continuar</button></div></>}
 {step===4&&<><h3>Homologação fiscal</h3><p>Validação de NFS-e, NFC-e, tributação, autorização e cancelamento com a contabilidade.</p><p className={styles.warning}>Emissão real bloqueada. Consulte o painel de implantação abaixo para o teste autorizado.</p><button type="button" className="btn secondary" onClick={()=>setStep(3)}>Voltar</button></>}
 </section>
 <aside className={styles.panel}><h3>Cadastro automático</h3><p className={styles.muted}>{unitName} · Emitente independente</p><div className={styles.checklist}>
 {[[draft?"Dados salvos":"Dados da empresa",draft?"Rascunho":"Pendente"],["Cadastro na WLG","Ver painel abaixo"],["Certificado digital","Ver painel abaixo"],["Homologação","Ver painel abaixo"]].map(([label,status])=><div key={label}><strong>{label}</strong><span className={styles.warning}>{status}</span></div>)}</div><p className={styles.muted}>Cada filial utiliza suas próprias informações fiscais. Preferências não ativam emissão.</p></aside>
 </div></>;
}
