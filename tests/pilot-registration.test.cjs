const { test } = require("node:test");
const assert = require("node:assert/strict");
const { scryptSync } = require("node:crypto");
const { readPilotRegistration, selfSignupPilotEnabled, provisionPilotShop,
  PilotRegistrationConflict, PilotRegistrationLimit, signupFingerprint } = require("../lib/pilot-registration.ts");

function form(changes = {}) {
  const data = new FormData();
  Object.entries({ tradeName: "Barbearia Teste", ownerName: "Proprietário Teste",
    legalName: "", document: "123.456.789-09", email: " DONO@EXEMPLO.TEST ",
    phone: "(11) 99999-9999", city: "Cotia", state: "sp", address: "",
    password: "TesteSeguro123", confirmation: "TesteSeguro123", pilotConsent: "on",
    ...changes }).forEach(([k, v]) => data.set(k, v));
  return data;
}
const { isPendingGrommaContract } = require("../lib/contract-status.ts");
const plan = { features: ["Totem"], setupLabel: "Implementação", maxUnits: null, personalizedBrand: true };

function fakeDb({ existingShop = null, existingUser = null, count = 0, ipCount = 0, failAt } = {}) {
  const writes = [];
  const attempted = [];
  return { writes, attempted, async $transaction(task) {
    const staged = [];
    function create(model, id) {
      return async ({data}) => {
        attempted.push(model);
        if (model === failAt) throw new Error("simulated failure");
        staged.push({ model, data });
        return { id };
      };
    }
    const result = await task({
      $queryRaw: async () => { attempted.push("lock"); },
      barberShop: { findFirst: async () => existingShop, create: create("shop", "shop-1") },
      shopUser: { findFirst: async () => existingUser, create: create("owner", "owner-1") },
      barberShopUnit: { create: create("unit", "unit-1") },
      platformSubscription: { create: create("subscription", "sub-1") },
      adminAuditLog: { count: async ({where}) => where.details ? ipCount : count, create: create("audit", "audit-1") },
    });
    writes.push(...staged);
    return result;
  } };
}

test("cadastro desativado por padrão; produção exige flag explícita", () => {
  assert.equal(selfSignupPilotEnabled({}), false);
  assert.equal(selfSignupPilotEnabled({ GROMMA_SELF_SIGNUP_PILOT: "true", VERCEL_ENV: "production" }), false);
  assert.equal(selfSignupPilotEnabled({ GROMMA_SELF_SIGNUP_PILOT: "true", VERCEL_ENV: "preview" }), true);
  assert.equal(selfSignupPilotEnabled({ GROMMA_SELF_SIGNUP_ENABLED: "true", VERCEL_ENV: "production" }), true);
});
test("normalização, validação e proteção contra plano submetido pelo cliente", () => {
  const result = readPilotRegistration(form({ plan: "ADMIN", role: "ADMIN", monthlyAmount: "999" }));
  assert.equal(result.data.email, "dono@exemplo.test");
  assert.equal(result.data.document, "12345678909");
  assert.equal(result.data.state, "SP");
  assert.equal(result.data.phone, "11999999999");
  assert.equal("plan" in result.data, false);
  assert.equal("role" in result.data, false);
  for (const changes of [{ password: "123" }, { confirmation: "outra" }, { state: "ZZ" },
    { document: "11111111111" }, { email: "bad" }, { phone: "1" }, { pilotConsent: "" }]) {
    assert.ok(readPilotRegistration(form(changes)).error);
  }
});
test("provisiona loja, Matriz e proprietário isolados, sem plano ativo, assinatura ou pagamento", async () => {
  const db = fakeDb();
  const data = readPilotRegistration(form()).data;
  const access = await provisionPilotShop(db, data, plan);
  assert.equal(db.attempted[0], "lock");
  assert.deepEqual(db.writes.map(x => x.model), ["shop","unit","owner","audit"]);
  const [shop, unit, owner, audit] = db.writes.map(x => x.data);
  assert.equal(shop.status, "APPROVED");
  assert.equal(shop.accessReleased, true);
  assert.equal(shop.enabledFeatures.ownerPilot, undefined);
  assert.equal(isPendingGrommaContract(shop.enabledFeatures), true);
  assert.equal(shop.enabledFeatures.commercial.checkoutEnabled, false);
  assert.equal(shop.activePlan, null);
  assert.equal("password" in shop, false);
  assert.equal(unit.barberShopId, "shop-1");
  assert.equal(unit.code, "MATRIZ");
  assert.equal(owner.barberShopId, "shop-1");
  assert.equal(owner.unitId, "unit-1");
  assert.equal(owner.role, "OWNER");
  assert.equal(owner.passwordHash, scryptSync(data.password, "gromma:" + data.email, 32).toString("hex"));
  assert.equal(db.attempted.includes("subscription"), false);
  assert.equal(audit.action, "SELF_SIGNUP_ACCOUNT");
  assert.equal(access.tenantCode, shop.tenantCode);
  assert.equal(access.role, "OWNER");
  assert.match(access.tenantCode, /^GROMMA-[A-F0-9]{24}$/);
  const other = await provisionPilotShop(fakeDb(), data, plan);
  assert.notEqual(other.tenantCode, access.tenantCode);
});
test("cadastros existentes, quota e falha de provisionamento não gravam dados parciais", async () => {
  const data = readPilotRegistration(form()).data;
  for (const opts of [{ existingShop: {id:"old"} }, { existingUser: {id:"old"} }]) {
    const db = fakeDb(opts);
    await assert.rejects(provisionPilotShop(db, data, plan), PilotRegistrationConflict);
    assert.equal(db.writes.length, 0);
  }
  const limited = fakeDb({ count: 30 });
  await assert.rejects(provisionPilotShop(limited, data, plan), PilotRegistrationLimit);
  assert.equal(limited.writes.length, 0);
  const broken = fakeDb({ failAt: "audit" });
  await assert.rejects(provisionPilotShop(broken, data, plan), /simulated failure/);
  assert.equal(broken.writes.length, 0);
});

test("limite por origem protegida, fingerprint sem IP bruto e sem impacto nos tenants antigos", async () => {
  const data = readPilotRegistration(form()).data;
  const fp = signupFingerprint("192.0.2.10", { SESSION_SECRET:"test-only" });
  assert.match(fp, /^[a-f0-9]{64}$/);
  assert.equal(fp.includes("192.0.2.10"), false);
  assert.equal(signupFingerprint("192.0.2.10", {}), null);
  assert.equal(isPendingGrommaContract(null), false);
  assert.equal(isPendingGrommaContract({ ownerPilot:true }), false);
  const limited = fakeDb({ ipCount:3 });
  await assert.rejects(provisionPilotShop(limited,data,plan,fp), PilotRegistrationLimit);
  assert.equal(limited.writes.length,0);
});
