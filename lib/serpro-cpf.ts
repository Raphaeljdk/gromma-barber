// Server-only adapter. The v3 service requires CPF plus date of birth.
// No lookup is allowed by default, and no credential or raw provider payload is returned.
export function serproCpfAvailable(tenantCode:string, env=process.env) {
 return env.SERPRO_CPF_LOOKUP_ENABLED==="true"&&Boolean(env.SERPRO_CPF_CONSUMER_KEY&&env.SERPRO_CPF_CONSUMER_SECRET)&&
  (env.SERPRO_CPF_ALLOWED_TENANTS??"").split(",").map(s=>s.trim().toUpperCase()).includes(tenantCode.toUpperCase());
}
export function validateCpfBirth(cpfRaw:string,birthDate:string) {
 const cpf=cpfRaw.replace(/[.\- ]/g,"");
 if(!/^\d{11}$/.test(cpf)||/^(\d)\1{10}$/.test(cpf))return null;
 for(const size of [9,10]){
  const sum=cpf.slice(0,size).split("").reduce((n,d,i)=>n+Number(d)*(size+1-i),0);
  const check=(sum*10)%11;
  if(Number(cpf[size])!==(check===10?0:check))return null;
 }
 if(!/^\d{4}-\d{2}-\d{2}$/.test(birthDate))return null;
 const d=new Date(birthDate+"T00:00:00Z");if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==birthDate||d>new Date())return null;
 const [y,m,day]=birthDate.split("-");
 return {cpf,nasc:day+m+y};
}
export async function querySerproCpf(input:{cpf:string;nasc:string},env=process.env,request:typeof fetch=fetch) {
 const key=env.SERPRO_CPF_CONSUMER_KEY,secret=env.SERPRO_CPF_CONSUMER_SECRET;
 if(!key||!secret||env.SERPRO_CPF_LOOKUP_ENABLED!=="true")throw Error("CPF_DISABLED");
 const tokenResponse=await request("https://gateway.apiserpro.serpro.gov.br/token",{method:"POST",headers:{Authorization:"Basic "+Buffer.from(key+":"+secret).toString("base64"),"Content-Type":"application/x-www-form-urlencoded"},body:"grant_type=client_credentials",redirect:"error",cache:"no-store",signal:AbortSignal.timeout(8000)});
 if(!tokenResponse.ok)throw Error("CPF_PROVIDER");
 const token=await tokenResponse.json() as {access_token?:unknown};
 if(typeof token.access_token!=="string"||!token.access_token||/[\r\n]/.test(token.access_token))throw Error("CPF_PROVIDER");
 const response=await request("https://gateway.apiserpro.serpro.gov.br/consulta-cpf-df/v3/cpf/"+input.cpf+"/"+input.nasc,{headers:{Authorization:"Bearer "+token.access_token,Accept:"application/json"},redirect:"error",cache:"no-store",signal:AbortSignal.timeout(8000)});
 if(!response.ok)throw Error("CPF_PROVIDER");
 const data=await response.json() as {ni?:unknown;nome?:unknown;nascimento?:unknown;situacao?:{descricao?:unknown}};
 if(data.ni!==input.cpf||data.nascimento!==input.nasc||typeof data.nome!=="string"||!data.nome.trim()||data.nome.length>120||/[\x00-\x1f<>]/.test(data.nome))throw Error("CPF_PROVIDER");
 const status=typeof data.situacao?.descricao==="string"&&data.situacao.descricao.length<=80&&!/[\x00-\x1f<>]/.test(data.situacao.descricao)?data.situacao.descricao:null;
 return {name:data.nome.trim(),status};
}
