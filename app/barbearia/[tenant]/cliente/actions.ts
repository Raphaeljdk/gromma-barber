"use server";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { shopFor, portalPath, portalAccount, registerPortal, loginPortal, endSession, limitPortal, clean, type PortalShop } from "@/lib/customer-portal-auth";
import { portalSlots, reservePortal, cancelPortal, type BookingInput } from "@/lib/customer-portal-booking";
import type { Prisma } from "@prisma/client";
const safe=(e:unknown)=>e instanceof Error&&e.message.length<=150&&!/prisma|invocation|transaction|constraint|connection|database|unique/i.test(e.message)?e.message:"Não foi possível concluir. Tente novamente ou procure a recepção.";
async function shop(slug:string){const s=await shopFor(slug);if(!s)throw Error("Barbearia indisponível.");return s;}
async function auth(slug:string){const s=await shop(slug),account=await portalAccount(s);if(!account)throw Error("Entre na sua conta para continuar.");return {s,account};}
async function fresh(tx:Prisma.TransactionClient,s:PortalShop){
 const current=await tx.barberShop.findFirst({where:{id:s.id,status:"APPROVED",accessReleased:true},select:{id:true,slug:true,tenantCode:true,tradeName:true,enabledFeatures:true}});
 if(!current)throw Error("Barbearia indisponível.");return current;
}
function normalize(input:BookingInput):BookingInput{return {unitId:clean(input?.unitId,80),barberId:clean(input?.barberId,80),serviceIds:Array.isArray(input?.serviceIds)?input.serviceIds.slice(0,9).map(s=>clean(s,80)):[],day:clean(input?.day,10),time:clean(input?.time,5),appointmentId:clean(input?.appointmentId,100)||undefined};}
export async function createCustomerAccess(slug:string,form:FormData){
 const s=await shop(slug);let error="";
 try{await registerPortal(s,form);}catch(e){error=safe(e);}
 redirect(portalPath(s)+(error?"?cadastro=1&erro="+encodeURIComponent(error):""));
}
export async function loginCustomerAccess(slug:string,form:FormData){
 const s=await shop(slug);let error="";
 try{await loginPortal(s,form);}catch(e){error=safe(e);}
 redirect(portalPath(s)+(error?"?erro="+encodeURIComponent(error):""));
}
export async function logoutCustomerAccess(slug:string){const s=await shop(slug);await endSession(s);redirect(portalPath(s));}
export async function loadCustomerSlots(slug:string,input:BookingInput){
 try{const {s,account}=await auth(slug);await limitPortal(s,account.email,"PORTAL_SLOTS");const result=await portalSlots(prisma,s,account.customerId,normalize(input));return {ok:true as const,times:result.times};}catch(e){return {ok:false as const,error:safe(e)};}
}
export async function bookCustomerAppointment(slug:string,input:BookingInput){
 try{const {s,account}=await auth(slug);await limitPortal(s,account.email,"PORTAL_BOOK");
 const id=await prisma.$transaction(async tx=>reservePortal(tx,await fresh(tx,s),account.customerId,normalize(input)),{isolationLevel:"Serializable",timeout:15000});
 revalidatePath(portalPath(s));if(s.tenantCode)revalidatePath("/erp/"+encodeURIComponent(s.tenantCode)+"/agenda");return {ok:true as const,id};}catch(e){return {ok:false as const,error:safe(e)};}
}
export async function cancelCustomerAppointment(slug:string,id:string){
 try{const {s,account}=await auth(slug);await limitPortal(s,account.email,"PORTAL_CANCEL");
 await prisma.$transaction(async tx=>cancelPortal(tx,await fresh(tx,s),account.customerId,clean(id,100)),{isolationLevel:"Serializable"});
 revalidatePath(portalPath(s));if(s.tenantCode)revalidatePath("/erp/"+encodeURIComponent(s.tenantCode)+"/agenda");return {ok:true as const};}catch(e){return {ok:false as const,error:safe(e)};}
}
