"use server";
import { prisma } from "@/lib/prisma";
import { requireTenantAccess } from "@/lib/tenant-auth";
import { serproCpfAvailable, validateCpfBirth, querySerproCpf } from "@/lib/serpro-cpf";

type Result={ok:true;name:string;status:string|null}|{ok:false;message:string};
export async function lookupCustomerCpf(tenantCode:string,cpf:string,birthDate:string,confirmed:boolean):Promise<Result>{
 const failure=(message:string):Result=>({ok:false,message});
 if(typeof tenantCode!=="string"||tenantCode.length>100||typeof cpf!=="string"||cpf.length>14||typeof birthDate!=="string"||birthDate.length!==10||confirmed!==true)return failure("Informe CPF, nascimento e confirme a finalidade do cadastro.");
 const tenant=tenantCode.trim().toUpperCase();
 const actor=await requireTenantAccess(tenant);
 if(actor.type!=="TENANT"||actor.role!=="OWNER")return failure("Consulta restrita ao proprietário.");
 if(!serproCpfAvailable(tenant))return failure("Consulta oficial ainda não habilitada para esta empresa.");
 const input=validateCpfBirth(cpf,birthDate);if(!input)return failure("Confira o CPF e a data de nascimento.");
 const shop=await prisma.barberShop.findUnique({where:{tenantCode:tenant},select:{id:true,status:true,accessReleased:true}});
 if(!shop||shop.id!==actor.barberShopId||shop.status!=="APPROVED"||!shop.accessReleased)return failure("Consulta indisponível.");
 try{
  // Persist only a daily usage counter, never CPF, date of birth or provider response.
  const day=new Date().toISOString().slice(0,10);
  const allowed=await prisma.$transaction(async tx=>{
   if(!(await tx.shopUser.findFirst({where:{id:actor.userId,barberShopId:shop.id,role:"OWNER",active:true},select:{id:true}})))return false;
   const key={shop:shop.id,kind:"serpro-cpf-usage-v1",subject:day};
   const current=await tx.centralItem.findUnique({where:{shop_kind_subject:key},select:{data:true}});
   const count=current?Number(current.data):0;
   if(!Number.isInteger(count)||count<0||count>=20)return false;
   await tx.centralItem.upsert({where:{shop_kind_subject:key},create:{...key,actor:actor.email,data:String(count+1)},update:{data:String(count+1),actor:actor.email}});
   await tx.adminAuditLog.create({data:{barberShopId:shop.id,adminEmail:actor.email,action:"SERPRO_CPF_LOOKUP_ATTEMPT",details:{purpose:"customer-registration"}}});
   return true;
  },{isolationLevel:"Serializable"});
  if(!allowed)return failure("Limite diário de consultas atingido ou permissão inválida.");
  const data=await querySerproCpf(input);
  return {ok:true,...data};
 }catch{return failure("Não foi possível consultar o cadastro oficial. Confira os dados ou tente novamente mais tarde.");}
}
