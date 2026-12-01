"use server";
import { prisma } from "@/lib/prisma";
import { requireTenantAccess } from "@/lib/tenant-auth";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { parseCountMilli, stockBalanceMilli, calculateStockAdjustment, STOCK_ADJUSTMENT_REASONS } from "@/lib/stock-balance";

export async function applyStockAdjustment(form: FormData) {
  const value = (key: string) => String(form.get(key) ?? "").trim();
  const tenantCode = value("tenantCode").slice(0,80).toUpperCase();
  if (!tenantCode) redirect("/cliente/login");
  const viewer = await requireTenantAccess(tenantCode);
  const shop = await prisma.barberShop.findUnique({where:{tenantCode},select:{id:true,status:true,accessReleased:true}});
  const base = "/erp/"+encodeURIComponent(tenantCode);
  const unitId = value("unitId"), productId = value("productId");
  const target = (result:string) => base+"/estoque-ajuste?"+new URLSearchParams({unit:unitId,product:productId,resultado:result});
  if (!shop || shop.status !== "APPROVED" || !shop.accessReleased || (viewer.type==="TENANT" && (viewer.barberShopId!==shop.id || !["OWNER","MANAGER"].includes(viewer.role)))) redirect(target("permissao"));
  const expectedRaw=value("expectedMilli"), expected=Number(expectedRaw), counted=parseCountMilli(value("count"));
  const reason=value("reason"), note=value("note");
  if (!unitId || unitId.length>100 || !productId || productId.length>100 || !/^-?\d+$/.test(expectedRaw) ||
      !Number.isSafeInteger(expected) || counted===null || !STOCK_ADJUSTMENT_REASONS.some(r=>r===reason) ||
      note.length>500 || (reason==="Outros" && !note) || value("confirmed")!=="yes") redirect(target("invalido"));
  let result="salvo";
  try {
    await prisma.$transaction(async tx=>{
      const [unit,product]=await Promise.all([
        tx.barberShopUnit.findFirst({where:{id:unitId,barberShopId:shop.id,active:true},select:{id:true,name:true}}),
        tx.product.findFirst({where:{id:productId,barberShopId:shop.id,active:true},select:{id:true,name:true,sku:true}}),
      ]);
      if (!unit || !product) throw Error("INVALID");
      const balances=await tx.stockMovement.groupBy({by:["type"],where:{barberShopId:shop.id,unitId,productId},_sum:{quantity:true}});
      const current=stockBalanceMilli(balances);
      if (current!==expected) throw Error("STALE");
      const difference=calculateStockAdjustment(current,counted);
      if (difference===null) throw Error("INVALID");
      if (!difference) throw Error("NO_CHANGE");
      const movement=await tx.stockMovement.create({data:{barberShopId:shop.id,unitId,productId,type:"ADJUSTMENT",quantity:difference/1000,reason:"Ajuste de estoque · "+reason}});
      await tx.adminAuditLog.create({data:{barberShopId:shop.id,action:"STOCK_ADJUSTMENT_APPLIED",adminEmail:viewer.email,details:{
        movementId:movement.id,unitId,unitName:unit.name,productId,productName:product.name,sku:product.sku,
        currentMilli:current,countedMilli:counted,differenceMilli:difference,reason,note,stockChanged:true,
        actorId:viewer.type==="TENANT"?viewer.userId:null,
      }}});
    },{isolationLevel:"Serializable"});
  } catch (error) {
    const msg=error instanceof Error?error.message:"";
    result=msg==="STALE"?"desatualizado":msg==="INVALID"?"invalido":msg==="NO_CHANGE"?"sem-alteracao":"erro";
    if (result==="erro") console.error("Stock adjustment failed",error);
  }
  for(const route of ["estoque","estoque-ajuste","estoque-balanco","estoque-compras","auditoria-estoque","financeiro-cardex","alertas"]) revalidatePath(base+"/"+route);
  redirect(target(result));
}
