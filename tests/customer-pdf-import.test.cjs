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
test("imports Excel-style 13-column tables with blank fields and bad optional data, without making up values",()=>{
 const {parseCustomerTable}=m.exports;
 const head=["ID","Nome","CPF","Email","Telefone","Logradouro","Bairro","Número","UF","Cidade","Data de nascimento","Data de cadastro","Data útima visita"];
 const input=[head,["10001","Pessoa Exemplo","N/A","pessoa@example.invalid","11912345678","Rua de Teste","Bairro Exemplo",42,"SP","Cidade Exemplo","17/02/2000","01/01/2026","N/A"],["10002","Pessoa Dois - COMPLETE O CADASTRO IMEDIATAMENTE","11111111111","outro@example.invalid","123","",null,"","","","01/01/0001","",""]];
 const out=parseCustomerTable(input);
 assert.equal(out.rows.length,2);assert.equal(out.rows[0].birthDate,"2000-02-17");assert.match(out.rows[0].address,/42/);
 assert.equal(out.rows[1].name,"Pessoa Dois");assert.equal(out.rows[1].cpf,"");assert.equal(out.rows[1].birthDate,"");assert.equal(out.invalidFields,3);
 assert.ok(out.rows.every(validateImportCustomer));
});
test("recognizes overlapping PDF columns by x coordinate and does not infer unreadable dates",()=>{
 const {parsePositionedCustomerPdf}=m.exports;
 const cell=(x,y,text)=>({x,y,text,width:70});
 const p=[[cell(53,777,"ID"),cell(104,777,"Nome"),cell(156,777,"CPF"),cell(208,777,"Email"),cell(259,777,"Telefone"),cell(311,777,"Logradouro"),cell(362,777,"Bairro"),cell(414,777,"Número"),cell(466,777,"UF"),cell(61,762,"1234567"),cell(104,762,"Pessoa Exemplo Longo"),cell(208,762,"pessoa@example.invalid"),cell(259,762,"11912345678"),cell(439,762,"123")],[cell(53,777,"Cidade"),cell(104,777,"Data de nascimento"),cell(156,777,"Data de cadastro"),cell(107,762,"########")]];
 const out=parsePositionedCustomerPdf(p);assert.equal(out.rows.length,1);assert.equal(out.rows[0].email,"pessoa@example.invalid");assert.equal(out.rows[0].birthDate,"");assert.equal(out.rows[0].address,"123");
});
test("real synthetic XLS and XLSX files, plus CSV and large imports",()=>{
 const XLSX=require("@e965/xlsx");const {parseCustomerTable}=m.exports;
 const matrix=[["ID","Nome","Telefone","Email"],...Array.from({length:1697},(_,i)=>[String(i+1),"Pessoa Exemplo "+i,"11912345678","cliente"+i+"@example.invalid"])];
 const book=XLSX.utils.book_new();XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet(matrix),"Clientes");
 for(const bookType of ["xls","xlsx"]){const bytes=XLSX.write(book,{bookType,type:"buffer"});const read=XLSX.read(bytes,{type:"buffer",raw:true,cellDates:true});const rows=parseCustomerTable(XLSX.utils.sheet_to_json(read.Sheets[read.SheetNames[0]],{header:1,raw:true,defval:""}));assert.equal(rows.rows.length,1697);}
 const csv=XLSX.read("ID;Nome;Email;Telefone\n1;Pessoa Exemplo;pessoa@example.invalid;11912345678",{type:"string",raw:true});assert.equal(parseCustomerTable(XLSX.utils.sheet_to_json(csv.Sheets[csv.SheetNames[0]],{header:1,raw:true,defval:""})).rows.length,1);
 assert.equal(importIdentityKeys({name:"Pessoa Um",phone:"11912345678",cpf:"",email:"",birthDate:""}).some(k=>importIdentityKeys({name:"Pessoa Dois",phone:"11912345678",cpf:"",email:"",birthDate:""}).includes(k)),false);
});
test("customer directory is company-wide and does not silently truncate imported customers at 1000",()=>{
 const page=fs.readFileSync(path.join(__dirname,"../app/erp/[tenant]/page.tsx"),"utf8");
 const directory=page.slice(page.indexOf("needsCustomerDirectory\n      ? prisma.customer.findMany"),page.indexOf("needsAgendaCount ? prisma.appointment.count"));
 assert.match(directory,/barberShopId: shop.id, active: true/);
 assert.doesNotMatch(directory,/take: 1000|unitId:/);
});
