"use server";

import { isPendingGrommaContract } from "@/lib/contract-status";
import { scryptSync } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { clearAdminSession, requireAdmin } from "@/lib/auth";
import { PLAN_CONFIG, PlanKey } from "@/lib/plans";
import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

function tenantSlug(name: string, id: string) {
  const base = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
  return `${base || "barbearia"}-${id.slice(-6).toLowerCase()}`;
}

export async function logoutAdmin() {
  await clearAdminSession();
  redirect("/admin/login");
}

export async function reviewBarberShop(formData: FormData) {
  const session = await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const action = String(formData.get("action") ?? "");
  let selectedPlan = (String(formData.get("plan") ?? "ESSENTIAL") === "PRO" ? "PRO" : "ESSENTIAL") as PlanKey;
  const ownerPassword = String(formData.get("ownerPassword") ?? "");
  const notes = String(formData.get("adminNotes") ?? "").trim() || null;

  if (!id) return;

  const current = await prisma.barberShop.findUnique({ where: { id } });
  if (!current) redirect("/admin/barbearias");

  const pendingContract = isPendingGrommaContract(current.enabledFeatures);
  if (pendingContract && ["approve", "approve_owner_pilot"].includes(action)) {
    redirect(`/admin/barbearias/${id}?erro=contratacao`);
  }
  if (action === "release_configuration" && !pendingContract) {
    redirect(`/admin/barbearias/${id}?erro=contratacao`);
  }

  const currentFeatureObject =
    current.enabledFeatures &&
    typeof current.enabledFeatures === "object" &&
    !Array.isArray(current.enabledFeatures)
      ? (current.enabledFeatures as Prisma.JsonObject)
      : {};

  if ((action === "approve" || action === "approve_owner_pilot") && ownerPassword && (ownerPassword.length < 10 || ownerPassword.length > 128)) {
    redirect(`/admin/barbearias/${id}?erro=senha`);
  }
  if ((action === "approve" || action === "approve_owner_pilot") && !ownerPassword && !current.isDemo) {
    const owner = await prisma.shopUser.findFirst({where:{barberShopId:id, email:current.email, role:"OWNER", passwordHash:{not:null}},select:{id:true}});
    if(!owner) redirect(`/admin/barbearias/${id}?erro=senha`);
  }
  if (current.isDemo) {
    redirect(`/admin/barbearias/${id}?erro=demo`);
  }

  try {
    if (action === "release_configuration") {
      await prisma.$transaction(async tx => {
        const fresh = await tx.barberShop.findUniqueOrThrow({where:{id}});
        if (!isPendingGrommaContract(fresh.enabledFeatures) || fresh.isDemo) throw Error("Invalid account");
        await tx.barberShop.update({where:{id},data:{status:"APPROVED",accessReleased:true,activePlan:null,onboardingStage:"ACTIVE",adminNotes:notes,reviewedAt:new Date(),reviewedBy:session.email}});
        await tx.adminAuditLog.create({data:{barberShopId:id,action:"CONFIGURATION_ACCESS_RELEASED",adminEmail:session.email}});
      });
    }
    if (action === "approve" || action === "approve_owner_pilot") {
      // Administrative review preserves the fee-free pilot flag for existing pilot tenants.
      const ownerPilot = action === "approve_owner_pilot" || currentFeatureObject.ownerPilot === true;
      if (ownerPilot) selectedPlan = "PRO";
      const plan = PLAN_CONFIG[selectedPlan];
      const monthlyAmount = ownerPilot ? 0 : plan.monthlyFee;
      const setupAmount = ownerPilot ? 0 : plan.setupFee;
      const slug = current.slug ?? tenantSlug(current.tradeName, current.id);
      const tenantCode = current.tenantCode ?? `GROMMA-${current.id.slice(-8).toUpperCase()}`;

      await prisma.$transaction(async (tx) => {
        const shop = await tx.barberShop.update({
          where: { id },
          data: {
            slug,
            tenantCode,
            status: "APPROVED",
            accessReleased: true,
            activePlan: selectedPlan,
            onboardingStage: "ACTIVE",
            enabledFeatures: {
              ...currentFeatureObject,
              version: 4,
              ...(ownerPilot ? { ownerPilot: true } : {}),
              plan: selectedPlan,
              features: [...plan.features],
              commercial: {
                setupLabel: plan.setupLabel,
                setupFee: setupAmount,
                monthlyFee: monthlyAmount,
                additionalUnitPercent: ownerPilot ? 0 : plan.additionalUnitPercent,
                maxUnits: plan.maxUnits,
                personalizedBrand: plan.personalizedBrand,
              },
            },
            adminNotes: notes,
            reviewedAt: new Date(),
            reviewedBy: session.email,
          },
        });

        const unit = await tx.barberShopUnit.upsert({
          where: { barberShopId_code: { barberShopId: id, code: "MATRIZ" } },
          update: { name: "Unidade Matriz", city: shop.city, state: shop.state, active: true },
          create: {
            barberShopId: id,
            code: "MATRIZ",
            name: "Unidade Matriz",
            address: shop.address,
            city: shop.city,
            state: shop.state,
          },
        });

        const ownerPasswordHash = ownerPassword ? scryptSync(ownerPassword, `gromma:${shop.email.trim().toLowerCase()}`, 32).toString("hex") : undefined;
        await tx.shopUser.upsert({
          where: { barberShopId_email: { barberShopId: id, email: shop.email } },
          update: { name: shop.ownerName, phone: shop.phone, role: "OWNER", active: true, unitId: unit.id, ...(ownerPasswordHash ? { passwordHash: ownerPasswordHash } : {}) },
          create: {
            barberShopId: id,
            unitId: unit.id,
            name: shop.ownerName,
            email: shop.email,
            phone: shop.phone,
            role: "OWNER",
            active: true,
            ...(ownerPasswordHash ? { passwordHash: ownerPasswordHash } : {}),
          },
        });

        const activeSubscription = await tx.platformSubscription.findFirst({
          where: { barberShopId: id, status: "ACTIVE" },
        });

        if (activeSubscription) {
          await tx.platformSubscription.update({
            where: { id: activeSubscription.id },
            data: {
              plan: selectedPlan,
              monthlyAmount,
              setupAmount,
              ...(ownerPilot ? { nextBillingAt: null } : {}),
            },
          });
        } else {
          await tx.platformSubscription.create({
            data: {
              barberShopId: id,
              plan: selectedPlan,
              status: "ACTIVE",
              monthlyAmount,
              setupAmount,
              nextBillingAt: ownerPilot ? null : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
            },
          });
        }

        await tx.adminAuditLog.create({
          data: {
            barberShopId: id,
            action: "APPROVED_AND_PROVISIONED",
            adminEmail: session.email,
            details: { plan: selectedPlan, tenantCode, slug, defaultUnit: "MATRIZ", ownerPilot },
          },
        });
      });
    }

    if (action === "block") {
      await prisma.$transaction([
        prisma.barberShop.update({
          where: { id },
          data: {
            status: "BLOCKED",
            accessReleased: false,
            onboardingStage: "SUSPENDED",
            adminNotes: notes,
            reviewedAt: new Date(),
            reviewedBy: session.email,
          },
        }),
        prisma.adminAuditLog.create({
          data: { barberShopId: id, action: "BLOCKED", adminEmail: session.email },
        }),
      ]);
    }

    if (action === "reject") {
      await prisma.$transaction([
        prisma.barberShop.update({
          where: { id },
          data: {
            status: "REJECTED",
            accessReleased: false,
            activePlan: null,
            onboardingStage: "REJECTED",
            adminNotes: notes,
            reviewedAt: new Date(),
            reviewedBy: session.email,
          },
        }),
        prisma.adminAuditLog.create({
          data: { barberShopId: id, action: "REJECTED", adminEmail: session.email },
        }),
      ]);
    }

    if (action === "pending") {
      await prisma.$transaction([
        prisma.barberShop.update({
          where: { id },
          data: {
            status: "PENDING",
            accessReleased: false,
            onboardingStage: "REVIEW",
            adminNotes: notes,
            reviewedAt: null,
            reviewedBy: null,
          },
        }),
        prisma.adminAuditLog.create({
          data: { barberShopId: id, action: "RETURNED_TO_PENDING", adminEmail: session.email },
        }),
      ]);
    }
  } catch (error) {
    console.error("Failed to review/provision tenant", error);
    redirect(`/admin/barbearias/${id}?erro=banco`);
  }

  revalidatePath("/admin/barbearias");
  revalidatePath(`/admin/barbearias/${id}`);
  redirect(`/admin/barbearias/${id}`);
}

