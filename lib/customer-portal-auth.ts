import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { cookies, headers } from "next/headers";
import { prisma } from "@/lib/prisma";
import { validCpf } from "@/lib/totem-booking-model";
import { isValidCnpj } from "@/lib/unit-operations-policy";
import { phoneDigits } from "@/lib/totem-config";
const derive = promisify(scrypt);
const COOKIE = "gromma_end_customer";
const AGE = 30 * 86400;
export const hash = (v:string) => createHash("sha256").update(v).digest("hex");
export const clean = (v:unknown,n=120) => typeof v==="string"?v.trim().slice(0,n):"";
export const normalizeEmail=(v:unknown)=>clean(v,180).toLowerCase();
export function validRegistration(data:{name:string;email:string;phone:string;document:string;password:string;birthDate:string}){
 const doc=data.document, cpf=doc.length===11;
 return data.name.length>=3&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)&&/^\d{10,11}$/.test(data.phone)&&
 (cpf?validCpf(doc):isValidCnpj(doc))&&data.password.length>=10&&data.password.length<=128&&
 (!data.birthDate||cpf&&/^\d{4}-\d{2}-\d{2}$/.test(data.birthDate)&&Number.isFinite(Date.parse(data.birthDate))&&new Date(data.birthDate).toISOString().slice(0,10)===data.birthDate&&data.birthDate<=new Date().toISOString().slice(0,10));
}
export async function passwordHash(password:string){
 const salt=randomBytes(24).toString("hex");
 return salt+":"+(await derive(password,salt,64) as Buffer).toString("hex");
}
export async function verifyPassword(password:string,stored?:string){
 if(password.length>128||password.length<1)return false;
 const [salt,expected]=stored?.split(":")??["0".repeat(48),"0".repeat(128)];
 if(!/^[a-f0-9]{48}$/.test(salt??"")||!/^[a-f0-9]{128}$/.test(expected??""))return false;
 const actual=await derive(password,salt,64) as Buffer;
 return timingSafeEqual(actual,Buffer.from(expected,"hex"))&&Boolean(stored);
}
export async function shopFor(slug:string){
 const value=clean(slug,100);
 if(!/^[a-zA-Z0-9_-]+$/.test(value))return null;
 return prisma.barberShop.findFirst({where:{OR:[{slug:value.toLowerCase()},{tenantCode:value.toUpperCase()}],status:"APPROVED",accessReleased:true},
 select:{id:true,slug:true,tenantCode:true,tradeName:true,enabledFeatures:true}});
}
export type PortalShop=NonNullable<Awaited<ReturnType<typeof shopFor>>>;
export const portalPath=(shop:PortalShop)=>"/barbearia/"+encodeURIComponent(shop.slug||shop.tenantCode!)+"/cliente";
export async function portalAccount(shop:PortalShop){
 const token=(await cookies()).get(COOKIE)?.value;
 if(!token||!/^[a-f0-9]{64}$/.test(token))return null;
 return prisma.customerPortalAccount.findFirst({where:{barberShopId:shop.id,sessionHash:hash(token),sessionExpiry:{gt:new Date()},customer:{barberShopId:shop.id,active:true}},select:{id:true,customerId:true,email:true,phone:true,document:true,customer:{select:{name:true,birthDate:true}}}});
}
export async function startSession(shop:PortalShop,id:string){
 const token=randomBytes(32).toString("hex"),sessionExpiry=new Date(Date.now()+AGE*1000);
 const changed=await prisma.customerPortalAccount.updateMany({where:{id,barberShopId:shop.id,customer:{barberShopId:shop.id,active:true}},data:{sessionHash:hash(token),sessionExpiry}});
 if(changed.count!==1)throw Error("Acesso indisponível.");
 (await cookies()).set(COOKIE,token,{path:portalPath(shop),httpOnly:true,sameSite:"lax",secure:process.env.NODE_ENV==="production",maxAge:AGE});
}
export async function endSession(shop:PortalShop){
 const token=(await cookies()).get(COOKIE)?.value;
 if(token)await prisma.customerPortalAccount.updateMany({where:{barberShopId:shop.id,sessionHash:hash(token)},data:{sessionHash:null,sessionExpiry:null}});
 (await cookies()).set(COOKIE,"",{path:portalPath(shop),httpOnly:true,sameSite:"lax",secure:process.env.NODE_ENV==="production",maxAge:0});
}
export async function limitPortal(shop:PortalShop,email:string,action:string){
 const h=await headers(),ip=h.get("x-vercel-forwarded-for")||h.get("x-forwarded-for")||"unknown";
 const actor="portal:"+hash(email),client="portal-ip:"+hash(ip.split(",")[0].trim()),since=new Date(Date.now()-15*60000);
 await prisma.$transaction(async tx=>{
 const [account,origin]=await Promise.all([tx.adminAuditLog.count({where:{barberShopId:shop.id,adminEmail:actor,action,createdAt:{gte:since}}}),tx.adminAuditLog.count({where:{barberShopId:shop.id,adminEmail:client,action,createdAt:{gte:since}}})]);
 if(account>=8||origin>=40)throw Error("Muitas tentativas. Tente novamente mais tarde.");
 await tx.adminAuditLog.createMany({data:[{barberShopId:shop.id,adminEmail:actor,action,details:{}},{barberShopId:shop.id,adminEmail:client,action,details:{}}]});
 },{isolationLevel:"Serializable"});
}
export function registrationData(form:FormData){
 return {name:clean(form.get("name")),email:normalizeEmail(form.get("email")),phone:phoneDigits(clean(form.get("phone"),30)),document:clean(form.get("document"),30).replace(/\D/g,""),password:String(form.get("password")??""),birthDate:clean(form.get("birthDate"),10)};
}
export async function registerPortal(shop:PortalShop,form:FormData){
 const data=registrationData(form);
 if(!validRegistration(data)||data.password!==String(form.get("confirmPassword")??""))throw Error("Confira os dados e a confirmação da senha.");
 await limitPortal(shop,data.email,"PORTAL_REGISTER_ATTEMPT");
 const encrypted=await passwordHash(data.password);
 const id=await prisma.$transaction(async tx=>{
 // No identity takeover: never attach historical client records on unverified claims.
 const existing=await tx.$queryRaw<{id:string}[]>`SELECT id FROM "Customer" WHERE "barberShopId"=${shop.id} AND (lower(coalesce(email,''))=${data.email} OR regexp_replace(coalesce(phone,''),'[^0-9]','','g') IN (${data.phone},${"55"+data.phone}) OR regexp_replace(coalesce(whatsapp,''),'[^0-9]','','g') IN (${data.phone},${"55"+data.phone}) OR regexp_replace(coalesce(cpf,''),'[^0-9]','','g')=${data.document}) LIMIT 1`;
 if(existing.length)throw Error("Não foi possível criar a conta. Se já tem cadastro, procure a recepção para liberar o acesso.");
 const customer=await tx.customer.create({data:{barberShopId:shop.id,name:data.name,email:data.email,phone:data.phone,whatsapp:data.phone,cpf:data.document.length===11?data.document:null,birthDate:data.birthDate?new Date(data.birthDate+"T12:00:00Z"):null},select:{id:true}});
 const account=await tx.customerPortalAccount.create({data:{barberShopId:shop.id,customerId:customer.id,email:data.email,phone:data.phone,document:data.document,passwordHash:encrypted},select:{id:true}});
 return account.id;
 },{isolationLevel:"Serializable"});
 await startSession(shop,id);
}
export async function loginPortal(shop:PortalShop,form:FormData){
 const email=normalizeEmail(form.get("email")),password=String(form.get("password")??"");
 await limitPortal(shop,email,"PORTAL_LOGIN_ATTEMPT");
 const account=await prisma.customerPortalAccount.findFirst({where:{barberShopId:shop.id,email,customer:{barberShopId:shop.id,active:true}},select:{id:true,passwordHash:true}});
 if(!(await verifyPassword(password,account?.passwordHash))||!account)throw Error("E-mail ou senha inválidos.");
 await startSession(shop,account.id);
}
