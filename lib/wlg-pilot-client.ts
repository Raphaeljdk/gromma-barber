import { createWlgHomologationClient } from "./wlg-fiscal-client";
import type { FiscalDraft } from "./wlg-fiscal-config";

export const PILOT_KIND = "wlg-pilot-issuer-v1";
export const CERT_KIND = "wlg-pilot-certificate-v1";
export const TEST_KIND = "wlg-pilot-nfse-v1";
const ORIGIN = "https://fiscal.wlgsistemas.com.br/api/v1";
type Obj = Record<string, unknown>;
export function digits(value: string) { return value.replace(/[.\s\/-]/g, "").toUpperCase(); }
export function validCnpj(n: string) {
  if (!/^[A-Z0-9]{12}\d{2}$/.test(n) || /^(\d)\1{13}$/.test(n)) return false;
  const check = (s: string) => {let sum=0, weight=2; for(let i=s.length-1;i>=0;i--){sum+=(s.charCodeAt(i)-48)*weight;weight=weight===9?2:weight+1;} const r=sum%11;return r<2?0:11-r;};
  const first=check(n.slice(0,12));return n.slice(-2)===String(first)+String(check(n.slice(0,12)+first));
}
export function pilotAllowed(shop: string, unit: string, cnpj: string, env: NodeJS.ProcessEnv=process.env) {
  return env.VERCEL_ENV==="preview" && env.WLG_HOMOLOGATION_ENABLED==="true" &&
    !!env.WLG_CLIENT_ID?.trim() && !!env.WLG_CLIENT_SECRET?.trim() &&
    !!shop && !!unit && validCnpj(cnpj) && env.WLG_PILOT_SHOP_ID===shop &&
    env.WLG_PILOT_UNIT_ID===unit && env.WLG_PILOT_CNPJ===cnpj;
}
export function uuid(v: unknown): v is string {return typeof v==="string"&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v);}
export function parseRecord(raw?: string|null): Obj {try{const x=JSON.parse(raw??"{}");return x&&typeof x==="object"&&!Array.isArray(x)?x:{};}catch{return {};}}
function required(form: FormData,key:string,max:number){const x=form.get(key);if(typeof x!=="string"||!x.trim()||x.length>max||/[\x00-\x1f<>]/.test(x))throw Error("INVALID");return x.trim();}
export function issuerPayload(draft:FiscalDraft, form:FormData) {
  if(!validCnpj(draft.cnpj))throw Error("INVALID");
  const crt=Number(required(form,"crt",1));
  const allowed=draft.regime==="MEI"?[4]:draft.regime==="SIMPLES"?[1,2]:[3];
  if(!allowed.includes(crt))throw Error("INVALID");
  const email=required(form,"email",150), telefone=required(form,"phone",30).replace(/\D/g,"");
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||! /^\d{10,11}$/.test(telefone))throw Error("INVALID");
  const complement=form.get("complement"); if(typeof complement!=="string"||complement.length>100||/[\x00-\x1f<>]/.test(complement))throw Error("INVALID");
  if(draft.wantsNfce&&(!draft.stateRegistration||! /^\d+$/.test(draft.stateRegistration.replace(/[.\- ]/g,""))))throw Error("INVALID");
  return {cnpj:draft.cnpj,razaoSocial:draft.legalName,nomeFantasia:required(form,"tradeName",150),email,telefone,crt,
    inscricaoEstadual:draft.stateRegistration.replace(/[.\- ]/g,"")||undefined,inscricaoMunicipal:draft.municipalRegistration||undefined,
    endereco:{logradouro:draft.street,numero:draft.number,complemento:complement.trim()||undefined,bairro:draft.district,codigoIbgeMunicipio:draft.municipalityCode,cep:draft.zip}};
}
export function nfseTestPayload(draft:FiscalDraft,form:FormData) {
  if(!draft.wantsNfse||! /^\d{6}$/.test(draft.serviceCode)|| (draft.nbs&&! /^\d{9}$/.test(draft.nbs)))throw Error("INVALID");
  const opcaoSimplesNacional=draft.regime==="MEI"?2:draft.regime==="SIMPLES"?3:1;
  const reg=Number(required(form,"regimeEspecial",1));
  if(![0,1,2,3,4,5,6,9].includes(reg))throw Error("INVALID");
  const ap=opcaoSimplesNacional===3?Number(required(form,"apuracao",1)):undefined;
  if(ap!==undefined&&![1,2,3].includes(ap))throw Error("INVALID");
  const s=required(form,"serie",5); if(!/^\d{1,5}$/.test(s)||Number(s)<1)throw Error("INVALID");
  const val=required(form,"amount",12).replace(",",".");
  if(!/^\d{1,6}(?:\.\d{1,2})?$/.test(val)||Number(val)<=0)throw Error("INVALID");
  const rate=form.get("issRate");let aliquotaIss:number|undefined;
  if(typeof rate==="string"&&rate.trim()){const v=rate.replace(",",".");if(!/^\d{1,2}(?:\.\d{1,4})?$/.test(v)||Number(v)>100)throw Error("INVALID");aliquotaIss=Number(v);}
  return {config:{opcaoSimplesNacional,regimeApuracaoSimplesNacional:ap,regimeEspecialTributacao:reg,tipoAmbiente:2,serieDps:Number(s),proximoNumeroDps:1},
    service:{tomadorNaoIdentificado:true,servico:{codigoTributacaoNacional:draft.serviceCode,codigoNbs:draft.nbs||undefined,codigoMunicipioPrestacao:draft.municipalityCode,descricao:"TESTE DE HOMOLOGACAO - SEM VALIDADE FISCAL",valor:Number(val),aliquotaIss,issRetido:false}}};
}
export function certificateForm(form:FormData) {
  const file=form.get("certificate"),password=form.get("certificatePassword");
  if(!file||typeof file==="string"||! /\.pfx$/i.test(file.name)||file.size<1||file.size>600000||typeof password!=="string"||!password||password.length>256)throw Error("INVALID");
  const body=new FormData();body.set("arquivo",file,"certificado.pfx");body.set("senha",password);return body;
}
export function createPilotClient(shop:string,unit:string,cnpj:string,env:NodeJS.ProcessEnv=process.env,transport:typeof fetch=fetch) {
  if(!pilotAllowed(shop,unit,cnpj,env))throw Error("BLOCKED");
  const auth=createWlgHomologationClient(env,transport);
  let token:string|undefined;
  async function call(path:string,method="GET",body?:Obj|FormData):Promise<Obj>{
    token??=await auth.authenticate();
    const headers:Record<string,string>={Authorization:"Bearer "+token,Accept:"application/json"};
    if(body&&!(body instanceof FormData))headers["Content-Type"]="application/json";
    const r=await transport(ORIGIN+path,{method,headers,body:body instanceof FormData?body:body?JSON.stringify(body):undefined,redirect:"error",cache:"no-store",signal:AbortSignal.timeout(15000)});
    if(!r.ok)throw Error("WLG_HTTP_"+r.status);
    const x:unknown=await r.json();if(!x||typeof x!=="object"||Array.isArray(x))throw Error("WLG_RESPONSE");return x as Obj;
  }
  const id=(v:string)=>{if(!uuid(v))throw Error("INVALID_ID");return v;};
  async function company(v:string){const x=await call("/empresas/"+id(v));if(x.empresaId!==v||typeof x.cnpj!=="string"||digits(x.cnpj)!==cnpj)throw Error("ISSUER_MISMATCH");return x;}
  async function certificate(v:string){await company(v);const x=await call("/empresas/"+id(v)+"/certificado");if(x.empresaId!==v)throw Error("ISSUER_MISMATCH");return {cadastrado:x.cadastrado===true,vencido:x.vencido!==false,validadeFim:typeof x.validadeFim==="string"?x.validadeFim:null};}
  return {
    async register(payload:ReturnType<typeof issuerPayload>){if(payload.cnpj!==cnpj)throw Error("ISSUER_MISMATCH");const x=await call("/empresas","POST",payload);if(!uuid(x.empresaId)||typeof x.cnpj!=="string"||digits(x.cnpj)!==cnpj)throw Error("ISSUER_MISMATCH");return x.empresaId;},
    certificate,
    async upload(v:string,body:FormData){const existing=await certificate(v);if(existing.cadastrado)throw Error("CERT_ALREADY_REGISTERED");await call("/empresas/"+id(v)+"/certificado","PUT",body);const x=await certificate(v);if(!x.cadastrado||x.vencido||!x.validadeFim||Date.parse(x.validadeFim)<=Date.now()||!Number.isFinite(Date.parse(x.validadeFim)))throw Error("CERT_NOT_VALID");return x;},
    async emitNfse(v:string,payload:ReturnType<typeof nfseTestPayload>){
      if(env.WLG_PILOT_NFSE_ENABLED!=="true")throw Error("BLOCKED");
      const cert=await certificate(v);if(!cert.cadastrado||cert.vencido||!cert.validadeFim||!(Date.parse(cert.validadeFim)>Date.now()))throw Error("CERT_NOT_VALID");
      const endpoint="/nfse/empresas/"+id(v)+"/configuracao";
      const previous=await call(endpoint);if(previous.empresaId!==v)throw Error("ISSUER_MISMATCH");
      // Never overwrite an existing production configuration or reset an existing DPS sequence.
      if(previous.configurada===false)await call(endpoint,"PUT",{...payload.config,tipoAmbiente:2});
      else if(previous.configurada!==true||previous.tipoAmbiente!==2)throw Error("ENVIRONMENT_BLOCKED");
      const verified=await call(endpoint);
      if(verified.empresaId!==v||verified.configurada!==true||verified.tipoAmbiente!==2||
         verified.opcaoSimplesNacional!==payload.config.opcaoSimplesNacional||
         verified.regimeEspecialTributacao!==payload.config.regimeEspecialTributacao||
         (payload.config.regimeApuracaoSimplesNacional!==undefined&&verified.regimeApuracaoSimplesNacional!==payload.config.regimeApuracaoSimplesNacional))throw Error("ENVIRONMENT_BLOCKED");
      const x=await call("/nfse","POST",{...payload.service,empresaId:v});
      if(x.empresaId!==v||x.tipoAmbiente!==2||!uuid(x.id))throw Error("ENVIRONMENT_UNVERIFIED");
      return x.id;
    },
    async status(v:string,noteId:string){await company(v);const x=await call("/nfse/"+id(noteId));if(x.id!==noteId||x.empresaId!==v||x.tipoAmbiente!==2)throw Error("ENVIRONMENT_UNVERIFIED");
      const str=(v:unknown,max:number)=>typeof v==="string"?v.replace(/[\x00-\x1f]/g," ").slice(0,max):"";
      const status=str(x.situacao,32);if(!["PROCESSANDO","AUTORIZADA","REJEITADA","ERRO","INDETERMINADO","CANCELADA","SUBSTITUIDA"].includes(status))throw Error("WLG_RESPONSE");
      return {status,code:str(x.codigoErro,40),reason:str(x.mensagem,500),key:str(x.chaveAcesso,50),number:str(x.numeroNfse,40)};
    }
  };
}
