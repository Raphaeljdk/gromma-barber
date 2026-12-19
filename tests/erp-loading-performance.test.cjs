const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const page = fs.readFileSync("app/erp/[tenant]/page.tsx", "utf8");
const route = fs.readFileSync("app/erp/[tenant]/api/inventory-notifications/route.ts", "utf8");
const compiled = ts.transpileModule(route, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
function setup(viewer, shop, notices) {
  const calls = { shop: 0, notices: 0 };
  const mod = { exports: {} };
  const mocks = {
    "next/server": { NextResponse: { json: (data, options) => ({ data, status: options?.status ?? 200, headers: options?.headers }) } },
    "@/lib/tenant-auth": { requireTenantAccess: async () => viewer },
    "@/lib/prisma": { prisma: { barberShop: { findUnique: async query => { calls.shop++; assert.equal(query.where.tenantCode, "QA"); return shop; } } } },
    "@/lib/inventory-notifications": { loadInventoryNotifications: async (id, code) => { calls.notices++; assert.equal(id, "shop-1"); assert.equal(code, "QA"); return notices; } },
  };
  new Function("require", "module", "exports", compiled)(name => mocks[name], mod, mod.exports);
  return { calls, execute: () => mod.exports.GET({}, { params: Promise.resolve({ tenant: "qa" }) }) };
}
const shop = { id: "shop-1", status: "APPROVED", accessReleased: true, units: [] };
test("notification endpoint returns only summary + four recent rows, with no shared cache", async () => {
  const items = Array.from({length: 8}, (_, i) => ({ id: String(i), kind: "compra", purchaseStatus: "PENDENTE", title: "t", description: "d", href: "/erp/QA/notificacoes", read: i < 3, unitName: "QA", costPrice: 99 }));
  const f = setup({ type: "TENANT", role: "OWNER", barberShopId: shop.id }, shop, items);
  const result = await f.execute();
  assert.equal(result.status, 200);
  assert.equal(result.headers["Cache-Control"], "private, no-store");
  assert.equal(result.data.unread, 5);
  assert.equal(result.data.pendingPurchases, 8);
  assert.equal(result.data.recent.length, 4);
  assert.ok(result.data.recent.every(x => !x.read && !Object.hasOwn(x, "costPrice")));
  assert.deepEqual(f.calls, { shop: 1, notices: 1 });
});
test("notifications deny staff and a different tenant before reading notification data", async () => {
  const staff = setup({ type: "TENANT", role: "RECEPTIONIST", barberShopId: shop.id }, shop, []);
  assert.equal((await staff.execute()).status, 403);
  assert.deepEqual(staff.calls, { shop: 0, notices: 0 });
  const foreign = setup({ type: "TENANT", role: "OWNER", barberShopId: "other" }, shop, []);
  assert.equal((await foreign.execute()).status, 404);
  assert.equal(foreign.calls.notices, 0);
  const blocked = setup({ type: "ADMIN" }, { ...shop, accessReleased: false }, []);
  assert.equal((await blocked.execute()).status, 404);
  assert.equal(blocked.calls.notices, 0);
});
test("shell streams module content and agenda drops two unused queries", () => {
  assert.match(page, /async function WorkspaceContent\(/);
  assert.match(page, /<Suspense key=\{activeModule\} fallback=[\s\S]*?<WorkspaceContent render=\{renderWorkspace\} \/>/);
  assert.doesNotMatch(page, /needsAgendaList|appointmentsTotal|where: appointmentWhere/);
  assert.match(page, /activeModule === "notificacoes" && isOwner/);
  assert.match(page, /filterCharges \?\? dueChargeQuery/);
  assert.match(page, /activeModule === "dashboard" \|\| activeModule === "gerencial"\)\s*\? prisma.serviceCommand.findMany/);
});
