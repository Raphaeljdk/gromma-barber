const { test } = require("node:test"),
  assert = require("node:assert/strict");
const ts = require("typescript"),
  fs = require("node:fs");
function compile(file, mocks = {}) {
  const mod = {};
  const js = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  new Function("exports", "require", js)(mod, (n) => mocks[n] ?? require(n));
  return mod;
}
const m = compile("lib/central-model.ts");
test("valores em centavos preservam o total no rateio", () => {
  assert.deepEqual(m.split(10.01, 50), [5.01, 5]);
  assert.deepEqual(
    m.projection(300, 450, 30).map((x) => x.total),
    [-150, -300, -450],
  );
});
test("conferência não reutiliza uma baixa nem escolhe duplicatas", () => {
  const a = { day: "2026-12-01", value: -15.9 },
    line = a.day + ";-15,90";
  assert.deepEqual(m.reconcile([a], line + "\n" + line), ["Correspondência", "Sem correspondência"]);
  assert.deepEqual(m.reconcile([a, a], line), ["Revisar duplicidade"]);
});
test("inatividade prevalece sobre frequência", () => {
  assert.equal(m.segment(6, 60), "Inativo");
  assert.equal(m.segment(6, 59), "VIP");
  assert.equal(m.segment(0, 120), "Novo");
  assert.equal(m.segment(2, 5), "Recorrente");
});
test("mídia de TV exige HTTPS sem credenciais", () => {
  for (const u of [
    "javascript:alert(1)",
    "data:text/html,foo",
    "https://user@example.org",
    "http://example.org",
  ])
    assert.equal(m.safeUrl(u), "");
  assert.equal(m.safeUrl("https://example.org/video.mp4"), "https://example.org/video.mp4");
});
test("código de uso único e revogação de dispositivo", async () => {
  const { createHash } = require("node:crypto");
  const previous = process.env.SESSION_SECRET;
  process.env.SESSION_SECRET = "s".repeat(48);
  try {
    let cookie,
      device,
      denied = 0;
    const factor = {
      id: "test",
      data: JSON.stringify([createHash("sha256").update("one-time").digest("hex")]),
    };
    const db = {
      $transaction: (cb) => cb(db),
      $queryRaw: async () => [],
      centralItem: {
        findUnique: async () => factor,
        update: async ({ data }) => Object.assign(factor, data),
      },
      adminAuditLog: { create: async () => denied++ },
      tenantDevice: {
        deleteMany: async () => {},
        create: async ({ data }) => (device = data),
        findFirst: async ({ where }) => (device?.id === where.id && !device.revoked ? device : null),
        updateMany: async () => (device.revoked = true),
      },
    };
    const api = compile("lib/tenant-auth.ts", {
      "next/headers": {
        headers: async () => ({ get: () => "test" }),
        cookies: async () => ({
          set: (key, v) => (cookie = v),
          get: () => ({ value: cookie }),
          delete: () => {},
        }),
      },
      "@/lib/prisma": { prisma: db },
      "@/lib/auth": {},
      "next/navigation": {},
    });
    const user = {
      barberShopId: "shop",
      userId: "u",
      tenantCode: "T",
      email: "user@example.org",
      role: "OWNER",
    };
    assert.equal(await api.createTenantSession(user), false);
    assert.equal(await api.createTenantSession(user, "one-time"), true);
    assert.equal((await api.getTenantSession()).userId, "u");
    assert.equal(await api.createTenantSession(user, "one-time"), false);
    assert.equal(denied, 2);
    await api.clearTenantSession();
    assert.equal(await api.getTenantSession(), null);
  } finally {
    if (previous === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = previous;
  }
});

test("preferências nunca liberam uma área restrita", () => {
  assert.equal(m.homeArea("totem", true, false), "");
  assert.equal(m.homeArea("financeiro", false, true), "");
  assert.equal(m.homeArea("https://example.org", true, true), "");
  assert.equal(m.homeArea("profissional", false, false), "profissional");
});
test("resultado de caixa concilia centavos e despesas gerais", () => {
  const result = m.statement([
    { value: 12.34, group: "" },
    { value: -1.27, group: "EXPENSE_FIXED" },
    { value: -1, group: "GENERAL" },
    { value: -2.01, group: "EXPENSE_COMMISSION" },
  ]);
  assert.equal(result.result, 806);
  assert.equal(result.fixed, 127);
  assert.equal(result.other, 100);
  assert.deepEqual(m.reconcile([], "2026-02-30;20\n2026-01-01;"), ["Formato inválido", "Formato inválido"]);
});
