const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),ts=require("typescript");
const source=fs.readFileSync(path.join(__dirname,"../lib/expense-trend.ts"),"utf8"),mod={exports:{}};
new Function("module","exports",ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(mod,mod.exports);
const {expenseTrend}=mod.exports;
test("despesas agrupadas por categoria, centavos e data local da baixa",()=>{
 const r=expenseTrend([
  {category:"Aluguel",paidAt:new Date("2026-12-02T02:59:59Z"),amount:10000},
  {category:"Aluguel",paidAt:new Date("2026-12-03T03:00:00Z"),amount:2500},
  {category:"Produtos",paidAt:new Date("2026-12-02T03:00:00Z"),amount:5000},
  {category:"Produtos",paidAt:new Date("2026-12-04T03:00:00Z"),amount:999}
 ],"2026-12-01","2026-12-03");
 assert.equal(r.bins.length,3);assert.equal(r.step,1);
 assert.deepEqual(r.groups.map(g=>[g.name,g.total,g.count,g.values]),[["Aluguel",12500,2,[10000,0,2500]],["Produtos",5000,1,[0,5000,0]]]);
});
test("períodos longos limitam pontos e preservam totais; sem despesas retorna vazio",()=>{
 const r=expenseTrend([{category:"",paidAt:new Date("2026-12-31T23:00:00Z"),amount:123}],"2026-01-01","2026-12-31");
 assert.ok(r.bins.length<=45);assert.equal(r.groups[0].name,"Sem categoria");assert.equal(r.groups[0].values.reduce((a,b)=>a+b,0),123);
 assert.deepEqual(expenseTrend([],"2026-12-01","2026-12-01").groups,[]);
});
