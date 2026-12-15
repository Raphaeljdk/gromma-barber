import type {ErpWorkspace} from "./erp-workspace";
export type UnitHours={openMinute:number;closeMinute:number};
export function readUnitHours(raw:unknown):UnitHours|undefined{
 if(!raw||typeof raw!=="object")return;
 const {openMinute,closeMinute}=raw as UnitHours;
 if(Number.isInteger(openMinute)&&Number.isInteger(closeMinute)&&openMinute>=0&&closeMinute<=1440&&openMinute<closeMinute)return {openMinute,closeMinute};
}
export function unitHours(workspace:Pick<ErpWorkspace,"settings"|"unitPolicies">,unitId:string):UnitHours{
 return readUnitHours(workspace.unitPolicies?.[unitId]?.operatingHours)??readUnitHours({openMinute:workspace.settings.openHour*60,closeMinute:workspace.settings.closeHour*60})??{openMinute:480,closeMinute:1200};
}
export function parseUnitHours(open:string,close:string):UnitHours|undefined{
 const parse=(v:string)=>/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v)?Number(v.slice(0,2))*60+Number(v.slice(3)):v==="24:00"?1440:NaN;
 return readUnitHours({openMinute:parse(open),closeMinute:parse(close)});
}
export function hourLabel(minute:number){return String(Math.floor(minute/60)).padStart(2,"0")+":"+String(minute%60).padStart(2,"0");}
