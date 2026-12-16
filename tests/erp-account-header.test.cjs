const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const page = fs.readFileSync("app/erp/[tenant]/page.tsx", "utf8");
const sidebar = fs.readFileSync("components/erp-sidebar.tsx", "utf8");
const account = fs.readFileSync("components/erp-account-menu.tsx", "utf8");
const css = fs.readFileSync("app/gromma-account-header.css", "utf8");
test("ERP header renders navigation and account together, preserving owner-only notifications", () => {
  assert.match(page, /<ErpMobileNavigationProvider>[\s\S]*?<ErpMobileMenuButton\s*\/>[\s\S]*?\{isOwner && <InventoryNotificationBell[\s\S]*?<ErpAccountMenu[\s\S]*?<\/ErpMobileNavigationProvider>/);
  assert.match(sidebar, /\{!navigation && <div className="erp-user-card">/);
  assert.match(page, /shop\.users\.find\(user => user\.id === viewer\.userId\)\?\.name/);
  assert.match(page, /logoutAction=\{viewer\.type === "TENANT" \? logoutTenant : undefined\}/);
});
test("account preserves mounted preferences, session actions and keyboard dismissal", () => {
  assert.match(account, /hidden=\{!open\}/);
  assert.match(account, /<ErpLanguagePicker\s*\/>/);
  assert.match(account, /<ThemeToggle\s*\/>/);
  assert.match(account, /<form action=\{logoutAction\}>/);
  assert.match(account, /href="\/admin\/barbearias"/);
  assert.match(account, /event\.key === "Escape"/);
});
test("mobile top actions remain in a single flow and the search spans the width", () => {
  assert.match(css, /@media \(max-width:850px\)[\s\S]*?\.erp-top-actions\s*\{[\s\S]*?flex-wrap:nowrap/);
  assert.match(css, /\.erp-top-center\s*\{\s*width:100%; max-width:none/);
  assert.match(css, /\.erp-account-panel\[hidden\]\s*\{ display:none/);
});
