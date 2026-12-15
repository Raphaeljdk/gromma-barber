const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const crypto = require('node:crypto');
const compiled = ts.transpileModule(fs.readFileSync('lib/tenant-auth.ts','utf8'), {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
function setup(read, loginRead = read) {
  const secret = 'test-secret-'.repeat(4);
  const payload = Buffer.from(JSON.stringify({userId:'u1',barberShopId:'s1',tenantCode:'QA',email:'old@example.test',role:'OWNER',exp:Date.now()+60000})).toString('base64url');
  const value = `${payload}.${crypto.createHmac('sha256',secret).update(payload).digest('base64url')}`;
  const mod = {exports:{}};
  const delays = [];
  const mocks = {'next/headers':{cookies:async()=>({get:()=>({value})})},'next/navigation':{redirect:path=>{throw Error(`redirect:${path}`)}},'@/lib/prisma':{prisma:{shopUser:{findFirst:read,findMany:loginRead}}},'@/lib/auth':{getAdminSession:async()=>null}};
  new Function('require','module','exports','process','setTimeout',compiled)(name=>mocks[name]??require(name),mod,mod.exports,{env:{SESSION_SECRET:secret}},(resume,ms)=>{delays.push(ms);resume()});
  return {auth:mod.exports,delays};
}
const unreachable = () => Object.assign(new Error("Can't reach database server at host:5432"), {name:'PrismaClientInitializationError'});
test('cold-start authentication retries then uses current database role and tenant scope',async()=>{
  let n=0;
  const {auth,delays}=setup(async q=>{assert.equal(q.where.barberShop.tenantCode,'QA');assert.equal(q.where.active,true);if(++n===1)throw unreachable();return {role:'BARBER',email:'new@example.test',barberShopId:'s1'}});
  const viewer=await auth.requireTenantAccess('QA');
  assert.equal(viewer.role,'BARBER');assert.equal(viewer.email,'new@example.test');assert.equal(n,2);assert.deepEqual(delays,[250]);
});
test('persistent outage is bounded and fails closed instead of trusting session',async()=>{
  let n=0;const {auth,delays}=setup(async()=>{n++;throw unreachable()});
  await assert.rejects(auth.requireTenantAccess('QA'),/Can't reach/);assert.equal(n,4);assert.deepEqual(delays,[250,750,1500]);
});
test('non-transient errors are never retried',async()=>{
  const error=Object.assign(new Error('invalid credentials'),{code:'P1000'});let n=0;
  const {auth,delays}=setup(async()=>{n++;throw error});await assert.rejects(auth.requireTenantAccess('QA'),e=>e===error);assert.equal(n,1);assert.deepEqual(delays,[]);
});
test('blocked user remains blocked after recovery',async()=>{
  let n=0;const {auth}=setup(async()=>{if(++n===1)throw unreachable();return null});await assert.rejects(auth.requireTenantAccess('QA'),/redirect:\/cliente\/login/);assert.equal(n,2);
});
test('login retries P1001 but never accepts invalid credentials',async()=>{
  let n=0;const {auth,delays}=setup(async()=>null,async()=>{if(++n===1)throw Object.assign(new Error('unavailable'),{code:'P1001'});return []});assert.equal(await auth.authenticateTenant('user@example.test','invalid'),null);assert.equal(n,2);assert.deepEqual(delays,[250]);
});
