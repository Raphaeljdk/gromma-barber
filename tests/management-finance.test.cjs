const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),ts=require("typescript");
const source=fs.readFileSync(path.join(__dirname,"../lib/management-finance-model.ts"),"utf8"),mod={exports:{}};
new Function("module","exports",ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(mod,mod.exports);
const {distributeCents,estimatePaymentFees,contribution,validManagementDate}=mod.exports;
test("rateio conserva centavos e diferencia MC de resultado após fixos",()=>{assert.deepEqual(distributeCents(100,[1,1,1]),[33,34,33]);assert.deepEqual(contribution(10000,2000,3000,200,1000),{gross:8000,mc:4800,profit:3800,percent:48});assert.equal(contribution(10000,null,3000,200,1000).mc,null);assert.equal(validManagementDate("2026-02-30"),false);});
test("taxas por filial e forma de pagamento",()=>{assert.equal(estimatePaymentFees({DEBIT:5000,CREDIT:5000},{debitFeePercent:1,creditFeePercent:3}),200);assert.equal(estimatePaymentFees({CREDIT:10000},undefined),null);assert.equal(estimatePaymentFees({CREDIT:10000},{paymentConfigurations:{CREDIT:{feePercent:2.5}}}),250);});
