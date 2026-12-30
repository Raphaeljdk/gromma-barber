const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),ts=require("typescript");
const m={exports:{}};
new Function("module","exports",ts.transpileModule(fs.readFileSync(path.join(__dirname,"../lib/customer-pdf-import.ts"),"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(m,m.exports);
const {parseCustomerPdfRows,validateImportCustomer,importIdentityKeys}=m.exports;
test("recognizes table and named fields; excludes headers, unknown lines and malformed layouts",()=>{
 const rows=parseCustomerPdfRows(["Relatório de clientes","Nome  Telefone  E-mail","Maria da Silva  (11) 99999-9999  maria@example.org","Nome: Pedro Santos","Telefone: 11988887777","Nascimento: 13/02/1998","Página 2","Total | 2 | -"]);
 assert.equal(rows.length,2);assert.equal(rows[0].email,"maria@example.org");assert.equal(rows[1].birthDate,"1998-02-13");assert.ok(validateImportCustomer(rows[0]));
 assert.equal(validateImportCustomer({...rows[0],cpf:"11111111111"}),null);
 assert.equal(validateImportCustomer({...rows[0],birthDate:"2024-02-30"}),null);
});
test("conservative identity dedup normalizes accents, email and Brazilian country code",()=>{
 const row={name:"João da Silva",phone:"+55 11 99999-9999",email:"JOAO@example.org",cpf:"",birthDate:""};
 assert.deepEqual(importIdentityKeys(row),importIdentityKeys({...row,name:"Joao da  Silva",phone:"11999999999",email:"joao@example.org"}));
 assert.equal(parseCustomerPdfRows(["John Doe | 11999999999 | john@example.org"]).length,1);
});
