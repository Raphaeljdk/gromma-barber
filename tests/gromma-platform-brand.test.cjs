const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");

test("official artwork is stored as two original JPEG assets", () => {
  for (const file of ["gromma-mark.jpeg", "gromma-horizontal.jpeg"]) {
    const jpg = fs.readFileSync(path.join(__dirname, "..", "public", "branding", file));
    assert.equal(jpg.readUInt16BE(0), 0xffd8);
    assert.equal(jpg.readUInt16BE(jpg.length - 2), 0xffd9);
  }
  const logo = read("components/gromma-logo.tsx");
  assert.match(logo, /\/branding\/gromma-mark\.jpeg/);
  assert.match(logo, /\/branding\/gromma-horizontal\.jpeg/);
  assert.match(logo, /alt="Gromma Barber"/);
});

test("platform surfaces use the new shared logo", () => {
  const sources = [
    "components/public-header.tsx", "components/erp-sidebar.tsx",
    "app/login/page.tsx", "app/admin/login/page.tsx", "app/cliente/login/page.tsx",
    "app/admin/(panel)/layout.tsx", "app/demo/[plan]/page.tsx",
  ];
  for (const file of sources) assert.match(read(file), /<GrommaLogo\b/, file);
  assert.match(read("app/layout.tsx"), /\/branding\/gromma-mark\.jpeg/);
  assert.match(read("app/layout.tsx"), /gromma-platform-brand\.css/);
  assert.match(read("app/gromma-platform-brand.css"), /\.erp-sidebar\.is-collapsed.*logo--mark/);
  assert.match(read("components/erp-sidebar.tsx"), /gromma-sidebar-monogram/);
});
