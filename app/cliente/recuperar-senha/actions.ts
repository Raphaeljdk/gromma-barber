"use server";
import { headers } from "next/headers";
import { scrypt } from "node:crypto";
import { promisify } from "node:util";
import type { Prisma } from "@prisma/client";
import { getTenantSession } from "@/lib/tenant-auth";
import { getAdminSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { resetSecret,recoveryChannels,mobileDestination,parseRecoveryIdentity,parseResetPassword,digest,newChallenge,newCode,
  RESET_KIND,RESET_RATE_KIND,RESET_ATTEMPTS,parseResetRecord,permitRequest,makeResetRecord,validProof,sendRecoveryCode,
  type RecoveryState,type RecoveryChannel } from "@/lib/password-recovery";
const derive=promisify(scrypt);
const generic="Se os dados corresponderem ao cadastro e o canal estiver disponível, você receberá um código. Confira seu e-mail ou SMS.";
const invalid="Código inválido, expirado ou já utilizado. Confira os dados ou solicite outro código.";
const rateShop="__gromma_platform_recovery__";
async function resetLock(tx:Prisma.TransactionClient){
  await tx.$queryRaw`SELECT 1 FROM (SELECT pg_advisory_xact_lock(73129041,2)) AS reset_lock`;
}
async function rate(tx:Prisma.TransactionClient,subject:string,limit:number,windowMs:number,now:number){
  const key={shop:rateShop,kind:RESET_RATE_KIND,subject};
  const previous=await tx.centralItem.findUnique({where:{shop_kind_subject:key},select:{data:true}});
  let old:{start?:number;count?:number}={};
  try{old=JSON.parse(previous?.data||"{}")||{};}catch{}
  const same=typeof old.start==="number"&&typeof old.count==="number"&&now-old.start<windowMs&&now>=old.start;
  if(same&&old.count!>=limit)return false;
  const data=JSON.stringify({start:same?old.start:now,count:same?old.count!+1:1});
  await tx.centralItem.upsert({where:{shop_kind_subject:key},create:{...key,data,actor:"password-recovery"},update:{data}});
  return true;
}
async function account(tx:Prisma.TransactionClient,identity:{email:string;document:string}){
  const users=await tx.shopUser.findMany({where:{email:{equals:identity.email,mode:"insensitive"},active:true,role:"OWNER",
    barberShop:{document:identity.document,email:{equals:identity.email,mode:"insensitive"},status:"APPROVED",accessReleased:true,isDemo:false}},
    select:{id:true,email:true,barberShopId:true,passwordHash:true,barberShop:{select:{email:true,phone:true,whatsapp:true}}},take:2});
  return users.length===1?users[0]:null;
}
type Owner=NonNullable<Awaited<ReturnType<typeof account>>>;
function contact(owner:Owner,channel:RecoveryChannel){
  // Do not use editable profile phone, public marketing contact, or a destination supplied in the form.
  return channel==="email"?owner.barberShop.email.trim().toLowerCase():
    mobileDestination(owner.barberShop.phone)||mobileDestination(owner.barberShop.whatsapp);
}
function binding(owner:Owner,channel:RecoveryChannel,to:string,secret:string){
  return digest(secret,"binding",owner.barberShopId,owner.id,owner.passwordHash||"",channel,to);
}
function keyFor(owner:Owner){return {shop:owner.barberShopId,kind:RESET_KIND,subject:owner.id};}
export async function recoverPassword(_previous:RecoveryState,form:FormData):Promise<RecoveryState>{
  if(await getAdminSession()||await getTenantSession())return {stage:"request",challenge:"",message:"Saia da conta antes de iniciar a recuperação.",error:true};
  const identity=parseRecoveryIdentity(form);
  const secret=resetSecret();
  const stage=form.get("op")==="verify"?"verify":"request";
  const challenge=stage==="request"?newChallenge():String(form.get("challenge")??"").slice(0,48);
  const result=(message:string,error=false):RecoveryState=>({stage:"verify",challenge,message,error});
  if(!identity||!secret)return stage==="request"?{stage:"request",challenge:"",message:"Recuperação indisponível ou dados inválidos. Confira os campos.",error:true}:result(invalid,true);
  if(stage==="request"){
    if(!recoveryChannels()[identity.channel])return {stage:"request",challenge:"",message:"Este canal de recuperação está indisponível.",error:true};
    try{
      const ip=((await headers()).get("x-vercel-forwarded-for")||"unknown").split(",")[0].trim().slice(0,100);
      const code=newCode();
      const prepared=await prisma.$transaction(async tx=>{
        await resetLock(tx);
        const now=Date.now();
        const permitted=await rate(tx,"ip:"+digest(secret,"ip",ip),10,15*60_000,now);
        if(!permitted||!await rate(tx,"global",100,60*60_000,now))return null;
        const owner=await account(tx,identity);
        if(!owner||!owner.passwordHash)return null;
        const to=contact(owner,identity.channel);
        if(!to)return null;
        const key=keyFor(owner);
        const existing=await tx.centralItem.findUnique({where:{shop_kind_subject:key},select:{data:true}});
        const old=parseResetRecord(existing?.data);
        if(!permitRequest(old,now))return null;
        const record=makeResetRecord(secret,challenge,code,binding(owner,identity.channel,to,secret),old,now);
        const data=JSON.stringify(record);
        await tx.centralItem.upsert({where:{shop_kind_subject:key},create:{...key,data,actor:"password-recovery"},update:{data}});
        return {key,to};
      });
      if(prepared&&await sendRecoveryCode(identity.channel,prepared.to,code,challenge)){
        await prisma.$transaction(async tx=>{
          await resetLock(tx);
          const row=await tx.centralItem.findUnique({where:{shop_kind_subject:prepared.key}});
          const record=parseResetRecord(row?.data);
          if(row&&record?.challenge===challenge)await tx.centralItem.update({where:{id:row.id},data:{data:JSON.stringify({...record,delivered:true})}});
        });
      }
    }catch{ /* never disclose account existence, destination, or provider details */ }
    return result(generic);
  }
  const proof=parseResetPassword(form);
  if(!proof)return result("Informe os seis dígitos e confirme uma nova senha de 10 a 128 caracteres.",true);
  try{
    const reset=await prisma.$transaction(async tx=>{
      await resetLock(tx);
      const owner=await account(tx,identity);
      if(!owner)return false;
      // Serialize with tenant sign-in before modifying password, then re-resolve it.
      await tx.$queryRaw`SELECT id FROM "ShopUser" WHERE id=${owner.id} FOR UPDATE`;
      const current=await account(tx,identity);
      if(!current||current.id!==owner.id||!current.passwordHash)return false;
      const to=contact(current,identity.channel),key=keyFor(current);
      const row=await tx.centralItem.findUnique({where:{shop_kind_subject:key}});
      const record=parseResetRecord(row?.data),now=Date.now();
      if(!row||!record||record.challenge!==proof.challenge||record.expires<=now||record.attempts>=RESET_ATTEMPTS||!record.delivered)return false;
      const valid=validProof(record,secret,binding(current,identity.channel,to,secret),proof.challenge,proof.code,now);
      if(!valid){
        await tx.centralItem.update({where:{id:row.id},data:{data:JSON.stringify({...record,attempts:record.attempts+1})}});
        return false;
      }
      const passwordHash=(await derive(proof.password,"gromma:"+current.email.trim().toLowerCase(),32) as Buffer).toString("hex");
      // Avoid ambiguous login credentials across businesses with the same e-mail.
      const conflict=await tx.shopUser.findFirst({where:{id:{not:current.id},email:{equals:current.email,mode:"insensitive"},active:true,passwordHash},select:{id:true}});
      if(conflict||passwordHash===current.passwordHash)return false;
      await tx.shopUser.update({where:{id:current.id},data:{passwordHash}});
      await tx.tenantDevice.updateMany({where:{userId:current.id,revoked:false},data:{revoked:true}});
      await tx.centralItem.update({where:{id:row.id},data:{data:JSON.stringify({...record,digest:"",binding:"",expires:0,delivered:false})}});
      await tx.adminAuditLog.create({data:{barberShopId:current.barberShopId,action:"OWNER_PASSWORD_RESET",
        adminEmail:current.email,details:{userId:current.id,channel:identity.channel}}});
      return true;
    });
    if(reset)return {stage:"done",challenge:"",message:"Senha redefinida. Entre novamente com a nova senha."};
  }catch{}
  return result(invalid,true);
}
