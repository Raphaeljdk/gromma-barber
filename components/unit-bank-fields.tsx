"use client";
import {useState} from "react";
import {PAYMENT_LABELS} from "@/lib/unit-operations-policy";
import type {UnitOperationsPolicy,FinancialBankAccountConfig} from "@/lib/erp-workspace";

export function UnitBankFields({policy,unitId,verifiedAccounts}:{
  policy:UnitOperationsPolicy;unitId:string;verifiedAccounts:FinancialBankAccountConfig[];
}){
  const internal=verifiedAccounts.filter(bank=>bank.active&&bank.unitId===unitId);
  const eligible=verifiedAccounts.filter(bank=>bank.active&&bank.unitId===unitId&&bank.verifiedAt&&bank.verificationReference&&!bank.internalOnly&&bank.ownerCnpj===policy.legalDocument);
  const existing=eligible.find(bank=>bank.id===policy.verifiedBankAccountId);
  const legacy=Boolean(policy.bankAccount)&&!existing;
  const [selected,setSelected]=useState(existing?.id??(legacy?"__legacy__":""));
  const bank=eligible.find(bank=>bank.id===selected);
  return <div className="gromma-unit-bank-grid">
    <div className="gromma-unit-bank-name"><strong>Recebimentos no ERP (controle interno)</strong>
      <p className="small muted">Escolha a conta da própria filial para cada modalidade. Contas antigas sem verificação servem somente ao registro contábil e não iniciam cobrança bancária.</p>
      {(["PIX","DEBIT","CREDIT","TRANSFER"] as const).map(method=><label key={method}>{PAYMENT_LABELS[method]}
        <select className="select" name={"internalAccount_"+method} defaultValue={policy.internalReceivingAccounts?.[method]??policy.verifiedBankAccountId??""}>
          <option value="">Sem conta vinculada</option>
          {internal.map(item=><option key={item.id} value={item.id}>{item.name} · {item.bankName} · final {item.account.slice(-4)}{item.verifiedAt&&!item.internalOnly?" · verificada":" · uso interno"}</option>)}
        </select></label>)}
      {!internal.length&&<p className="small muted">Cadastre uma conta em Financeiro → Contas bancárias para esta filial.</p>}
    </div>
    <label className="gromma-unit-bank-name">Conta para cobrança bancária externa (verificada)
      <select className="select" name="verifiedBankAccountId" value={selected} onChange={e=>setSelected(e.target.value)}>
        <option value="">Nenhuma conta associada</option>
        {legacy&&<option value="__legacy__">Conta antiga — não verificada (somente histórico)</option>}
        {eligible.map(item=><option value={item.id} key={item.id}>
          {item.name} · {item.bankName} · agência {item.agency} · conta final {item.account.slice(-4)}
        </option>)}
      </select>
    </label>
    {bank?<p className="small muted">Conta verificada vinculada a esta filial: {bank.bankName} · agência {bank.agency} · conta ••••{bank.account.slice(-4)}. A chave Pix foi validada pelo provedor autorizado.</p>:
      <p className="small muted">{legacy&&selected==="__legacy__"?
        "Este cadastro antigo permanece somente para referência e NÃO tem titularidade comprovada. Para substituir, cadastre e valide uma conta em Financeiro → Contas bancárias.":
        "Cadastre primeiro uma conta com titularidade confirmada em Financeiro → Contas bancárias. Contas internas continuam disponíveis acima."}</p>}
  </div>;
}
