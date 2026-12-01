const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const ts=require("typescript");
const {inflateRawSync}=require("node:zlib");
function load(name) {
 const src=fs.readFileSync(path.join(__dirname,"../lib",name+".ts"),"utf8");
 const mod={exports:{}};
 new Function("require","module","exports",ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(n=>n.startsWith("./")?load(n.slice(2)):require(n),mod,mod.exports);
 return mod.exports;
}
const {fiscalXmlMetadata,matchesFiscalDirection,validFiscalDate}=load("fiscal-xml-export");
const {zipFiscalFiles}=load("fiscal-zip");
function key(prefix) {
 let sum=0;for(let i=42,w=2;i>=0;i--,w=w===9?2:w+1)sum+=Number(prefix[i])*w;
 const d=11-sum%11;return prefix+String(d>=10?0:d);
}
const k=key("3526121234567800012355001000000123100000000");
const xml='<nfeProc><NFe><infNFe Id="NFe'+k+'"><ide><mod>55</mod><nNF>123</nNF><serie>1</serie><dhEmi>2026-12-01T12:00:00-03:00</dhEmi></ide><emit><CNPJ>12345678000123</CNPJ></emit><dest><CNPJ>98765432000199</CNPJ></dest></infNFe></NFe><protNFe><infProt><chNFe>'+k+'</chNFe><cStat>100</cStat></infProt></protNFe></nfeProc>';
test("classifies XML by participant CNPJ, not supplier document tpNF",()=>{
 const meta=fiscalXmlMetadata(xml);
 assert.equal(meta.accessKey,k);
 assert.equal(meta.issueDate,"2026-12-01");
 assert.equal(matchesFiscalDirection(meta,["98.765.432/0001-99"],"entrada"),true);
 assert.equal(matchesFiscalDirection(meta,["98765432000199"],"saida"),false);
 assert.equal(matchesFiscalDirection(meta,["12345678000123"],"saida"),true);
 assert.equal(matchesFiscalDirection(meta,["00000000000000"],"entrada"),false);
 assert.equal(fiscalXmlMetadata(xml.replace("<cStat>100</cStat>","<cStat>135</cStat>")),null);
 assert.equal(fiscalXmlMetadata(xml.replace("<cStat>100</cStat>","")),null);
 assert.equal(fiscalXmlMetadata("<!DOCTYPE foo>"+xml),null);
 assert.equal(validFiscalDate("2026-02-30"),false);
});
test("ZIP contains the exact original bytes with deflate method and central directory",()=>{
 const raw=Buffer.from(xml);
 const zip=zipFiscalFiles([{name:k+".xml",data:raw}]);
 assert.equal(zip.readUInt32LE(0),0x04034b50);
 assert.equal(zip.readUInt16LE(8),8);
 const len=zip.readUInt32LE(18),start=30+zip.readUInt16LE(26);
 assert.deepEqual(inflateRawSync(zip.subarray(start,start+len)),raw);
 assert.equal(zip.readUInt32LE(start+len),0x02014b50);
 assert.equal(zip.readUInt16LE(start+len+10),8);
 assert.equal(zip.readUInt32LE(zip.length-22),0x06054b50);
});
