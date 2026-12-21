"use server";

import { clearAdminSession } from "@/lib/auth";
import {
  authenticateTenant,
  clearTenantSession,
  createTenantSession,
} from "@/lib/tenant-auth";
import { redirect } from "next/navigation";

export async function loginTenant(formData: FormData) {
  const email = String(formData.get("email") ?? "");
  const password = String(formData.get("password") ?? "");

  const access = await authenticateTenant(email, password);

  if (!access) {
    redirect("/cliente/login?erro=credenciais");
  }

  await clearAdminSession();
  if(!await createTenantSession(access,String(formData.get("code")??""))) redirect("/cliente/login?erro=codigo");
  redirect(`/erp/${access.tenantCode}`);
}

export async function logoutTenant() {
  await clearTenantSession();
  redirect("/cliente/login");
}
