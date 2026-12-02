export type TotemConfig={token:string;enabled:boolean;name:string;welcome:string;logo:string;accent:string;background:string;text:string;logoPosition?:"left"|"center"|"right";logoSize?:number};
export const color=(v:unknown,fallback:string)=>typeof v==="string"&&/^#[0-9a-fA-F]{6}$/.test(v)?v:fallback;
const obj=(v:unknown):Record<string,unknown>=>v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:{};
export const clean=(v:unknown,max:number)=>typeof v==="string"?v.trim().slice(0,max):"";
export function readTotems(value:unknown):Record<string,TotemConfig>{
 const source=obj(obj(value).totemSettings);
 return Object.fromEntries(Object.entries(source).flatMap(([id,raw])=>{
 const t=obj(raw);if(!/^[A-Za-z0-9_-]{1,80}$/.test(id)||typeof t.token!=="string"||!/^[a-f0-9]{64}$/.test(t.token))return [];
 const logo=typeof t.logo==="string"&&(/^https:\/\//i.test(t.logo)&&t.logo.length<=700||/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(t.logo)&&t.logo.length<=280000)?t.logo:"";
 return [[id,{token:t.token,enabled:t.enabled===true,name:clean(t.name,100),welcome:clean(t.welcome,400),logo,logoPosition:t.logoPosition==="left"||t.logoPosition==="right"?t.logoPosition:"center",logoSize:typeof t.logoSize==="number"&&t.logoSize>=48&&t.logoSize<=200?t.logoSize:100,accent:color(t.accent,"#174858"),background:color(t.background,"#f2f5f7"),text:color(t.text,"#182330")}]];
 }));
}
export function totemRoot(value:unknown,unit:string,c:TotemConfig){return {...obj(value),totemSettings:{...readTotems(value),[unit]:c}};}
export function totemPath(tenant:string,unit:string,token:string){return "/totem/"+[tenant,unit,token].map(encodeURIComponent).join("/");}
export const validTotemToken=(token:string)=>/^[a-f0-9]{64}$/.test(token);
export function validRequestDay(day:string,today:string){return /^\d{4}-\d{2}-\d{2}$/.test(day)&&Number.isFinite(Date.parse(day))&&new Date(day).toISOString().slice(0,10)===day&&day>=today&&Date.parse(day)-Date.parse(today)<=90*86400000;}
export const phoneDigits=(p:string)=>p.replace(/\D/g,"").replace(/^55(?=\d{10,11}$)/,"");
