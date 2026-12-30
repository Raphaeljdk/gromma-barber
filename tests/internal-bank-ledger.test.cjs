const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),ts=require("typescript");
function load(relative,cache=new Map()){
 const filename=path.resolve(__dirname,"..",relative);
 if(cache.has(filename))return cache.get(filename);
 const m={exports:{}};
 cache.set(filename,m.exports);
 new Function("require","module","exports",ts.transpileModule(fs.readFileSync(filename,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(name=>name.startsWith(".")?load(path.relative(path.resolve(__dirname,".."),path.resolve(path.dirname(filename),name+".ts")),cache):require(name),m,m.exports);
 return m.exports;
}
const {readWorkspace,writeWorkspace}=load("lib/erp-workspace.ts");
const {receivingAccount,ledgerTotals,matchesReceiptFilters}=load("lib/internal-bank-ledger.ts");
const base={active:true,internalOnly:true,bankCode:"336",bankName:"C6",agency:"0001",account:"1234",verifiedAt:"",verificationReference:""};
const ws=()=>readWorkspace({operations:{financialBankAccounts:[{...base,id:"matrix",name:"C6 matriz",unitId:"u1"},{...base,id:"branch",name:"C6 filial",unitId:"u2"},{...base,internalOnly:false,id:"legacy",name:"Legado",unitId:"u1"}],unitPolicies:{u1:{internalReceivingAccounts:{PIX:"matrix",CREDIT:"branch"}},u2:{internalReceivingAccounts:{PIX:"branch"}}}}});
test("same bank, different branches: internal-only persists but ownership remains unverified",()=>{
 const w=ws();assert.equal(w.financialBankAccounts[0].active,true);assert.equal(w.financialBankAccounts[0].verifiedAt,"");assert.equal(w.financialBankAccounts[2].active,false);
 const round=readWorkspace(writeWorkspace({},w));
 assert.equal(receivingAccount(round,"u1","PIX").id,"matrix");assert.equal(receivingAccount(round,"u2","PIX").id,"branch");
 assert.equal(receivingAccount(round,"u1","CREDIT"),undefined);assert.equal(receivingAccount(round,"u2","CASH"),undefined);
 assert.equal(receivingAccount(readWorkspace({}),"u1","PIX"),undefined);
});
test("balances consider paid entries and transfer pairs only, never mix other branches",()=>{
 const w=ws();w.financialEntryMetadata={a:{bankAccountId:"matrix",paymentMethod:"PIX"},b:{bankAccountId:"branch",paymentMethod:"PIX"},c:{bankAccountId:"branch",paymentMethod:"PIX"},d:{bankAccountId:"matrix",paymentMethod:"PIX"}};
 const entries=[{id:"a",type:"RECEIVABLE",status:"PAID",unitId:"u1",amount:100},{id:"b",type:"PAYABLE",status:"PAID",unitId:"u2",amount:20},{id:"c",type:"RECEIVABLE",status:"PENDING",unitId:"u2",amount:500},{id:"d",type:"RECEIVABLE",status:"PAID",unitId:"u2",amount:30}];
 const {balances,unassigned}=ledgerTotals(w,entries,[{from:"matrix",to:"branch",cents:2500},{from:"matrix",to:"outside",cents:10000}]);
 assert.equal(balances.get("matrix"),7500);assert.equal(balances.get("branch"),500);assert.equal(unassigned,3000);
});

test("receipt filters respect original unit, modality, and historical account",()=>{
 const w=ws();
 w.financialEntryMetadata={a:{bankAccountId:"matrix",paymentMethod:"PIX"},b:{bankAccountId:"branch",paymentMethod:"CREDIT"},c:{bankAccountId:"matrix",paymentMethod:"PIX"},d:{bankAccountId:"",paymentMethod:"CASH"}};
 const a={id:"a",unitId:"u1"},b={id:"b",unitId:"u2"},c={id:"c",unitId:"u2"},d={id:"d",unitId:"u1"};
 assert.equal(matchesReceiptFilters(w,a,"matrix","PIX"),true);
 assert.equal(matchesReceiptFilters(w,b,"branch","CREDIT"),true);
 assert.equal(matchesReceiptFilters(w,b,"matrix",""),false);
 assert.equal(matchesReceiptFilters(w,c,"matrix","PIX"),false);
 assert.equal(matchesReceiptFilters(w,d,"unassigned","CASH"),true);
 assert.equal(matchesReceiptFilters(w,{id:"old",unitId:"u1"},"unassigned","unidentified"),true);
});
