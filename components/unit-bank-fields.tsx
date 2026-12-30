"use client";
import {useState} from "react";
import type {UnitOperationsPolicy,FinancialBankAccountConfig} from "@/lib/erp-workspace";

export function UnitBankFields({policy,unitId,verifiedAccounts}:{
  policy:UnitOperationsPolicy;unitId:string;verifiedAccounts:FinancialBankAccountConfig[];
}){
  const eligible=verifiedAccounts.filter(bank=>bank.active&&bank.unitId===unitId&&bank.verifiedAt&&bank.verificationReference&&!bank.internalOnly&&bank.ownerCnpj===policy.legalDocument&&bank.pixKey);
  const existing=eligible.find(bank=>bank.id===policy.verifiedBankAccountId);
  const legacy=!existing&&!policy.verifiedBankAccountId&&(Boolean(policy.bankAccount)||Object.values(policy.internalReceivingAccounts??{}).some(Boolean));
  const [selected,setSelected]=useState(existing?.id??(legacy?"__legacy__":""));
  const bank=eligible.find(bank=>bank.id===selected);
  return <div className="gromma-unit-bank-grid">
    <label className="gromma-unit-bank-name">Conta geral de recebimento da filial
      <select className="select" name="verifiedBankAccountId" value={selected} onChange={e=>setSelected(e.target.value)}>
        <option value="">Nenhuma conta associada</option>
        {legacy&&<option value="__legacy__">Manter vínculos antigos (somente controle interno)</option>}
        {eligible.map(item=><option value={item.id} key={item.id}>
          {item.name} · {item.bankName} · conta final {item.account.slice(-4)}
        </option>)}
      </select>
    </label>
    {bank?<p className="small muted">Titularidade verificada. Ao salvar, Pix, débito, crédito e transferência utilizarão esta conta nos caixas da filial.</p>:
      <p className="small muted">{legacy&&selected==="__legacy__"?
        "Os vínculos antigos permanecem para controle interno, sem habilitar cobrança ou saque. Selecione uma conta verificada para unificar os recebimentos.":
        "Cadastre e valide uma conta da própria filial em Financeiro → Contas bancárias. Após a confirmação bancária, ela ficará disponível aqui."}</p>}
  </div>;
}
