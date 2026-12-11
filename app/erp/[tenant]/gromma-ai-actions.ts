"use server";

import type { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireTenantAccess } from "@/lib/tenant-auth";
import { GROMMA_AI_AUTOMATIONS, validateGrommaAiSettings } from "@/lib/gromma-ai/barbershop-settings";
import { validateGrommaWhatsappOnboarding } from "@/lib/gromma-ai/whatsapp-onboarding";

export async function saveGrommaAiSettings(formData: FormData) {
  const tenantCode = String(formData.get("tenantCode") ?? "").trim().toUpperCase();
  if (!/^[A-Z0-9_-]{1,80}$/.test(tenantCode)) redirect("/cliente/login");
  const path = "/erp/" + encodeURIComponent(tenantCode) + "/gromma-ia";
  const viewer = await requireTenantAccess(tenantCode);
  if (viewer.type === "TENANT" && !["OWNER", "MANAGER"].includes(viewer.role)) {
    redirect(path + "?erro=gromma-ia-config");
  }
  const shop = await prisma.barberShop.findUnique({
    where: { tenantCode },
    select: { id: true, status: true, accessReleased: true },
  });
  if (!shop || shop.status !== "APPROVED" || !shop.accessReleased ||
    (viewer.type === "TENANT" && viewer.barberShopId !== shop.id)) redirect("/cliente/login");

  let settings;
  try {
    settings = validateGrommaAiSettings({
      assistantName: formData.get("assistantName"),
      tone: formData.get("tone"),
      welcomeMessage: formData.get("welcomeMessage"),
      businessDescription: formData.get("businessDescription"),
      promotions: formData.get("promotions"),
      customInstructions: formData.get("customInstructions"),
      humanHandoffMessage: formData.get("humanHandoffMessage"),
      maximumLateMinutes: formData.get("maximumLateMinutes"),
      lateNoticeTo: formData.get("lateNoticeTo"),
      automations: Object.fromEntries(GROMMA_AI_AUTOMATIONS.map(({ key }) => [key, formData.get("automation_" + key) === "on"])),
    });
  } catch {
    redirect(path + "?erro=gromma-ia-config");
  }

  try {
    await prisma.$transaction(async tx => {
      const current = await tx.barberShop.findUniqueOrThrow({
        where: { id: shop.id }, select: { enabledFeatures: true },
      });
      const previous = current.enabledFeatures;
      const root = previous && typeof previous === "object" && !Array.isArray(previous)
        ? previous : {};
      await tx.barberShop.update({
        where: { id: shop.id },
        data: { enabledFeatures: {
          ...root,
          grommaAiSettings: { ...settings, updatedAt: new Date().toISOString() },
        } as Prisma.InputJsonValue },
      });
      await tx.adminAuditLog.create({
        data: {
          barberShopId: shop.id,
          adminEmail: viewer.email,
          action: "GROMMA_AI_SETTINGS_UPDATED",
          details: { tenantCode, changed: ["assistant", "business", "automations"], automaticSendsEnabled: false },
        },
      });
    }, { isolationLevel: "Serializable" });
  } catch (error) {
    console.error("Unable to save Gromma AI settings", error);
    redirect(path + "?erro=gromma-ia-config");
  }
  revalidatePath(path);
  redirect(path + "?ok=gromma-ia-config");
}

/**
 * Salva apenas os dados não sensíveis de preparação do número.
 * A autorização oficial por Embedded Signup será feita posteriormente no backend Meta.
 */
export async function saveGrommaWhatsappOnboarding(formData: FormData) {
  const tenantCode = String(formData.get("tenantCode") ?? "").trim().toUpperCase();
  if (!/^[A-Z0-9_-]{1,80}$/.test(tenantCode)) redirect("/cliente/login");
  const path = "/erp/" + encodeURIComponent(tenantCode) + "/gromma-ia";
  const viewer = await requireTenantAccess(tenantCode);
  if (viewer.type === "TENANT" && !["OWNER", "MANAGER"].includes(viewer.role)) {
    redirect(path + "?erro=whatsapp-number");
  }
  const shop = await prisma.barberShop.findUnique({
    where: { tenantCode }, select: { id: true, status: true, accessReleased: true },
  });
  if (!shop || shop.status !== "APPROVED" || !shop.accessReleased ||
    (viewer.type === "TENANT" && viewer.barberShopId !== shop.id)) redirect("/cliente/login");

  let setup;
  try {
    setup = validateGrommaWhatsappOnboarding({
      phoneNumber: formData.get("phoneNumber"),
      mode: formData.get("mode"),
    });
  } catch {
    redirect(path + "?erro=whatsapp-number");
  }
  try {
    await prisma.$transaction(async tx => {
      const current = await tx.barberShop.findUniqueOrThrow({
        where: { id: shop.id }, select: { enabledFeatures: true },
      });
      const root = current.enabledFeatures && typeof current.enabledFeatures === "object" &&
        !Array.isArray(current.enabledFeatures) ? current.enabledFeatures : {};
      await tx.barberShop.update({
        where: { id: shop.id },
        data: { enabledFeatures: {
          ...root,
          grommaWhatsappOnboarding: { ...setup, updatedAt: new Date().toISOString() },
        } as Prisma.InputJsonValue },
      });
      await tx.adminAuditLog.create({
        data: {
          barberShopId: shop.id,
          adminEmail: viewer.email,
          action: "GROMMA_AI_WHATSAPP_ONBOARDING_PREPARED",
          details: { mode: setup.mode, connected: false, automaticSendsEnabled: false },
        },
      });
    }, { isolationLevel: "Serializable" });
  } catch (error) {
    console.error("Unable to prepare Gromma WhatsApp onboarding", error);
    redirect(path + "?erro=whatsapp-number");
  }
  revalidatePath(path);
  redirect(path + "?ok=whatsapp-number");
}
