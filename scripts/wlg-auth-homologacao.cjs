// Disposable Preview-only integration probe. Never print or return the token.
const fs=require("node:fs"),path=require("node:path"),ts=require("typescript");
async function main(){
 if(process.env.VERCEL_ENV!=="preview"||process.env.VERCEL_GIT_COMMIT_REF!=="test/wlg-auth-homologacao"){
  throw Error("WLG_TEST_WRONG_ENV");
 }
 const mod={exports:{}};
 const source=fs.readFileSync(path.join(__dirname,"../lib/wlg-fiscal-client.ts"),"utf8");
 new Function("exports","module",ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(mod.exports,mod);
 await mod.exports.createWlgHomologationClient().authenticate();
 console.log("[WLG HOMOLOGACAO] AUTH_OK: token recebido e validado pelo adaptador; nenhum documento emitido.");
}
main().catch(e=>{const code=typeof e?.message==="string"&&["WLG_TEST_WRONG_ENV","WLG_HOMOLOGATION_BLOCKED","WLG_AUTH_FAILED","WLG_AUTH_INVALID"].includes(e.message)?e.message:"WLG_TEST_TRANSPORT_ERROR";console.error("[WLG HOMOLOGACAO] "+code);process.exitCode=1;});
