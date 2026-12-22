"use server";

import { prisma } from "@/lib/prisma";
import { homeArea } from "@/lib/central-model";
import { clearAdminSession } from "@/lib/auth";
import { authenticateTenant, clearTenantSession, createTenantSession } from "@/lib/tenant-auth";
import { redirect } from "next/navigation";

export async function loginTenant(formData: FormData) {
  const email = String(formData.get("email") ?? "");
  const password = String(formData.get("password") ?? "");

  const access = await authenticateTenant(email, password);

  if (!access) {
    redirect("/cliente/login?erro=credenciais");
  }

  await clearAdminSession();
  if (!(await createTenantSession(access, String(formData.get("code") ?? ""))))
    redirect("/cliente/login?erro=codigo");
  const factor = await prisma.centralItem.findUnique({
    where: { shop_kind_subject: { shop: access.barberShopId, kind: "factor", subject: access.userId } },
  });
  if (factor && JSON.parse(factor.data).length <= 2)
    redirect("/erp/" + access.tenantCode + "/central?area=seguranca&status=renew");
  const preferences = await prisma.centralItem.findUnique({
    where: {
      shop_kind_subject: { shop: access.barberShopId, kind: "preferences", subject: access.userId },
    },
  });
  // A Central valida novamente o papel e o plano antes de exibir cada área.
  const area = preferences && homeArea(JSON.parse(preferences.data).home, access.role === "OWNER", true);
  redirect(`/erp/${access.tenantCode}` + (area ? "/central?area=" + area : ""));
}

export async function logoutTenant() {
  await clearTenantSession();
  redirect("/cliente/login");
}
