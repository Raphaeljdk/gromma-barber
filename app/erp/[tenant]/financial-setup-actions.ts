"use server";

import type {Prisma} from "@prisma/client";
import {revalidatePath} from "next/cache";
import {redirect} from "next/navigation";
import {prisma} from "@/lib/prisma";
import {requireTenantAccess} from "@/lib/tenant-auth";
import {readWorkspace,writeWorkspace,workspaceId,type ErpWorkspace} from "@/lib/erp-workspace";
import {unitPolicy} from "@/lib/unit-operations-policy";
import {PAYMENT_METHODS} from "@/lib/checkout";
import {getBrazilBankDirectory} from "@/lib/bank-directory";
import {validatedOwnerCnpj,validPixKey,verifyBankAccountOwnership,isBankVerifierConfigured,type PixRegistrationType} from "@/lib/financial-registry-security";
type FinanceEditor={
  code:string;viewerEmail:string;shopId:string;isTenantOwner:boolean;
  document:string;legalName:string;
};
const val=(form:FormData,key:string,max=100)=>String(form.get(key)??"").trim().slice(0,max);
const scope=(code:string,module:string)=>"/erp/"+encodeURIComponent(code)+"/"+module;

async function authorize(form:FormData):Promise<FinanceEditor>{
  const code=val(form,"tenantCode",80).toUpperCase();
  if(!code)redirect("/cliente/login");
  const viewer=await requireTenantAccess(code);
  const shop=await prisma.barberShop.findUnique({where:{tenantCode:code},
    select:{id:true,status:true,accessReleased:true,document:true,legalName:true}});
  if(!shop||shop.status!=="APPROVED"||!shop.accessReleased||
    (viewer.type==="TENANT"&&(viewer.barberShopId!==shop.id||viewer.role!=="OWNER")))
    redirect(scope(code,"financeiro")+"?erro=permissao");
  return {code,shopId:shop.id,viewerEmail:viewer.email,
    isTenantOwner:viewer.type==="TENANT"&&viewer.barberShopId===shop.id&&viewer.role==="OWNER",
    document:shop.document,legalName:shop.legalName??""};
}
async function mutate(
  ctx:FinanceEditor,action:string,details:Record<string,unknown>,
  update:(workspace:ErpWorkspace,tx:Prisma.TransactionClient)=>void|Promise<void>,
){
  await prisma.$transaction(async tx=>{
    const shop=await tx.barberShop.findUniqueOrThrow({
      where:{id:ctx.shopId},select:{enabledFeatures:true},
    });
    const ws=readWorkspace(shop.enabledFeatures);
    await update(ws,tx);
    await tx.barberShop.update({where:{id:ctx.shopId},
      data:{enabledFeatures:writeWorkspace(shop.enabledFeatures,ws)}});
    await tx.adminAuditLog.create({data:{
      barberShopId:ctx.shopId,adminEmail:ctx.viewerEmail,
      action,details:details as Prisma.InputJsonValue,
    }});
  },{isolationLevel:"Serializable"});
  revalidatePath("/erp/"+encodeURIComponent(ctx.code),"layout");
}
const fail=(url:string,reason:string):never=>redirect(url+"?erro="+encodeURIComponent(reason));
const done=(url:string):never=>redirect(url+"?ok=salvo");

export async function createFinancialCategory(form:FormData){
  const ctx=await authorize(form),url=scope(ctx.code,"financeiro-categorias");
  const name=val(form,"name",80);
  const type=val(form,"type",20);
  const classification=val(form,"classification",30);
  const choices:Record<string,string[]>={
    RECEIVABLE:["REVENUE_FIXED","REVENUE_VARIABLE"],
    PAYABLE:["EXPENSE_FIXED","EXPENSE_OPERATIONAL","EXPENSE_COMMISSION"],
    BOTH:["GENERAL"],
  };
  if(name.length<2||!choices[type]?.includes(classification))
    fail(url,"cadastro");
  try{
    await mutate(ctx,"FINANCIAL_CATEGORY_CREATED",{name,type,classification},workspace=>{
      if(workspace.financialCategories.length>=250||
        workspace.financialCategories.some(item=>item.name.localeCompare(name,"pt-BR",{sensitivity:"base"})===0&&item.type===type))
        throw Error("Categoria duplicada ou limite atingido");
      workspace.financialCategories.push({
        id:workspaceId("fcat"),name,subcategory:"",type:type as "RECEIVABLE"|"PAYABLE"|"BOTH",
        classification:classification as typeof workspace.financialCategories[number]["classification"],
      });
    });
  }catch(error){console.error("Financial category failed",error);fail(url,"cadastro");}
  done(url);
}

/** Internal bookkeeping is separate from externally verified bank ownership. */
export async function createFinancialBankAccount(form:FormData){
  // The action itself determines intent. Never rely on the submit button's
  // name/value: React/Next submissions (including Enter) may omit the submitter.
  return registerFinancialBankAccount(form,true);
}
export async function requestFinancialBankVerification(form:FormData){
  return registerFinancialBankAccount(form,false);
}
async function registerFinancialBankAccount(form:FormData,internal:boolean){
  const ctx=await authorize(form),url=scope(ctx.code,"financeiro-contas-bancarias");
  if(!ctx.isTenantOwner)fail(url,"titularidade");
  const name=val(form,"name",90),bankCode=val(form,"bankCode",12),
    unitId=val(form,"unitId",100),agency=val(form,"agency",25),account=val(form,"account",35),
    pixKey=val(form,"pixKey",150),pixType=val(form,"pixType",10) as PixRegistrationType;
  if(!internal&&!isBankVerifierConfigured())fail(url,"verificacao-indisponivel");
  if(name.length<2||!/^\d{3}$/.test(bankCode)||!/^[0-9a-zA-Z-]{1,25}$/.test(agency)||
    !/^[0-9a-zA-Z-]{2,35}$/.test(account)||(!internal&&!["PHONE","CPF","CNPJ","EMAIL","EVP"].includes(pixType)))
      fail(url,"banco");
  const unit=await prisma.barberShopUnit.findFirst({
    where:{id:unitId,barberShopId:ctx.shopId,active:true},select:{id:true},
  });
  if(!unit)fail(url,"filial");
  const shop=await prisma.barberShop.findUniqueOrThrow({
    where:{id:ctx.shopId},select:{enabledFeatures:true},
  });
  const existing=readWorkspace(shop.enabledFeatures);
  let ownerCnpj="";
  try{
    ownerCnpj=validatedOwnerCnpj(ctx.document,unitPolicy(existing,unitId).legalDocument,ctx.legalName);
  }catch{if(!internal)fail(url,"cnpj");}
  if(!internal&&!validPixKey(pixKey,pixType,ownerCnpj))fail(url,"pix");
  const banks=await getBrazilBankDirectory();
  const selectedBank=banks.find(bank=>bank.code===bankCode);
  if(!selectedBank)return fail(url,"banco");
  const verifiedDirectoryBankName=selectedBank.name;
  const input={bankCode,ispb:selectedBank.ispb,agency,account,ownerCnpj,pixKey,pixType};
  const proof=internal?null:await verifyBankAccountOwnership(input);
  let pending=false;
  try{
    await mutate(ctx,internal?"FINANCIAL_INTERNAL_ACCOUNT_CREATED":proof?"FINANCIAL_BANK_ACCOUNT_VERIFIED":"FINANCIAL_BANK_VERIFICATION_REQUESTED",
      {unitId,bankCode,verified:Boolean(proof)},async(workspace,tx)=>{
        if(!await tx.barberShopUnit.findFirst({where:{id:unitId,barberShopId:ctx.shopId,active:true},select:{id:true}}))throw Error("Filial inválida");
        const same=(item:{bankCode:string;agency:string;account:string;unitId:string})=>
          item.unitId===unitId&&item.bankCode===bankCode&&item.agency===agency&&item.account===account;
        const existingAccount=workspace.financialBankAccounts.find(same);
        if(existingAccount&&(!existingAccount.internalOnly||internal))throw Error("Conta já cadastrada");
        if(existingAccount&&proof){
          Object.assign(existingAccount,{ownerCnpj,pixType,pixKey,internalOnly:false,active:true,verifiedAt:proof.verifiedAt,verificationReference:proof.provider});
          workspace.financialBankRequests=workspace.financialBankRequests.filter(request=>!same(request));
          return;
        }
        if(internal||proof){
          if(workspace.financialBankAccounts.length>=100)throw Error("Limite de contas");
          const request=workspace.financialBankRequests.find(same);
          workspace.financialBankAccounts.push({
            id:request?.id??workspaceId("fbank"),name,bankCode,bankName:verifiedDirectoryBankName,
            agency,account,unitId,ownerCnpj,pixType:internal?"":pixType,pixKey:internal?"":pixKey,active:true,
            internalOnly:internal,verifiedAt:proof?.verifiedAt??"",verificationReference:proof?.provider??"",
          });
          if(proof)workspace.financialBankRequests=workspace.financialBankRequests.filter(request=>!same(request));
        }else{
          pending=true;
          if(workspace.financialBankRequests.length>=50)throw Error("Limite de solicitações");
          if(!workspace.financialBankRequests.some(same))
            workspace.financialBankRequests.push({
              id:workspaceId("fbreq"),name,bankCode,bankName:verifiedDirectoryBankName,
              agency,account,unitId,ownerCnpj,pixType,pixKey,requestedAt:new Date().toISOString(),
            });
        }
      });
  }catch(error){console.error("Financial bank registration rejected",error instanceof Error?error.message:"error");fail(url,"banco");}
  if(pending)redirect(url+"?ok=verificacao-pendente");
  done(url);
}

export async function removeFinancialBankAccount(form:FormData){
  const ctx=await authorize(form),url=scope(ctx.code,"financeiro-contas-bancarias");
  if(!ctx.isTenantOwner)fail(url,"titularidade");
  const id=val(form,"bankAccountId",100);
  if(!id)fail(url,"banco");
  try{
    await mutate(ctx,"FINANCIAL_BANK_ACCOUNT_REMOVED",{bankAccountId:id},workspace=>{
      const account=workspace.financialBankAccounts.find(item=>item.id===id&&item.active);
      if(!account)throw Error("Conta não localizada ou já removida");
      account.active=false;
      const policy=workspace.unitPolicies[account.unitId];
      if(policy?.internalReceivingAccounts)policy.internalReceivingAccounts=Object.fromEntries(Object.entries(policy.internalReceivingAccounts).filter(([,id])=>id!==account.id));
      if(policy&&policy.verifiedBankAccountId===account.id&&policy.bankCode===account.bankCode&&policy.bankAgency===account.agency&&
        policy.bankAccount===account.account){
          workspace.unitPolicies[account.unitId]={...policy,bankCode:"",bankName:"",bankAgency:"",
            bankAccount:"",pixKey:"",pixType:"",verifiedBankAccountId:""};
        }
    });
  }catch(error){console.error("Financial bank removal failed",error instanceof Error?error.message:"error");fail(url,"banco");}
  done(url);
}

export async function removeFinancialBankRequest(form:FormData){
  const ctx=await authorize(form),url=scope(ctx.code,"financeiro-contas-bancarias");
  if(!ctx.isTenantOwner)fail(url,"titularidade");
  const id=val(form,"requestId",100);
  try{
    await mutate(ctx,"FINANCIAL_BANK_VERIFICATION_CANCELLED",{requestId:id},workspace=>{
      if(!workspace.financialBankRequests.some(item=>item.id===id))throw Error("Solicitação não encontrada");
      workspace.financialBankRequests=workspace.financialBankRequests.filter(item=>item.id!==id);
    });
  }catch(error){console.error("Financial bank request cancellation failed",error instanceof Error?error.message:"error");fail(url,"banco");}
  done(url);
}

export async function createFinancialCustomPaymentMethod(form:FormData){
  const ctx=await authorize(form);
  const destination=val(form,"destination",30)==="EXPENSE"?"financeiro-formas-despesas":"financeiro-formas-comanda";
  const url=scope(ctx.code,destination);
  const name=val(form,"name",80),type=val(form,"type",12);
  if(name.length<2||!["PIX","CASH","DEBIT","CREDIT","TRANSFER"].includes(type))fail(url,"metodos");
  try{
    await mutate(ctx,"FINANCIAL_CUSTOM_PAYMENT_METHOD_CREATED",{name,type},workspace=>{
      if(workspace.customPaymentMethods.length>=60||workspace.customPaymentMethods.some(method=>
        method.name.localeCompare(name,"pt-BR",{sensitivity:"base"})===0))
        throw Error("Forma de pagamento duplicada ou limite de cadastro");
      workspace.customPaymentMethods.push({
        id:workspaceId("fpay"),name,type:type as "PIX"|"CASH"|"DEBIT"|"CREDIT"|"TRANSFER",active:true,
      });
    });
  }catch(error){console.error("Financial custom method failed",error);fail(url,"metodos");}
  done(url);
}

export async function saveFinancialPaymentMethods(form:FormData){
  const ctx=await authorize(form);
  const kind=val(form,"kind",14);
  const isCommand=kind==="COMMAND";
  const url=scope(ctx.code,isCommand?"financeiro-formas-comanda":"financeiro-formas-despesas");
  if(!isCommand&&kind!=="EXPENSE")fail(url,"tipo");
  const submitted=form.getAll("methods").map(String);
  const submittedCustom=form.getAll("customMethods").map(String);
  const methods=[...new Set(submitted)]
    .filter((name):name is typeof PAYMENT_METHODS[number]=>PAYMENT_METHODS.some(m=>m===name));
  if(submitted.length!==methods.length||(!methods.length&&!submittedCustom.length))fail(url,"metodos");
  if(submittedCustom.length!==new Set(submittedCustom).size||submittedCustom.length>60)fail(url,"metodos");
  const unitId=val(form,"unitId",100);
  if(isCommand){
    const unit=await prisma.barberShopUnit.findFirst({
      where:{id:unitId,barberShopId:ctx.shopId,active:true},select:{id:true},
    });
    if(!unit)fail(url,"filial");
  }
  try{
    await mutate(ctx,"FINANCIAL_PAYMENT_METHODS_UPDATED",
      {kind,unitId:isCommand?unitId:null,methods},
      workspace=>{
        const valid=workspace.customPaymentMethods.filter(m=>m.active).map(m=>m.id);
        if(submittedCustom.some(id=>!valid.includes(id)))throw Error("Método personalizado inválido");
        if(isCommand){
          workspace.unitPolicies[unitId]={
            ...unitPolicy(workspace,unitId),paymentMethods:methods,customPaymentMethods:submittedCustom,
          };
        }
        else {
          workspace.financialExpenseMethods=methods;
          workspace.financialExpenseCustomMethods=submittedCustom;
        }
      });
  }catch(error){console.error("Financial methods failed",error);fail(url,"metodos");}
  done(url);
}

export async function registerPendingBankInternally(form:FormData){
  const ctx=await authorize(form),url=scope(ctx.code,"financeiro-contas-bancarias");
  if(!ctx.isTenantOwner)fail(url,"titularidade");
  const id=val(form,"requestId",100);
  try{
    await mutate(ctx,"FINANCIAL_INTERNAL_ACCOUNT_FROM_REQUEST",{requestId:id},async(ws,tx)=>{
      const request=ws.financialBankRequests.find(r=>r.id===id);
      if(!request||ws.financialBankAccounts.length>=100||ws.financialBankAccounts.some(a=>a.id===id||a.active&&a.unitId===request.unitId&&a.bankCode===request.bankCode&&a.agency===request.agency&&a.account===request.account))throw Error("Conta já cadastrada");
      if(!await tx.barberShopUnit.findFirst({where:{id:request.unitId,barberShopId:ctx.shopId,active:true},select:{id:true}}))throw Error("Filial inválida");
      const {requestedAt: _requestedAt,...account}=request;
      ws.financialBankAccounts.push({...account,active:true,internalOnly:true,verifiedAt:"",verificationReference:""});
    });
  }catch{fail(url,"banco");}
  done(url);
}

export async function saveInternalReceivingAccounts(form:FormData){
  const ctx=await authorize(form),url=scope(ctx.code,"financeiro-formas-comanda");
  if(!ctx.isTenantOwner)fail(url,"titularidade");
  const unitId=val(form,"unitId",100);
  const unit=await prisma.barberShopUnit.findFirst({where:{id:unitId,barberShopId:ctx.shopId,active:true},select:{id:true}});
  if(!unit)fail(url,"filial");
  try{
    await mutate(ctx,"FINANCIAL_RECEIVING_ACCOUNTS_UPDATED",{unitId},async(ws,tx)=>{
      if(!await tx.barberShopUnit.findFirst({where:{id:unitId,barberShopId:ctx.shopId,active:true},select:{id:true}}))throw Error("Filial inválida");
      const accounts:Record<string,string>={};
      for(const method of ["PIX","DEBIT","CREDIT","TRANSFER"]){
        const id=val(form,"account_"+method,100);
        if(id&&!ws.financialBankAccounts.some(a=>a.id===id&&a.active&&a.unitId===unitId))throw Error("Conta incompatível");
        accounts[method]=id;
      }
      ws.unitPolicies[unitId]={...unitPolicy(ws,unitId),internalReceivingAccounts:accounts};
    });
  }catch{fail(url,"banco");}
  done(url);
}

export async function recordInternalBankTransfer(form:FormData){
  const ctx=await authorize(form),url=scope(ctx.code,"financeiro-contas-bancarias");
  if(!ctx.isTenantOwner)fail(url,"titularidade");
  const from=val(form,"from",100),to=val(form,"to",100),reference=val(form,"reference",160),key=val(form,"transferKey",80);
  const raw=val(form,"amount",30).replace(",",".");
  const cents=Math.round(Number(raw)*100);
  if(from===to||!from||!to||!/^\d{1,8}(?:\.\d{1,2})?$/.test(raw)||!Number.isSafeInteger(cents)||cents<=0||reference.length<5||!/^[a-f0-9-]{36}$/.test(key)||form.get("confirmed")!=="1")fail(url,"banco");
  try{
    await prisma.$transaction(async tx=>{
      const fresh=await tx.barberShop.findUniqueOrThrow({where:{id:ctx.shopId},select:{enabledFeatures:true}});
      const ws=readWorkspace(fresh.enabledFeatures);
      const accounts=[from,to].map(id=>ws.financialBankAccounts.find(a=>a.id===id&&a.active&&a.unitId));
      if(accounts.some(a=>!a))throw Error("Conta inválida");
      const count=await tx.barberShopUnit.count({where:{barberShopId:ctx.shopId,active:true,id:{in:[...new Set(accounts.map(a=>a!.unitId))]}}});
      if(count!==new Set(accounts.map(a=>a!.unitId)).size)throw Error("Filial inválida");
      const duplicate=await tx.centralItem.findUnique({where:{shop_kind_subject:{shop:ctx.shopId,kind:"internalBankTransfer",subject:key}}});
      if(duplicate){if(duplicate.data!==JSON.stringify({from,to,cents,reference}))throw Error("Chave já utilizada");return;}
      await tx.centralItem.create({data:{shop:ctx.shopId,kind:"internalBankTransfer",subject:key,actor:ctx.viewerEmail,data:JSON.stringify({from,to,cents,reference})}});
      await tx.adminAuditLog.create({data:{barberShopId:ctx.shopId,adminEmail:ctx.viewerEmail,action:"FINANCIAL_INTERNAL_TRANSFER_RECORDED",details:{from,to,cents,reference,key}}});
    },{isolationLevel:"Serializable"});
  }catch{fail(url,"banco");}
  revalidatePath("/erp/"+encodeURIComponent(ctx.code),"layout");
  done(url);
}

export async function reconcileInternalBankEntry(form:FormData){
  const ctx=await authorize(form),url=scope(ctx.code,"financeiro-contas-bancarias");
  if(!ctx.isTenantOwner)fail(url,"titularidade");
  const entryId=val(form,"entryId",100),accountId=val(form,"bankAccountId",100),reference=val(form,"reference",160);
  if(reference.length<5||form.get("confirmed")!=="1")fail(url,"banco");
  try{
    await prisma.$transaction(async tx=>{
      const entry=await tx.financialEntry.findFirst({where:{id:entryId,barberShopId:ctx.shopId,status:"PAID"},select:{id:true,unitId:true}});
      const fresh=await tx.barberShop.findUniqueOrThrow({where:{id:ctx.shopId},select:{enabledFeatures:true}});
      const ws=readWorkspace(fresh.enabledFeatures);
      const account=ws.financialBankAccounts.find(a=>a.id===accountId&&a.active&&a.unitId===entry?.unitId);
      if(!entry||!account||!entry.unitId)throw Error("Lançamento ou conta incompatível");
      const previous=ws.financialEntryMetadata[entry.id];
      if(previous?.bankAccountId&&previous.bankAccountId!==accountId)throw Error("Conta já vinculada; correção exige auditoria");
      if(!previous&&Object.keys(ws.financialEntryMetadata).length>=5000)throw Error("Limite de metadados");
      ws.financialEntryMetadata[entry.id]={...previous,bankAccountId:accountId,paymentMethod:previous?.paymentMethod??""};
      await tx.barberShop.update({where:{id:ctx.shopId},data:{enabledFeatures:writeWorkspace(fresh.enabledFeatures,ws)}});
      await tx.adminAuditLog.create({data:{barberShopId:ctx.shopId,adminEmail:ctx.viewerEmail,action:"FINANCIAL_INTERNAL_ENTRY_RECONCILED",details:{entryId,bankAccountId:accountId,reference}}});
    },{isolationLevel:"Serializable"});
  }catch{fail(url,"banco");}
  revalidatePath("/erp/"+encodeURIComponent(ctx.code),"layout");
  done(url);
}
