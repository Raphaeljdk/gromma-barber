const test=require("node:test"),assert=require("node:assert/strict"),ts=require("typescript"),fs=require("node:fs"),path=require("node:path");
const mod={exports:{}};new Function("module","exports","require",ts.transpileModule(fs.readFileSync(path.join(__dirname,"../lib/bank-cnab.ts"),"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(mod,mod.exports,require);
const {parseCnab240,cnabReference,cnabAccountMatches}=mod.exports;
function record(fields){const a=Array(240).fill(" ");for(const [i,v] of fields)for(let j=0;j<v.length;j++)a[i-1+j]=v[j];return a.join("");}
const zero="0".repeat(15),money="000000000010000",ref=cnabReference("entry");
function fixture(code="06",paid=money,mode="2"){
 return [record([[1,"00100000"],[18,"2"],[19,"12345678000199"],[143,mode]]),record([[1,"00100011T01"]]),record([[1,"0010001300001T "],[16,code],[18,"01234"],[24,"0000000123456"],[38,"TITLE123"],[59,ref],[74,"01122026"],[82,money],[131,"09"]]),record([[1,"0010001300002U "],[16,code],[18,zero.repeat(4)],[78,paid],[93,paid],[108,zero.repeat(2)],[138,"01122026"],[146,"01122026"]]),record([[1,"00100015"],[18,"000004"]]),record([[1,"00199999"],[18,"000001"],[24,"000006"]])].join("\r\n");
}
test("CNAB return recognizes only full credit and exact account",()=>{const p=parseCnab240(fixture());assert.equal(p.settlements.length,1);assert.equal(p.settlements[0].reference,ref);assert.equal(p.settlements[0].paid,10000);assert.equal(cnabAccountMatches(p.settlements[0],"1234","12345-6"),true);assert.equal(cnabAccountMatches(p.settlements[0],"1234","12345-7"),false);});
test("CNAB rejects remittance and ignores registration and partial payments",()=>{assert.throws(()=>parseCnab240(fixture("06",money,"1")));assert.equal(parseCnab240(fixture("02")).settlements.length,0);assert.equal(parseCnab240(fixture("06","000000000005000")).settlements.length,0);assert.throws(()=>parseCnab240(fixture().slice(0,-1)));});
