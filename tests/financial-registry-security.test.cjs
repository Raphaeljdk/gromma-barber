const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const ts=require("typescript");
const root=path.resolve(__dirname,"..");
const read=file=>fs.readFileSync(path.join(root,file),"utf8");
const load=(file,requireStub)=>{
  const transpiled=ts.transpileModule(read(file),{fileName:file,compilerOptions:{
    module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,
  }}).outputText;
  const result={exports:{}};
  new Function("module","exports","require",transpiled)(result,result.exports,requireStub);
  return result.exports;
};
const policy=load("lib/unit-operations-policy.ts",name=>{throw Error("Unexpected runtime import "+name)});
const security=load("lib/financial-registry-security.ts",name=>{
  if(name==="./unit-operations-policy")return policy;
  throw Error("Unexpected import "+name);
});
test("CNPJ do comprador e da filial devem ser válidos e da mesma raiz",()=>{
  const company="11222333000181"; // CNPJ de teste matematicamente válido
  assert.equal(policy.isValidCnpj(company),true);
  assert.equal(security.validatedOwnerCnpj(company,company,"Empresa de teste"),company);
  assert.throws(()=>security.validatedOwnerCnpj(company,company,""),/razão social/);
  assert.throws(()=>security.validatedOwnerCnpj("00000000000000",company,"Empresa"),/CNPJ/);
  assert.throws(()=>security.validatedOwnerCnpj(company,"00000000000000","Empresa"),/CNPJ/);
});
test("Validação de formato Pix não é verificação de titularidade",()=>{
  assert.equal(security.validPixKey("11.222.333/0001-81","CNPJ","11222333000181"),true);
  assert.equal(security.validPixKey("11.222.333/0001-81","CNPJ","11222333000100"),false);
  assert.equal(security.validPixKey("financeiro@empresa.com.br","EMAIL","11222333000181"),true);
  assert.equal(security.validPixKey("+5511999888777","PHONE","11222333000181"),true);
  assert.equal(security.validPixKey("usuario-invalido","EMAIL","11222333000181"),false);
});
test("Sem verificador autorizado, nenhuma conta consegue status de verificada",async()=>{
  const beforeUrl=process.env.BANK_ACCOUNT_VERIFIER_URL;
  const beforeToken=process.env.BANK_ACCOUNT_VERIFIER_TOKEN;
  try{
    delete process.env.BANK_ACCOUNT_VERIFIER_URL;
    delete process.env.BANK_ACCOUNT_VERIFIER_TOKEN;
    assert.equal(security.isBankVerifierConfigured(),false);
    const result=await security.verifyBankAccountOwnership({bankCode:"001",ispb:"00000000",
      agency:"0001",account:"12345-6",ownerCnpj:"11222333000181",
      pixKey:"11.222.333/0001-81",pixType:"CNPJ"});
    assert.equal(result,null);
  }finally{
    if(beforeUrl===undefined)delete process.env.BANK_ACCOUNT_VERIFIER_URL;
    else process.env.BANK_ACCOUNT_VERIFIER_URL=beforeUrl;
    if(beforeToken===undefined)delete process.env.BANK_ACCOUNT_VERIFIER_TOKEN;
    else process.env.BANK_ACCOUNT_VERIFIER_TOKEN=beforeToken;
  }
});
test("Proprietário só registra nova conta após prova externa",()=>{
  const actions=read("app/erp/[tenant]/financial-setup-actions.ts");
  const units=read("app/erp/[tenant]/unit-complete-actions.ts");
  const workspace=read("lib/erp-workspace.ts");
  const subpages=read("components/financial-subpages.tsx");
  const config=read("components/unit-operations-form.tsx");
  const form=read("components/financial-category-form.tsx");
  assert.match(actions,/if\(!ctx\.isTenantOwner\)fail\(url,"titularidade"\)/);
  assert.match(actions,/const proof=await verifyBankAccountOwnership/);
  assert.match(actions,/if\(!proof\)return fail\(url,"titularidade-nao-confirmada"\)/);
  assert.match(actions,/active:true/);
  assert.doesNotMatch(actions,/financialBankRequests\.push/);
  assert.match(actions,/FINANCIAL_BANK_ACCOUNT_REMOVED/);
  assert.match(units,/validatedOwnerCnpj/);
  assert.match(units,/verifiedBankAccountId/);
  assert.match(units,/selected\.ownerCnpj!==legal/);
  assert.match(workspace,/active:\(verified\|\|entry\.internalOnly===true\)&&entry\.active!==false/);
  for(const field of ["name","classification","type"])assert.ok(form.includes('name="'+field+'"'));
  assert.match(form,/<label>Categoria/);
  assert.doesNotMatch(form,/name="subcategory"|<label>Subcategoria/);
  assert.match(subpages,/Titularidade verificada/);
  assert.match(subpages,/Solicitar verificação/);
  assert.match(config,/customPaymentMethods\.filter/);
  assert.match(config,/feePercent_/);
  assert.match(actions,/FINANCIAL_CUSTOM_PAYMENT_METHOD_CREATED/);
  const entries=read("app/erp/[tenant]/actions.ts");
  assert.match(entries,/item\.unitId===\(unit\?\.id\?\?""\)/);
  assert.match(entries,/item\.active&&/);
  const create=read("components/financial-entry-create-form.tsx");
  assert.match(create,/bank\.unitId===selectedUnit/);
});


test("Ações antigas não contornam a verificação",()=>{
  const actions=read("app/erp/[tenant]/financial-setup-actions.ts");
  const view=read("components/financial-subpages.tsx");
  assert.match(actions,/return requestFinancialBankVerification\(form\)/);
  assert.match(actions,/if\(!isBankVerifierConfigured\(\)\)fail\(url,"verificacao-indisponivel"\)/);
  assert.doesNotMatch(view,/Cadastrar para uso interno|Usar esta conta no ERP/);
  assert.match(view,/<form action=\{requestFinancialBankVerification\}/);
  assert.match(read("app/erp/[tenant]/unit-policy-actions.ts"),/pixKey!==before.pixKey/);
});
test("Prova externa exige exatamente CNPJ, banco, conta e chave; divergência bloqueia",async()=>{
  const url=process.env.BANK_ACCOUNT_VERIFIER_URL,token=process.env.BANK_ACCOUNT_VERIFIER_TOKEN,oldFetch=global.fetch;
  const input={bankCode:"001",ispb:"00000000",agency:"0001",account:"12345-6",ownerCnpj:"11222333000181",pixKey:"11222333000181",pixType:"CNPJ"};
  try{
    process.env.BANK_ACCOUNT_VERIFIER_URL="https://bank.example.invalid/verify";
    process.env.BANK_ACCOUNT_VERIFIER_TOKEN="qa-only";
    const valid={...input,verified:true,pixOwnershipVerified:true,reference:"qa-proof"};
    const answer=async result=>{global.fetch=async()=>new Response(JSON.stringify(result));return security.verifyBankAccountOwnership(input);};
    assert.equal((await answer(valid)).verified,true);
    for(const bad of [{ownerCnpj:"11444777000161"},{account:"999-9"},{pixKey:"11444777000161"},{pixOwnershipVerified:false},{verified:false},{agency:"9999"},{ispb:"12345678"},{bankCode:"999"},{reference:""}]){
      assert.equal(await answer({...valid,...bad}),null);
    }
    global.fetch=async()=>{throw Error("offline")};assert.equal(await security.verifyBankAccountOwnership(input),null);
    assert.throws(()=>security.validatedOwnerCnpj("11222333000181","11444777000161","QA"),/mesma raiz/);
  }finally{
    global.fetch=oldFetch;
    if(url===undefined)delete process.env.BANK_ACCOUNT_VERIFIER_URL;else process.env.BANK_ACCOUNT_VERIFIER_URL=url;
    if(token===undefined)delete process.env.BANK_ACCOUNT_VERIFIER_TOKEN;else process.env.BANK_ACCOUNT_VERIFIER_TOKEN=token;
  }
});

test("Saque mostra somente chave verificada do CNPJ da filial contratada",()=>{
 const company="11222333000181", unit="unit-test";
 const base={active:true,unitId:unit,ownerCnpj:company,verifiedAt:"2026-01-01T00:00:00Z",verificationReference:"qa",pixKey:"financeiro@example.invalid",pixType:"EMAIL"};
 assert.deepEqual(security.eligibleWithdrawalAccounts([base],unit,company,company,"QA"),[base]);
 for(const bad of [{internalOnly:true},{verifiedAt:""},{verificationReference:""},{unitId:"other"},{ownerCnpj:"11444777000161"},{active:false},{pixKey:""},{pixType:"CNPJ",pixKey:"11444777000161"}]){
   assert.deepEqual(security.eligibleWithdrawalAccounts([{...base,...bad}],unit,company,company,"QA"),[]);
 }
 assert.deepEqual(security.eligibleWithdrawalAccounts([base],unit,"11444777000161",company,"QA"),[]);
 assert.match(read("components/erp-club-management.tsx"),/PIX \{a\.pixKey\}/);
 assert.match(read("app/erp/[tenant]/club-management-actions.ts"),/redirect\(path\("erro=integracao"\)\)/);
});
test("Uma conta geral é aplicada a todos os recebimentos bancários sem alterar dinheiro físico",()=>{
 const fields=read("components/unit-bank-fields.tsx"), actions=read("app/erp/[tenant]/unit-complete-actions.ts");
 assert.match(fields,/Conta geral de recebimento da filial/);
 assert.doesNotMatch(fields,/internalAccount_/);
 assert.match(actions,/\["PIX","DEBIT","CREDIT","TRANSFER"\]\.map\(method=>\[method,verifiedAccountId\]\)/);
 assert.match(actions,/verifiedBankAccountId==="__legacy__"\?\{\.\.\.old\.internalReceivingAccounts\}/);
});
