const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const ts = require("typescript");

const file = path.join(__dirname, "../lib/gromma-ai/barbershop-settings.ts");
const source = fs.readFileSync(file, "utf8");
const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const mod = new Module(file, module);
mod.filename = file;
mod.paths = module.paths;
mod._compile(js, file);
const { DEFAULT_GROMMA_AI_SETTINGS, GROMMA_AI_AUTOMATIONS, readGrommaAiSettings, validateGrommaAiSettings } = mod.exports;

test("novas barbearias habilitam somente fluxos implementados", () => {
  const config = readGrommaAiSettings(null);
  assert.equal(config.assistantName, "Gromma");
  assert.deepEqual(Object.keys(config.automations).filter(key => config.automations[key]).sort(),
    ["answerQuestions", "bookAppointments", "reschedule", "confirmAppointments", "birthdayGreetings", "winback", "serviceRepurchase", "delinquency", "subscriptionSales"].sort());
  assert.equal(config.automations.reviews, false);
  assert.equal(config.automations.appointmentReminders, false);
  assert.equal(config.automations.professionalRoutine, false);
});
test("configurações são isoladas por dados da barbearia", () => {
  const a = readGrommaAiSettings({grommaAiSettings:{assistantName:"Assistente A",automations:{answerQuestions:true,birthdayGreetings:false}}});
  const b = readGrommaAiSettings({grommaAiSettings:{assistantName:"Assistente B",automations:{birthdayGreetings:true,answerQuestions:false}}});
  assert.equal(a.assistantName, "Assistente A");
  assert.equal(b.assistantName, "Assistente B");
  assert.equal(a.automations.birthdayGreetings, false);
  assert.equal(b.automations.answerQuestions, false);
});
test("valida campos obrigatórios, limites e opções", () => {
  const valid = { ...DEFAULT_GROMMA_AI_SETTINGS, automations: Object.fromEntries(GROMMA_AI_AUTOMATIONS.map(item => [item.key, false])) };
  assert.equal(validateGrommaAiSettings(valid).maximumLateMinutes, 10);
  assert.throws(() => validateGrommaAiSettings({ ...valid, assistantName:"" }), /INVALID_assistantName/);
  assert.throws(() => validateGrommaAiSettings({ ...valid, maximumLateMinutes:150 }), /INVALID_LATENESS/);
  assert.throws(() => validateGrommaAiSettings({ ...valid, tone:"unknown" }), /INVALID_TONE/);
  assert.throws(() => validateGrommaAiSettings({ ...valid, automations:{...valid.automations,answerQuestions:"true"} }), /INVALID_AUTOMATION/);
});
test("configuração salva no nó raiz, sem substituir operações existentes", () => {
  const features = {operations:{clubMembers:[{id:"historico"}]},grommaAiSettings:{assistantName:"Gromma Personalizada"}};
  const read = readGrommaAiSettings(features);
  assert.equal(read.assistantName,"Gromma Personalizada");
  assert.equal(features.operations.clubMembers[0].id,"historico");
});
