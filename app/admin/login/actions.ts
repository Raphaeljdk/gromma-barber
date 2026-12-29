"use server";

import { ADMIN_ACCESS, adminCredentialsAreValid, createAdminSession } from "@/lib/auth";
import { clearTenantSession } from "@/lib/tenant-auth";
import { redirect } from "next/navigation";

export async function loginAdmin(formData: FormData) {
  const email = String(formData.get("email") ?? "");
  const password = String(formData.get("password") ?? "");

  if (!adminCredentialsAreValid(email, password)) {
    redirect("/admin/login?erro=1");
  }

  await clearTenantSession();
  await createAdminSession(email.trim().toLowerCase());
  redirect(email.trim().toLowerCase() === ADMIN_ACCESS.ceoEmail ? "/admin/financeiro" : "/admin/barbearias");
}
