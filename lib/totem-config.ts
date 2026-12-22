export const totemLayouts = ["gallery","list","featured","split"] as const;
export type TotemLayout = typeof totemLayouts[number];
export function totemLayout(value: unknown): TotemLayout {
 return totemLayouts.find(layout => layout === value) ?? "gallery";
}
export type TotemConfig={layout?:TotemLayout;token:string;enabled:boolean;name:string;welcome:string;logo:string;accent:string;background:string;text:string;logoPosition?:"left"|"center"|"right";logoSize?:number;backgroundMode?:"solid"|"gradient";backgroundEnd?:string;gradientAngle?:number;surface?:string;buttonText?:string};
export const color=(v:unknown,fallback:string)=>typeof v==="string"&&/^#[0-9a-fA-F]{6}$/.test(v)?v:fallback;
export const gradientAngle=(v:unknown)=>typeof v==="number"&&Number.isFinite(v)?Math.max(0,Math.min(360,Math.round(v))):135;
export const backgroundMode=(v:unknown):"solid"|"gradient"=>v==="gradient"?"gradient":"solid";
export function totemAppearance(value:Partial<TotemConfig>){
 const background=color(value.background,"#f2f5f7"),accent=color(value.accent,"#174858"),text=color(value.text,"#182330");
 return {background,accent,text,backgroundMode:backgroundMode(value.backgroundMode),backgroundEnd:color(value.backgroundEnd,background),gradientAngle:gradientAngle(value.gradientAngle),surface:color(value.surface,background),buttonText:color(value.buttonText,"")};
}
export function totemBackground(value:Partial<TotemConfig>){
 const t=totemAppearance(value);return t.backgroundMode==="gradient"?"linear-gradient("+t.gradientAngle+"deg, "+t.background+" 0%, "+t.backgroundEnd+" 100%)":t.background;
}
const obj=(v:unknown):Record<string,unknown>=>v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:{};
export const clean=(v:unknown,max:number)=>typeof v==="string"?v.trim().slice(0,max):"";
export function readTotems(value:unknown):Record<string,TotemConfig>{
 const source=obj(obj(value).totemSettings);
 return Object.fromEntries(Object.entries(source).flatMap(([id,raw])=>{
 const t=obj(raw);if(!/^[A-Za-z0-9_-]{1,80}$/.test(id)||typeof t.token!=="string"||!/^[a-f0-9]{64}$/.test(t.token))return [];
 const logo=typeof t.logo==="string"&&(/^https:\/\//i.test(t.logo)&&t.logo.length<=700||/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(t.logo)&&t.logo.length<=280000)?t.logo:"";
 return [[id,{layout:totemLayout(t.layout),token:t.token,enabled:t.enabled===true,name:clean(t.name,100),welcome:clean(t.welcome,400),logo,logoPosition:t.logoPosition==="left"||t.logoPosition==="right"?t.logoPosition:"center",logoSize:typeof t.logoSize==="number"&&t.logoSize>=48&&t.logoSize<=200?t.logoSize:100,...totemAppearance({accent:color(t.accent,"#174858"),background:color(t.background,"#f2f5f7"),text:color(t.text,"#182330"),backgroundMode:backgroundMode(t.backgroundMode),backgroundEnd:color(t.backgroundEnd,color(t.background,"#f2f5f7")),gradientAngle:gradientAngle(t.gradientAngle),surface:color(t.surface,color(t.background,"#f2f5f7")),buttonText:color(t.buttonText,"")})}]];
 }));
}
export function totemRoot(value:unknown,unit:string,c:TotemConfig){return {...obj(value),totemSettings:{...readTotems(value),[unit]:c}};}
export function totemPath(tenant:string,unit:string,token:string){return "/totem/"+[tenant,unit,token].map(encodeURIComponent).join("/");}
export const validTotemToken=(token:string)=>/^[a-f0-9]{64}$/.test(token);
export function validRequestDay(day:string,today:string){return /^\d{4}-\d{2}-\d{2}$/.test(day)&&Number.isFinite(Date.parse(day))&&new Date(day).toISOString().slice(0,10)===day&&day>=today&&Date.parse(day)-Date.parse(today)<=90*86400000;}
export const phoneDigits=(p:string)=>p.replace(/\D/g,"").replace(/^55(?=\d{10,11}$)/,"");
