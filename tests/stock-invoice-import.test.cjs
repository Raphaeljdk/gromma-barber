const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const src = fs.readFileSync(path.join(__dirname, "../lib/stock-invoice-import.ts"), "utf8");
const mod = { exports: {} };
new Function("module", "exports", ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText)(mod, mod.exports);
const { decodeInvoiceKey, matchInvoiceProduct, normalizeInvoiceDecimal } = mod.exports;
function key(prefix) {
 let sum=0; for(let i=42,w=2;i>=0;i--,w=w===9?2:w+1)sum+=Number(prefix[i])*w;
 const d=11-sum%11; return prefix+String(d>=10?0:d);
}
test("NF-e key decodes number, series and issuer and rejects invalid check digit", () => {
 const raw=key("3526121234567800012355001000000123100000000");
 assert.equal(raw.length,44);
 assert.deepEqual(decodeInvoiceKey(raw), {accessKey:raw,supplierCnpj:"12345678000123",series:"1",number:"123"});
 assert.equal(decodeInvoiceKey(raw.slice(0,-1)+String((Number(raw.at(-1))+1)%10)),null);
 assert.equal(decodeInvoiceKey("1".repeat(44)),null);
});
test("product matching prefers unique GTIN and does not silently resolve conflicting or ambiguous products", () => {
 const p={id:"p1",name:"Água 500ml",sku:"A1",barcode:"7891234567890",costPrice:"2"};
 const item={description:"Água 500ml",code:"A1",barcode:"7891234567890",quantity:"1",unitCost:"2",ncm:"",cfop:"",unit:"UN"};
 assert.equal(matchInvoiceProduct(item,[p]),"p1");
 assert.equal(matchInvoiceProduct({...item,barcode:"7891234567891"},[p]),"");
 assert.equal(matchInvoiceProduct(item,[p,{...p,id:"p2"}]),"");
 assert.equal(matchInvoiceProduct({...item,barcode:"SEM GTIN"},[p]),"p1");
 assert.equal(normalizeInvoiceDecimal("1.0000"),"1");
 assert.equal(normalizeInvoiceDecimal("1.23450"),"1.2345");
});

test("CNPJ accepts all 14 digits including when pasted with punctuation", () => {
 const { formatSupplierCnpj, onlyDigits } = mod.exports;
 const digits = "12345678000123";
 assert.equal(formatSupplierCnpj(digits), "12.345.678/0001-23");
 assert.equal(formatSupplierCnpj("12.345.678/0001-23"), "12.345.678/0001-23");
 assert.equal(onlyDigits(formatSupplierCnpj(digits)), digits);
 assert.equal(formatSupplierCnpj("12345678"), "12.345.678");
 assert.equal(formatSupplierCnpj("123456789"), "12.345.678/9");
 assert.equal(formatSupplierCnpj("1234567800012345"), "12.345.678/0001-23");
});
