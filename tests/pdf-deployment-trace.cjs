const assert=require("node:assert/strict");
const fs=require("node:fs");
for(const route of ["[tenant]","[tenant]/[module]"]){
 const manifest=JSON.parse(fs.readFileSync(".next/server/app/erp/"+route+"/page.js.nft.json","utf8"));
 for(const resource of ["legacy/build/pdf.mjs","legacy/build/pdf.worker.mjs","package.json","cmaps/","standard_fonts/"]){
  assert.ok(manifest.files.some(p=>p.includes("/pdfjs-dist/"+resource)),route+" missing PDF.js resource "+resource);
 }
 console.log("PDF.js serverless resources verified:",route);
}
