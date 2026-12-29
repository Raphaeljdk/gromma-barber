const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { scryptSync, createHash } = require("node:crypto");
const ts = require("typescript");
function compile(file, mocks = {}) {
  const mod = {};
  const js = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  new Function("exports", "require", js)(mod, n => mocks[n] ?? require(n));
  return mod;
}
const profile = compile("lib/account-profile.ts");
function form(values) {
  return Object.entries(values).reduce((f,[k,v]) => { f.set(k,v); return f; },new FormData());
}
const jpeg = "data:image/jpeg;base64," + Buffer.from([
  255,216,255,192,0,11,8,0,1,0,1,1,1,17,0,255,217
]).toString("base64");
const details = { name:"Bruno Teste", phone:"(11) 91234-5678", photoMode:"replace", avatar:jpeg };
test("avatar privado aceita somente JPEG reduzido e rejeita URLs, SVG e imagens superiores a 512px", () => {
  assert.equal(profile.validAccountAvatar(jpeg), true);
  assert.equal(profile.readAccountAvatar(JSON.stringify({ avatar: jpeg })), jpeg);
  for (const value of ["https://example.com/photo.jpg", "data:image/svg+xml;base64,PHN2Zz4=", "data:image/jpeg;base64,abc", jpeg+"a", ""]) {
    assert.equal(profile.validAccountAvatar(value), false);
    assert.equal(profile.readAccountAvatar(JSON.stringify({ avatar:value })), "");
  }
  const oversized = Buffer.from(jpeg.split(",")[1], "base64");
  oversized[7]=3;
  assert.equal(profile.validAccountAvatar("data:image/jpeg;base64,"+oversized.toString("base64")),false);
});
test("perfil valida nome/telefone/foto e ignora campos de identidade/autoridade", () => {
  const result = profile.parseAccountProfile(form({...details,userId:"other",role:"ADMIN",email:"other@example.com"}));
  assert.deepEqual(result.data,{name:"Bruno Teste",phone:"11912345678",photoMode:"replace",avatar:jpeg});
  assert.ok(profile.parseAccountProfile(form({...details,name:""})).error);
  assert.ok(profile.parseAccountProfile(form({...details,phone:"abc"})).error);
  assert.ok(profile.parseAccountProfile(form({...details,avatar:"https://tracker.example"})).error);
});
function mockAccount({session, userActive=true, deviceActive=true, collision=false}={}) {
  const logs=[],updates=[],photos=[],devices=[];
  const actor=session===undefined?{userId:"my-user",barberShopId:"my-shop",tenantCode:"TENANT",email:"owner@example.com",device:"mine"}:session;
  const user={id:"my-user",email:"owner@example.com",name:"Bruno",phone:null,passwordHash:scryptSync("before1234","gromma:owner@example.com",32).toString("hex")};
  const db={
    $transaction: cb=>cb(db),
    $queryRaw: async ()=>[],
    shopUser:{
      findFirst: async ({where})=>{
        if (where.id && typeof where.id==="object") return collision?{id:"other-user"}:null;
        assert.equal(where.id,"my-user");
        assert.equal(where.barberShopId,"my-shop");
        assert.equal(where.barberShop.tenantCode,"TENANT");
        return userActive?user:null;
      },
      update: async ({where,data})=>{assert.equal(where.id,"my-user");updates.push(data);Object.assign(user,data);},
    },
    tenantDevice:{
      findFirst: async ({where})=>{assert.equal(where.userId,"my-user");assert.equal(where.id,"mine");return deviceActive?{id:"mine"}:null;},
      updateMany: async args=>devices.push(args),
    },
    centralItem:{upsert: async args=>photos.push(args),deleteMany: async args=>photos.push(args)},
    adminAuditLog:{create: async args=>logs.push(args)},
  };
  const api=compile("app/erp/[tenant]/account-actions.ts",{
    "@/lib/prisma":{prisma:db},"@/lib/tenant-auth":{getTenantSession:async()=>actor},
    "@/lib/account-profile":profile,"next/cache":{revalidatePath:()=>{}},
  });
  return {api,updates,photos,devices,logs,user};
}
test("somente a conta autenticada e a filial/empresa no token podem editar o perfil",async()=>{
  const m=mockAccount();
  assert.equal((await m.api.saveMyProfile("OUTRO",profile.accountInitial,form(details))).status,"error");
  assert.equal(m.updates.length,0);
  assert.equal((await m.api.saveMyProfile("TENANT",profile.accountInitial,form({...details,userId:"victim",role:"ADMIN"}))).status,"success");
  assert.deepEqual(m.updates,[{name:"Bruno Teste",phone:"11912345678"}]);
  assert.deepEqual(m.photos[0].where.shop_kind_subject,{shop:"my-shop",kind:"account-avatar",subject:"my-user"});
  assert.equal((await m.api.saveMyProfile("TENANT",profile.accountInitial,form({...details,photoMode:"remove"}))).status,"success");
  assert.deepEqual(m.photos[1].where,{shop:"my-shop",kind:"account-avatar",subject:"my-user"});
});
test("login iniciado com a senha antiga não cria nova sessão após a troca",async()=>{
  const hash="changed-hash";
  const db={$transaction:cb=>cb(db),$queryRaw:async()=>[],
    shopUser:{findFirst:async()=>({passwordHash:hash})},
    centralItem:{findUnique:async()=>{throw Error("Não deve continuar")}}};
  const api=compile("lib/tenant-auth.ts",{
    "@/lib/prisma":{prisma:db},"@/lib/auth":{},"next/navigation":{},
    "next/headers":{headers:async()=>({get:()=>""})},
  });
  const result=await api.createTenantSession({userId:"u",barberShopId:"s",tenantCode:"T",email:"user@example.com",role:"OWNER",credentialVersion:createHash("sha256").update("old-hash").digest("hex")});
  assert.equal(result,false);
});
test("menu do avatar oferece apenas edição de perfil e foto no botão e identidade",()=>{
  const menu=fs.readFileSync("components/erp-account-menu.tsx","utf8");
  assert.match(menu,/Editar perfil/);assert.doesNotMatch(menu,/Alterar senha|changeMyPassword/);
  assert.equal((menu.match(/<img src=\{account\.avatar\}/g)||[]).length,2);
  const page=fs.readFileSync("app/erp/[tenant]/page.tsx","utf8");
  assert.match(page,/kind: ACCOUNT_AVATAR_KIND, subject: viewer\.userId/);
  assert.match(page,/account=\{ownAccount\}/);
});

const recovery=compile("lib/password-recovery.ts");
test("recuperação só aceita celular brasileiro cadastrado e canais configurados",()=>{
  assert.equal(recovery.mobileDestination("(11) 91234-5678"),"+5511912345678");
  assert.equal(recovery.mobileDestination("+55 11 91234-5678"),"+5511912345678");
  assert.equal(recovery.mobileDestination("(11) 2241-6891"),"");
  assert.deepEqual(recovery.recoveryChannels({}),{email:false,sms:false});
  assert.deepEqual(recovery.recoveryChannels({GROMMA_PASSWORD_RESET_ENABLED:"true",GROMMA_PASSWORD_RESET_SECRET:"x".repeat(32),GROMMA_RESET_RESEND_KEY:"test",GROMMA_RESET_FROM:"test@example.com"}),{email:true,sms:false});
});
test("código de seis dígitos é vinculado à conta, desafio e senha; expira e limita tentativas",()=>{
  const secret="secret".repeat(8),challenge=recovery.newChallenge(),code=recovery.newCode(),binding=recovery.digest(secret,"owner"),now=10000;
  const record=recovery.makeResetRecord(secret,challenge,code,binding,null,now);
  assert.match(code,/^\d{6}$/);
  assert.equal(recovery.validProof(record,secret,binding,challenge,code,now),false);
  const delivered={...record,delivered:true};
  assert.equal(recovery.validProof(delivered,secret,binding,challenge,code,now),true);
  assert.equal(recovery.validProof(delivered,secret,recovery.digest(secret,"other"),challenge,code,now),false);
  assert.equal(recovery.validProof({...delivered,attempts:5},secret,binding,challenge,code,now),false);
  assert.equal(recovery.validProof(delivered,secret,binding,challenge,code,now+recovery.RESET_TTL),false);
  assert.equal(recovery.permitRequest(record,now+1),false);
  assert.equal(recovery.permitRequest({...record,requests:5},now+90001),false);
  assert.ok(!JSON.stringify(record).includes('"'+code+'"'));
});
test("recuperação pública é limitada ao proprietário, usa contatos originais e revoga sessões",async()=>{
  const envNames=["GROMMA_PASSWORD_RESET_SECRET","GROMMA_PASSWORD_RESET_ENABLED","GROMMA_RESET_RESEND_KEY","GROMMA_RESET_FROM"];
  const old=Object.fromEntries(envNames.map(k=>[k,process.env[k]]));
  Object.assign(process.env,{GROMMA_PASSWORD_RESET_SECRET:"s".repeat(64),GROMMA_PASSWORD_RESET_ENABLED:"true",GROMMA_RESET_RESEND_KEY:"test",GROMMA_RESET_FROM:"test@example.com"});
  try{
    const owner={id:"owner",barberShopId:"shop",email:"owner@example.com",passwordHash:scryptSync("originalpassword","gromma:owner@example.com",32).toString("hex"),barberShop:{email:"owner@example.com",phone:"11912345678",whatsapp:null}};
    const records=new Map(),devices=[],logs=[];let sent=null,authenticated=false;
    const keyOf=k=>JSON.stringify(k);
    const db={$transaction:cb=>cb(db),$queryRaw:async()=>[],shopUser:{
      findMany:async({where})=>{assert.equal(where.role,"OWNER");assert.equal(where.barberShop.document,"12345678901");return where.email.equals===owner.email?[owner]:[]},
      findFirst:async()=>null,update:async({where,data})=>{assert.equal(where.id,owner.id);Object.assign(owner,data);}
    },centralItem:{
      findUnique:async({where})=>records.get(keyOf(where.shop_kind_subject))||null,
      upsert:async({where,create,update})=>{const key=keyOf(where.shop_kind_subject);const existing=records.get(key);records.set(key,existing?{...existing,...update}:{id:key,...create});},
      update:async({where,data})=>records.set(where.id,{...records.get(where.id),...data})
    },tenantDevice:{updateMany:async args=>devices.push(args)},adminAuditLog:{create:async args=>logs.push(args)}};
    const api=compile("app/cliente/recuperar-senha/actions.ts",{"@/lib/prisma":{prisma:db},"@/lib/auth":{getAdminSession:async()=>null},"@/lib/tenant-auth":{getTenantSession:async()=>authenticated?{}:null},"next/headers":{headers:async()=>({get:()=>"test-ip"})},"@/lib/password-recovery":{...recovery,sendRecoveryCode:async(channel,to,code)=>{sent={channel,to,code};return true}}});
    const identity={email:owner.email,document:"12345678901",channel:"email",destination:"attacker@example.com"};
    authenticated=true;
    assert.equal((await api.recoverPassword({},form({...identity,op:"request"}))).stage,"request");assert.equal(sent,null);
    authenticated=false;
    const start=await api.recoverPassword({},form({...identity,op:"request"}));
    assert.equal(start.stage,"verify");assert.equal(sent.to,owner.barberShop.email);
    const proof={...identity,op:"verify",challenge:start.challenge,password:"a-new-password",confirmation:"a-new-password",code:sent.code};
    const bad=sent.code==="000000"?"111111":"000000";
    assert.equal((await api.recoverPassword({},form({...proof,code:bad}))).stage,"verify");assert.equal(devices.length,0);
    assert.equal((await api.recoverPassword({},form(proof))).stage,"done");
    assert.equal(owner.passwordHash,scryptSync(proof.password,"gromma:"+owner.email,32).toString("hex"));
    assert.deepEqual(devices[0].where,{userId:owner.id,revoked:false});
    assert.equal(logs.length,1);
    assert.equal((await api.recoverPassword({},form(proof))).stage,"verify");assert.equal(devices.length,1);
  }finally{for(const [k,v] of Object.entries(old))if(v===undefined)delete process.env[k];else process.env[k]=v;}
});
test("CEO possui credencial independente e rotação invalida sua sessão",async()=>{
  const old=process.env.GROMMA_CEO_CREDENTIAL,oldSecret=process.env.SESSION_SECRET;
  let cookie;
  process.env.SESSION_SECRET="session".repeat(8);
  try{
    const admin=compile("lib/auth.ts",{"next/headers":{cookies:async()=>({set:(_k,v)=>{cookie=v},get:()=>({value:cookie})})},"next/navigation":{}});
    delete process.env.GROMMA_CEO_CREDENTIAL;
    assert.equal(admin.adminCredentialsAreValid("ceobruno@gromma.com.br","random-test-pass"),false);
    const salt="f".repeat(32);
    process.env.GROMMA_CEO_CREDENTIAL=salt+":"+scryptSync("random-test-pass",salt,32).toString("hex");
    assert.equal(admin.adminCredentialsAreValid("Ceobruno@gromma.com.br","random-test-pass"),true);
    assert.equal(admin.adminCredentialsAreValid("ceobruno@gromma.com.br","wrong"),false);
    assert.equal(admin.adminCredentialsAreValid("brunobvieventos@hotmail.com","random-test-pass"),false);
    await admin.createAdminSession("Ceobruno@gromma.com.br");
    assert.equal((await admin.getAdminSession()).email,"ceobruno@gromma.com.br");
    process.env.GROMMA_CEO_CREDENTIAL=salt+":"+scryptSync("other-password",salt,32).toString("hex");
    assert.equal(await admin.getAdminSession(),null);
  }finally{
    if(old===undefined)delete process.env.GROMMA_CEO_CREDENTIAL;else process.env.GROMMA_CEO_CREDENTIAL=old;
    if(oldSecret===undefined)delete process.env.SESSION_SECRET;else process.env.SESSION_SECRET=oldSecret;
  }
});
