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
test("troca exige confirmação, senha atual e comprimento, sem aceitar a mesma senha", () => {
  assert.ok(profile.parsePasswordChange(form({currentPassword:"",newPassword:"newpass1234",confirmPassword:"newpass1234"})).error);
  assert.ok(profile.parsePasswordChange(form({currentPassword:"old",newPassword:"short",confirmPassword:"short"})).error);
  assert.ok(profile.parsePasswordChange(form({currentPassword:"old",newPassword:"newpass1234",confirmPassword:"other"})).error);
  assert.ok(profile.parsePasswordChange(form({currentPassword:"oldpass123",newPassword:"oldpass123",confirmPassword:"oldpass123"})).error);
  assert.deepEqual(profile.parsePasswordChange(form({currentPassword:"old",newPassword:"newpass1234",confirmPassword:"newpass1234"})).data,{current:"old",next:"newpass1234"});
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
const pw = (currentPassword) => form({currentPassword,newPassword:"newpass1234",confirmPassword:"newpass1234",userId:"victim"});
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
test("senha incorreta, usuário inativo, sessão revogada e colisão nunca gravam credenciais",async()=>{
  for (const [options,password] of [[{},"wrong"],[{session:null},"before1234"],[{userActive:false},"before1234"],[{deviceActive:false},"before1234"],[{collision:true},"before1234"]]) {
    const m=mockAccount(options);
    assert.equal((await m.api.changeMyPassword("TENANT",profile.accountInitial,pw(password))).status,"error");
    assert.equal(m.updates.length,0);assert.equal(m.devices.length,0);assert.equal(m.logs.length,0);
  }
});
test("senha nova preserva compatibilidade com scrypt e encerra outros dispositivos do mesmo usuário",async()=>{
  const m=mockAccount();
  const response=await m.api.changeMyPassword("TENANT",profile.accountInitial,pw("before1234"));
  assert.equal(response.status,"success");
  const expected=scryptSync("newpass1234","gromma:owner@example.com",32).toString("hex");
  assert.deepEqual(m.updates,[{passwordHash:expected}]);
  assert.deepEqual(m.devices,[{where:{userId:"my-user",id:{not:"mine"},revoked:false},data:{revoked:true}}]);
  assert.equal(m.logs[0].data.action,"ACCOUNT_PASSWORD_CHANGED");
  assert.doesNotMatch(JSON.stringify(m.logs),/before1234|newpass1234/);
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
test("menu do avatar oferece os dois diálogos e foto no botão e identidade",()=>{
  const menu=fs.readFileSync("components/erp-account-menu.tsx","utf8");
  assert.match(menu,/Editar perfil/);assert.match(menu,/Alterar senha/);
  assert.equal((menu.match(/<img src=\{account\.avatar\}/g)||[]).length,2);
  const page=fs.readFileSync("app/erp/[tenant]/page.tsx","utf8");
  assert.match(page,/kind: ACCOUNT_AVATAR_KIND, subject: viewer\.userId/);
  assert.match(page,/account=\{ownAccount\}/);
});
