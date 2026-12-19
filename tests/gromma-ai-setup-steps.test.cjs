const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const mod = { exports: {} };
new Function("module", "exports", ts.transpileModule(fs.readFileSync("lib/gromma-ai/setup-steps.ts", "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText)(mod, mod.exports);
const { AI_SETUP_STEPS, resolveAiSetupStep } = mod.exports;

test("a configuração tem sete etapas distintas e acessíveis por URL", () => {
  assert.equal(AI_SETUP_STEPS.length, 7);
  assert.equal(AI_SETUP_STEPS.at(-1).id,"whatsapp");
  assert.equal(new Set(AI_SETUP_STEPS.map(step => step.id)).size, 7);
  for (const step of AI_SETUP_STEPS) assert.equal(resolveAiSetupStep(step.id, "", "", true), step.id);
  assert.equal(resolveAiSetupStep("", "", "", true), "atendente");
  assert.equal(resolveAiSetupStep("invalid", "", "", true), "atendente");
});
test("salvamento, falhas e links antigos retornam à etapa correta", () => {
  for (const [result, step] of Object.entries({
    "whatsapp-number":"whatsapp", "gromma-ia-config":"atendente",
    "gromma-automation":"automacoes", "gromma-consent":"automacoes",
    "gromma-handoff":"conversas", "gromma-usage":"consumo", "campanha":"campanhas",
  })) assert.equal(resolveAiSetupStep("", result, "", true), step);
  assert.equal(resolveAiSetupStep("", "", "campaign-id", true), "campanhas");
  assert.equal(resolveAiSetupStep("", "toString", "", true), "atendente");
});
test("usuários sem permissão operacional não acessam etapas restritas", () => {
  for (const step of ["automacoes","simulador","conversas","consumo"]) {
    assert.equal(resolveAiSetupStep(step, "", "", false), "atendente");
  }
  assert.equal(resolveAiSetupStep("", "gromma-usage", "", false), "atendente");
  assert.equal(resolveAiSetupStep("atendente", "", "", false), "atendente");
});
test("ERP não renderiza módulos escondidos e restringe pré-carregamento", () => {
  const erp = fs.readFileSync("app/erp/[tenant]/page.tsx","utf8");
  const sidebar = fs.readFileSync("components/erp-sidebar.tsx","utf8");
  assert.doesNotMatch(erp, /hidden=\{Boolean\(moduleId && moduleId !==/);
  assert.match(erp, /activeModule === "agenda" && <section id="agenda"/);
  assert.match(erp, /activeModule === "gromma-ia" && aiStep === "campanhas"/);
  assert.doesNotMatch(sidebar, /prefetch=\{true\}/);
  assert.match(sidebar, /setTimeout\(\(\) =>/);
  assert.match(sidebar, /onMouseLeave=\{cancelPrefetch\}/);
});
