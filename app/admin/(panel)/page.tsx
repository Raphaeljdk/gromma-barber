import { redirect } from "next/navigation";
import { ADMIN_ACCESS, requireAdmin } from "@/lib/auth";
export default async function AdminHomePage() {
  const admin = await requireAdmin();
  redirect(admin.email === ADMIN_ACCESS.ceoEmail ? "/admin/financeiro" : "/admin/barbearias");
}
