const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const source = fs.readFileSync("app/erp/[tenant]/api/account-photo/route.ts", "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const ctx = { params: Promise.resolve({ tenant: "qa" }) };
const jpeg = Uint8Array.from([255,216,255,224,0,255,217]);
const viewer = { type: "TENANT", userId: "staff-1", barberShopId: "shop-1", role: "BARBER" };
function setup(current = viewer) {
  const calls = [];
  let saved = null;
  const accountProfilePhoto = {
    findUnique: async args => { calls.push(["get", args]); return saved ? {bytes:saved} : null; },
    upsert: async args => { calls.push(["save", args]); saved = args.create.bytes; },
    deleteMany: async args => { calls.push(["remove", args]); saved = null; },
  };
  const prisma = { accountProfilePhoto, shopUser:{findFirst:async args => { calls.push(["user",args]);return {id:current.userId}; }},
    $transaction:async fn => fn(prisma) };
  const mod = {exports:{}};
  new Function("require","module","exports",compiled)(name => {
    if(name==="@/lib/prisma")return {prisma};
    if(name==="@/lib/tenant-auth")return {requireTenantAccess:async tenant=>{assert.equal(tenant,"QA");return current;}};
    throw Error(name);
  },mod,mod.exports);
  return {api:mod.exports,calls};
}
const url="https://erp.example/erp/QA/api/account-photo?userId=someone-else";
function upload(payload=jpeg,type="image/jpeg",origin="https://erp.example"){
  const data = new FormData();
  data.set("photo",new Blob([payload],{type}),"profile.jpg");
  data.set("userId","someone-else");
  return new Request(url,{method:"POST",headers:{origin},body:data});
}
test("barber and owner can save, replace, read and remove only their own private account photo",async()=>{
  for(const role of ["BARBER","OWNER"]){
    const {api,calls}=setup({...viewer,role});
    assert.equal((await api.GET(new Request(url),ctx)).status,204);
    assert.equal((await api.POST(upload(),ctx)).status,200);
    assert.equal((await api.POST(upload(),ctx)).status,200);
    const save=calls.find(c=>c[0]==="save")[1];
    assert.equal(save.where.userId,viewer.userId);
    assert.equal(save.create.userId,viewer.userId);
    assert.deepEqual(calls.find(c=>c[0]==="user")[1].where.barberShopId,viewer.barberShopId);
    const response=await api.GET(new Request(url),ctx);
    assert.equal(response.status,200);
    assert.equal(response.headers.get("cache-control"),"private, no-store");
    assert.equal(response.headers.get("content-type"),"image/jpeg");
    assert.deepEqual(new Uint8Array(await response.arrayBuffer()),jpeg);
    assert.equal((await api.DELETE(new Request(url,{method:"DELETE",headers:{origin:"https://erp.example"}}),ctx)).status,200);
    assert.equal(calls.find(c=>c[0]==="remove")[1].where.userId,viewer.userId);
    assert.equal((await api.GET(new Request(url),ctx)).status,204);
  }
});
test("invalid file, oversized file, foreign origin and global admin cannot write",async()=>{
  const {api,calls}=setup();
  assert.equal((await api.POST(upload(Uint8Array.from([1,2,3,4])),ctx)).status,400);
  assert.equal((await api.POST(upload(jpeg,"image/png"),ctx)).status,400);
  assert.equal((await api.POST(upload(new Uint8Array(1024*1024+1)),ctx)).status,400);
  assert.equal((await api.POST(upload(jpeg,"image/jpeg","https://foreign.example"),ctx)).status,403);
  assert.equal((await api.DELETE(new Request(url,{method:"DELETE",headers:{origin:"https://foreign.example"}}),ctx)).status,403);
  assert.equal(calls.length,0);
  const admin=setup({type:"ADMIN",email:"admin@example"});
  assert.equal((await admin.api.POST(upload(),ctx)).status,403);
  assert.equal((await admin.api.GET(new Request(url),ctx)).status,403);
  assert.equal(admin.calls.length,0);
});
