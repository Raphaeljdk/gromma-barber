"use server";

import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";

export async function createShop(_: string, form: FormData) {
  const admin = await requireAdmin();
  const read = (name:string) => String(form.get(name) ?? "").trim();
  const digits = (name:string) => read(name).replace(/\D/g,"");
  const tradeName=read("tradeName"), ownerName=read("ownerName"), email=read("email").toLowerCase();
  const document=digits("document"), phone=digits("phone"), whatsapp=digits("whatsapp");
  const city=read("city"), state=read("state").toUpperCase(), requestedPlan=read("plan");
  const address=read("address"), legalName=read("legalName");
  if ([tradeName,ownerName,city].some(field=>field.length<2||field.length>120)
    || address.length>250 || legalName.length>180 || email.length>254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    || !["ESSENTIAL","PRO"].includes(requestedPlan)
    || !"AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" ").includes(state))
    return "Confira os dados da empresa, o e-mail, o plano e a UF.";
  if(![11,14].includes(document.length)||/^(\d)\1+$/.test(document))return "Confira o CPF ou CNPJ.";
  if(!/^(55)?\d{10,11}$/.test(phone)||(whatsapp&&!/^(55)?\d{10,11}$/.test(whatsapp)))return "Confira os telefones com DDD.";
  const plan = requestedPlan==="PRO"?"PRO" as const:"ESSENTIAL" as const;
  let id:string;
  try {
    id=await prisma.$transaction(async tx=>{
      const shop=await tx.barberShop.create({data:{
        tradeName,ownerName,document,email,phone,city,state,requestedPlan:plan,
        whatsapp:whatsapp||null,address:address||null,legalName:legalName||null,status:"PENDING",accessReleased:false
      },select:{id:true}});
      await tx.adminAuditLog.create({data:{barberShopId:shop.id,action:"ADMIN_CREATED_SHOP",adminEmail:admin.email,details:{plan}}});
      return shop.id;
    });
  } catch(error) {
    if ((error as {code?:string})?.code==="P2002")return "Este documento já está cadastrado. Consulte a lista de barbearias.";
    return "Não foi possível concluir o cadastro. Tente novamente.";
  }
  revalidatePath("/admin/barbearias");
  redirect("/admin/barbearias/"+id+"?criada=1");
}