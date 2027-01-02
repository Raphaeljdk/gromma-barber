import type { Rounding, PlanPolicy, servicePrice, productiveCapacity, planPrice, packagePrice } from "./engine";
export type CostProfile = {
  expenseIds: string[];
  manualCosts: {name:string;category:string;amount:string}[];
  professionals: {id:string;netMinutes:string}[];
  occupancy:string; chairMinutes:string; reservedPercent:string; confirmed:boolean;
};
export type Material = {productId:string;packQuantity:string;packUnit:string;usedQuantity:string;usedUnit:string;waste:string};
export type SheetConfig = {
  preparation:string; cleaning:string; materials:Material[]; noMaterials:boolean;
  laborCost:string; fixedCommission:string; commission:string; commissionBasis:"GROSS"|"AFTER_PREVIOUS";
  tax:string; fee:string; fixedFee:string; otherVariableCost:string; minMargin:string; targetMargin:string;
  volume:string; rounding:Rounding; confirmed:boolean;
};
export type BasketConfig = {
  planId:string; name:string; price:string; additional:string; reserve:string; commission:string; tax:string; fee:string; fixedFee:string;
  minMargin:string; targetMargin:string; volume:string; rounding:Rounding; policy:PlanPolicy; unlimited:boolean;
  items:{serviceId:string;average:string;maximum:string;conservative:string;stress:string;commissionPerUse:string}[];
};
export type ServiceResult=ReturnType<typeof servicePrice>;
export type CapacityResult=ReturnType<typeof productiveCapacity>;
export type PlanResult=ReturnType<typeof planPrice>;
export type PackageResult=ReturnType<typeof packagePrice>;
export type PricingData = {
  unitId:string;period:string;canEdit:boolean;rights:string[];owner:boolean;
  units:{id:string;name:string}[];
  products:{id:string;name:string;sku:string|null;cost:string;salePrice:string;updatedAt:string}[];
  professionals:{id:string;name:string;suggestedMinutes:number|null}[];
  expenses:{id:string;category:string;description:string;amount:string;status:string}[];
  profile:{config:CostProfile;revision:number;capacity:CapacityResult|null;error:string|null}|null;
  services:{id:string;name:string;category:string;duration:number;price:string;updatedAt:string;completed:number;
    sheet:{config:SheetConfig;revision:number;updatedAt:string}|null; result:ServiceResult|null;error:string|null}[];
  plans:{id:string;name:string;price:string;visits:number|null;activeMembers:number;unassignedMembers:number;benefits:{id:string;discount:number;freeQuantity:number}[];unlimited:boolean;superseded:boolean;usage:{sample:number;mean:string;median:string;p90:string;p95:string;byService:{id:string;mean:string}[]}|null;savedConfig:BasketConfig|null;assessment:PlanResult|null;error:string|null}[];
  packages:{id:string;name:string;config:BasketConfig;validityDays:number;approvedAt:string;assessment:PackageResult|null;error:string|null}[];
  alerts:{id:string;name:string;severity:string;reason:string;recommendation:string;fingerprint:string;acknowledged:boolean}[];
  analytics:{weightedMargin:string|null;estimatedResult:string;linkedRevenue:string;unlinkedRevenue:string;categories:{name:string;revenue:string;estimatedResult:string}[];professionals:{name:string;revenue:string;estimatedResult:string}[];mrr:string;historical:{period:string;revenue:string;paidClub:string;expenses:string}[]};
  completedMinutes:string;
  actuals:{closedCommands:number;closedCommandRevenue:string;clubPaidGross:string};
  history:{id:string;kind:string;entityType:string;name:string;actor:string;createdAt:string;inputs:unknown;outputs:unknown}[];
};
export function emptyProfile():CostProfile {return {expenseIds:[],manualCosts:[],professionals:[],occupancy:"",chairMinutes:"",reservedPercent:"",confirmed:false};}
export function emptySheet():SheetConfig {return {preparation:"",cleaning:"",materials:[],noMaterials:false,laborCost:"",fixedCommission:"",commission:"",commissionBasis:"GROSS",tax:"",fee:"",fixedFee:"",otherVariableCost:"",minMargin:"",targetMargin:"",volume:"",rounding:"REAL",confirmed:false};}
export function emptyBasket():BasketConfig {return {planId:"",name:"",price:"",additional:"",reserve:"",commission:"",tax:"",fee:"",fixedFee:"",minMargin:"",targetMargin:"",volume:"",rounding:"REAL",policy:"BALANCED",unlimited:false,items:[]};}
