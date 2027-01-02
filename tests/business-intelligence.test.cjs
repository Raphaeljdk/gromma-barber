const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const read = file => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
const output = ts.transpileModule(read("lib/business-performance.ts"), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText;
const mod = { exports: {} };
new Function("module", "exports", output)(mod, mod.exports);
const { summarizeAppointments } = mod.exports;
const row = (barberId, status, count) => ({ barberId, status, _count: { _all: count } });

test("Performance counts each status and excludes unresolved/canceled bookings from attendance rate", () => {
  const result = summarizeAppointments([
    row("a", "COMPLETED", 8), row("a", "NO_SHOW", 2), row("b", "SCHEDULED", 5),
    row("b", "CANCELED", 3), row(null, "CONFIRMED", 1),
  ]);
  assert.equal(result.total, 19);
  assert.equal(result.statuses.COMPLETED, 8);
  assert.equal(result.attendanceRate, 80);
  assert.equal(result.people.get("a").total, 10);
  assert.equal(result.people.get("b").canceled, 3);
  assert.equal(result.people.get(null).total, 1);
});

test("Performance reports no attendance rate without completed visits or no-shows", () => {
  assert.equal(summarizeAppointments([]).attendanceRate, null);
  assert.equal(summarizeAppointments([row("a", "CANCELED", 3)]).attendanceRate, null);
});

test("Both modules have tenant routes and server-side permission gates", () => {
  const route = read("app/erp/[tenant]/[module]/page.tsx");
  const view = read("app/erp/[tenant]/page.tsx");
  const panel = read("components/business-intelligence-panels.tsx");
  for (const id of ["performance", "precificacao"]) assert.ok(route.includes('"' + id + '"'));
  assert.match(view, /activeModule === "precificacao" && viewer.type === "TENANT" && !canViewPricing\(viewer.role,workspace.rolePermissions\)/);
  assert.match(view, /activeModule === "performance" \|\| activeModule === "relatorios"/);
  assert.match(view, /canViewFinance=\{hasStaffPermission\(viewerRole, workspace.rolePermissions, "VIEW_FINANCE"\)\}/);
  assert.match(panel, /barberShopId: shopId/);
  assert.match(panel, /canViewFinance && start && end/);
  assert.doesNotMatch(panel, /prisma\.\w+\.(create|update|delete|upsert|createMany|updateMany|deleteMany)\(/);
});
