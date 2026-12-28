"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { allowedAdminEmails, clearAdminSession } from "@/lib/auth";
import { clearTenantSession, createTenantSession } from "@/lib/tenant-auth";
import { PLAN_CONFIG } from "@/lib/plans";
import { PilotRegistrationConflict, PilotRegistrationLimit, provisionPilotShop,
  readPilotRegistration, selfSignupPilotEnabled, signupFingerprint } from "@/lib/pilot-registration";

export async function registerPilotShop(_: string, formData: FormData) {
  if (!selfSignupPilotEnabled()) return "O cadastro autônomo está indisponível neste ambiente.";
  const parsed = readPilotRegistration(formData);
  if ("error" in parsed) return parsed.error ?? "Revise os dados.";
  const data = parsed.data;
  if (allowedAdminEmails().has(data.email))
    return "Não foi possível cadastrar com estes dados. Use outro e-mail ou acesse sua conta existente.";

  let access: Awaited<ReturnType<typeof provisionPilotShop>>;
  try {
    const requestHeaders = await headers();
    const fingerprint = signupFingerprint(requestHeaders.get("x-vercel-forwarded-for"));
    access = await provisionPilotShop(prisma, data, PLAN_CONFIG.PRO, fingerprint);
  } catch (error) {
    if (error instanceof PilotRegistrationConflict || (error as { code?: string })?.code === "P2002")
      return "Já existe um cadastro com estes dados. Entre na sua conta ou fale com a equipe.";
    if (error instanceof PilotRegistrationLimit)
      return "O limite de novos cadastros foi atingido. Tente novamente amanhã.";
    console.error("Pilot registration failed", { code: (error as { code?: string })?.code });
    return "Não foi possível criar a conta neste momento. Tente novamente.";
  }

  revalidatePath("/admin/barbearias");
  let signedIn = false;
  try {
    // The newly created owner must never inherit the platform admin or another tenant session.
    await clearAdminSession();
    await clearTenantSession();
    signedIn = await createTenantSession(access);
  } catch {
    // The account is already committed: offer ordinary login, never attempt to create it again.
    console.error("Pilot registration committed but automatic session failed");
  }
  redirect(signedIn ? `/erp/${access.tenantCode}` : "/cliente/login?cadastro=sucesso");
}
