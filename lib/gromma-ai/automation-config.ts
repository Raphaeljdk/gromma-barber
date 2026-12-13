export const automationKinds=["confirmation","birthday","delinquency","winback","repurchase"] as const;
export type AutomationKind=typeof automationKinds[number];
export type AutomationConfig={
 templates:Record<AutomationKind,string>;
 birthdayMessage:string;
 sendStartHour:number;
 sendEndHour:number;
 followupDays:number[];
 productRepurchaseDays:Record<string,number>;
};
const obj=(v:unknown):Record<string,unknown>=>v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:{};
export function readAutomationConfig(features:unknown):AutomationConfig{
 const r=obj(obj(features).grommaAiAutomationConfig), t=obj(r.templates);
 return {
  templates:Object.fromEntries(automationKinds.map(k=>[k,typeof t[k]==="string"&&/^[a-z0-9_]{1,100}$/.test(t[k] as string)?t[k]:""])) as AutomationConfig["templates"],
  sendStartHour:typeof r.sendStartHour==="number"&&Number.isInteger(r.sendStartHour)&&r.sendStartHour>=0&&r.sendStartHour<24?r.sendStartHour:9,
  sendEndHour:typeof r.sendEndHour==="number"&&Number.isInteger(r.sendEndHour)&&r.sendEndHour>=1&&r.sendEndHour<=24?r.sendEndHour:18,
  birthdayMessage:typeof r.birthdayMessage==="string"?r.birthdayMessage.slice(0,250):"",
  followupDays:Array.isArray(r.followupDays)?[...new Set(r.followupDays.filter((x):x is number=>Number.isSafeInteger(x)&&x>=1&&x<=365))].sort((a,b)=>a-b).slice(0,6):[30,60,90],
  productRepurchaseDays:Object.fromEntries(Object.entries(obj(r.productRepurchaseDays)).filter(([id,v])=>id.length<=100&&typeof v==="number"&&Number.isSafeInteger(v)&&v>=1&&v<=3650)) as Record<string,number>
 };
}

export function inSendWindow(date:Date,zone:string,start:number,end:number){
 const hour=Number(new Intl.DateTimeFormat("en-US",{timeZone:zone,hour:"2-digit",hourCycle:"h23"}).format(date));
 return start<end&&hour>=start&&hour<end;
}
