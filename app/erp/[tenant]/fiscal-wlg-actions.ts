"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireTenantAccess } from "@/lib/tenant-auth";
import { parseFiscalDraft, WLG_PROFILE_KIND } from "@/lib/wlg-fiscal-config";

export async function saveWlgFiscalDraft(form: FormData) {
  const tenant = String(form.get("tenantCode") ?? "").trim().toUpperCase();
  const unitId = String(form.get("unitId") ?? "");
  const actor = await requireTenantAccess(tenant);
  const path = "/erp/" + encodeURIComponent(tenant) + "/financeiro-gromma-nf";
  const shop = await prisma.barberShop.findUnique({ where: { tenantCode: tenant },
    select: { id: true, status: true, accessReleased: true } });
  if (!shop || shop.status !== "APPROVED" || !shop.accessReleased ||
      (actor.type === "TENANT" && (actor.barberShopId !== shop.id || actor.role !== "OWNER")))
    redirect(path + "?fiscalResult=denied");
  if (!unitId || unitId.length > 100) redirect(path + "?fiscalResult=invalid");
  try {
    const draft = parseFiscalDraft(form);
    await prisma.$transaction(async tx => {
      const current = await tx.barberShop.findFirst({where:{id:shop.id,status:"APPROVED",accessReleased:true}});
      const unit = await tx.barberShopUnit.findFirst({ where: { id: unitId, barberShopId: shop.id, active: true }, select: { id: true } });
      if (!current || !unit) throw Error("filial");
      if (actor.type === "TENANT" && !(await tx.shopUser.findFirst({where:{id:actor.userId,barberShopId:shop.id,role:"OWNER",active:true},select:{id:true}}))) throw Error("permissao");
      const key = { shop: shop.id, kind: WLG_PROFILE_KIND, subject: unit.id };
      await tx.centralItem.upsert({ where: { shop_kind_subject: key },
        create: { ...key, actor: actor.email, data: JSON.stringify(draft) },
        update: { actor: actor.email, data: JSON.stringify(draft) } });
      await tx.adminAuditLog.create({ data: { barberShopId: shop.id, adminEmail: actor.email,
        action: "WLG_FISCAL_DRAFT_SAVED", details: { unitId: unit.id } }});
    }, {isolationLevel:"Serializable"});
  } catch { redirect(path + "?fiscalResult=invalid"); }
  revalidatePath(path);
  redirect(path + "?fiscalUnit=" + encodeURIComponent(unitId) + "&fiscalResult=saved");
}
