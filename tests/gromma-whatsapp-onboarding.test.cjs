const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const ts = require("typescript");

const filename = path.join(__dirname, "../lib/gromma-ai/whatsapp-onboarding.ts");
const source = fs.readFileSync(filename, "utf8");
const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const mod = new Module(filename, module);
mod.filename = filename;
mod.paths = module.paths;
mod._compile(js, filename);
const { normalizeWhatsappBusinessPhone, validateGrommaWhatsappOnboarding, readGrommaWhatsappOnboarding } = mod.exports;

test("aceita número brasileiro E.164 e normaliza espaços e pontuação", () => {
  assert.equal(normalizeWhatsappBusinessPhone("+55 (11) 99999-9999"), "+5511999999999");
  assert.equal(normalizeWhatsappBusinessPhone("+55 11 3333-4444"), "+551133334444");
});
test("rejeita número sem DDI, texto injetado ou comprimento impróprio", () => {
  for (const input of ["11999999999", "123", "+55<script>", "00 55 11 999999999", "5".repeat(21)]) {
    assert.throws(() => normalizeWhatsappBusinessPhone(input), /INVALID_WHATSAPP_NUMBER/);
  }
});
test("registra somente preparo, sem fingir conexão oficial", () => {
  const data = validateGrommaWhatsappOnboarding({ phoneNumber: "+5511999999999", mode: "EXISTING_BUSINESS_APP", state: "CONNECTED", token: "secret" });
  assert.equal(data.state, "PENDING_META");
  assert.equal(data.token, undefined);
});
test("configurações são isoladas por empresa e nunca expõem credenciais", () => {
  const a = readGrommaWhatsappOnboarding({ grommaWhatsappOnboarding: { phoneNumber: "+5511999999999", mode: "EXISTING_BUSINESS_APP", state: "CONNECTED", token: "secret" }});
  const b = readGrommaWhatsappOnboarding({ grommaWhatsappOnboarding: { phoneNumber: "+551133334444", mode: "NEW_NUMBER" }});
  assert.equal(a.phoneNumber, "+5511999999999");
  assert.equal(b.phoneNumber, "+551133334444");
  assert.equal(a.state, "PENDING_META");
  assert.equal(a.token, undefined);
});
