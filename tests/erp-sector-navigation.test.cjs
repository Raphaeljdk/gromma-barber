const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const root = path.resolve(__dirname, "..");
const sidebar = fs.readFileSync(path.join(root, "components/erp-sidebar.tsx"), "utf8");
const palette = fs.readFileSync(path.join(root, "components/erp-command-palette.tsx"), "utf8");
const navPath = path.join(root, "lib/erp-navigation.ts");
const compiled = ts.transpileModule(fs.readFileSync(navPath, "utf8"), {
  fileName: navPath,
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const moduleObj = { exports: {} };
new Function("module", "exports", compiled)(moduleObj, moduleObj.exports);
const { ERP_NAVIGATION, ERP_NAVIGATION_EXTRA, isFixedNavigationSector, primaryNavigationItemId } = moduleObj.exports;

function flatten(nodes) {
  return nodes.flatMap(node => [node, ...flatten(node.children || [])]);
}

test("new sector hierarchy preserves access to existing ERP modules", () => {
  const links = new Set([
    ...ERP_NAVIGATION.flatMap(group => flatten(group.items)),
    ...flatten(ERP_NAVIGATION_EXTRA),
  ].flatMap(node => node.route ? [node.route] : []));
  const searchModules = [...palette.matchAll(/\{ id: "([^"]+)", label: "[^"]+", group: "[^"]+", icon:/g)].map(match => match[1]);
  assert.equal(new Set(searchModules).size, searchModules.length, "duplicates in module search");
  // Telas de marca, cadastro e filiais acessíveis por busca ou Dados gerais,
  // sem duplicar o menu Empresa que agora prioriza as rotas operacionais.
  // Notificações permanece no topo do ERP e na busca, fora da lista lateral.
  const directOnly = new Set(["assinaturas", "identidade", "clube-config", "equipe/novo", "unidades", "notificacoes", "financeiro", "financeiro-cardex", "financeiro-relatorio-entrada", "financeiro-relatorio-saida", "financeiro-portal-contador"]);
  assert.deepEqual(
    [...links].sort(),
    [...new Set(searchModules.filter(id => !directOnly.has(id)))].sort(),
    "navigation and search must agree on menu modules, including restricted pages"
  );
  assert.match(sidebar, /renderNavItem\(child, depth \+ 1\)/, "must render grandchildren");
});

test("Only Operacional and Gestão stay fixed; Inteligência is collapsible", () => {
  assert.deepEqual(ERP_NAVIGATION.map(group => group.id), [
    "operacional", "gestao", "assinaturas", "marketing", "empresa",
    "financeiro", "inteligencia",
  ]);
  assert.match(sidebar, /aria-expanded=\{expanded\}/);
  assert.match(sidebar, /\.map\(\(sector\) =>/);
  assert.match(sidebar, /item\.adminOnly && !canManage/);
  assert.deepEqual(ERP_NAVIGATION.filter(group => isFixedNavigationSector(group.id)).map(group => group.id), ["operacional", "gestao"]);
  assert.equal(primaryNavigationItemId("skills"), "inteligencia-skills");
  assert.match(sidebar, /isFixedNavigationSector\(group.id\)/);
  assert.doesNotMatch(sidebar, /Seção Tools/);
});
