// Server-only configuration. No provider secrets or configuration are exposed to the browser.
type UnitConfig={tenant:string;unitId:string;merchantCnpj:string;payments:boolean;fiscal:boolean};
type Config={origin:string;token:string;checkoutOrigin:string;units:UnitConfig[]};
function httpsOrigin(raw:string|undefined){try{const u=new URL(raw??"");return u.protocol==="https:"&&!u.username&&!u.password&&u.pathname==="/"&&!u.search&&!u.hash?u.origin:"";}catch{return "";}}
export function clubIntegrationConfig():Config|null{
 const origin=httpsOrigin(process.env.CLUB_INTEGRATION_BRIDGE_ORIGIN),checkoutOrigin=httpsOrigin(process.env.CLUB_CHECKOUT_ORIGIN),token=process.env.CLUB_INTEGRATION_BRIDGE_TOKEN??"";
 if(!origin||token.length<32)return null;
 try{
  const data:unknown=JSON.parse(process.env.CLUB_INTEGRATION_UNITS??"[]");
  if(!Array.isArray(data)||data.length>100)return null;
  const units:UnitConfig[]=[];
  for(const x of data){if(!x||typeof x!=="object"||typeof x.tenant!=="string"||!/^[A-Z0-9-]{4,80}$/.test(x.tenant)||typeof x.unitId!=="string"||!/^[A-Za-z0-9_-]{1,100}$/.test(x.unitId)||typeof x.merchantCnpj!=="string"||!/^\d{14}$/.test(x.merchantCnpj)||units.some(v=>v.tenant===x.tenant&&v.unitId===x.unitId))return null;
   units.push({tenant:x.tenant,unitId:x.unitId,merchantCnpj:x.merchantCnpj,payments:x.payments===true&&!!checkoutOrigin,fiscal:x.fiscal===true});
  }
  return {origin,token,checkoutOrigin,units};
 }catch{return null;}
}
export function clubIntegrationUnit(tenant:string,unitId:string|null,kind:"payments"|"fiscal"){
 const config=clubIntegrationConfig(),unit=config?.units.find(u=>u.tenant===tenant.toUpperCase()&&u.unitId===unitId&&u[kind]);
 return config&&unit?{config,unit}:null;
}
export function safeCheckoutUrl(value:unknown,origin:string){
 if(typeof value!=="string"||value.length>2048)return null;
 try{const u=new URL(value);return u.protocol==="https:"&&u.origin===origin&&!u.username&&!u.password?u.toString():null;}catch{return null;}
}
