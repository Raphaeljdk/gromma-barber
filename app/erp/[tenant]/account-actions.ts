"use server";
import type { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getTenantSession } from "@/lib/tenant-auth";
import { ACCOUNT_AVATAR_KIND, parseAccountProfile, type AccountResult } from "@/lib/account-profile";

const fail = (message: string): AccountResult => ({ status: "error", message });
const success = (message: string): AccountResult => ({ status: "success", message });
class AccountError extends Error {}

async function ownSession(tenant: string) {
  const session = await getTenantSession();
  if (!session?.device || !tenant || session.tenantCode !== tenant.trim().toUpperCase()) return null;
  return { ...session, device: session.device };
}
type OwnSession = NonNullable<Awaited<ReturnType<typeof ownSession>>>;

async function lockOwnAccount(tx: Prisma.TransactionClient, session: OwnSession) {
  // Serialize password/profile operations with existing tenant session creation.
  await tx.$queryRaw`SELECT id FROM "ShopUser" WHERE id=${session.userId} FOR UPDATE`;
  const [user, device] = await Promise.all([
    tx.shopUser.findFirst({
      where: { id: session.userId, barberShopId: session.barberShopId, active: true,
        barberShop: { tenantCode: session.tenantCode, status: "APPROVED", accessReleased: true } },
      select: { id: true, email: true, name: true, phone: true, passwordHash: true },
    }),
    tx.tenantDevice.findFirst({ where: { id: session.device, userId: session.userId, revoked: false,
      expires: { gt: new Date() } }, select: { id: true } }),
  ]);
  if (!user || !device) throw new AccountError("Sessão expirada. Entre novamente.");
  return user;
}

export async function saveMyProfile(tenant: string, _previous: AccountResult, form: FormData): Promise<AccountResult> {
  const input = parseAccountProfile(form);
  if ("error" in input) return fail(input.error ?? "Revise os dados.");
  const session = await ownSession(tenant);
  if (!session) return fail("Sessão expirada. Entre novamente.");
  const { name, phone, photoMode, avatar } = input.data;
  try {
    await prisma.$transaction(async tx => {
      const user = await lockOwnAccount(tx, session);
      await tx.shopUser.update({ where: { id: user.id }, data: { name, phone } });
      const key = { shop: session.barberShopId, kind: ACCOUNT_AVATAR_KIND, subject: user.id };
      if (photoMode === "replace") {
        await tx.centralItem.upsert({ where: { shop_kind_subject: key },
          create: { ...key, actor: user.email, data: JSON.stringify({ avatar }) },
          update: { actor: user.email, data: JSON.stringify({ avatar }) } });
      } else if (photoMode === "remove") {
        await tx.centralItem.deleteMany({ where: key });
      }
      await tx.adminAuditLog.create({ data: { barberShopId: session.barberShopId,
        action: "ACCOUNT_PROFILE_UPDATED", adminEmail: user.email,
        details: { userId: user.id, nameChanged: user.name !== name, phoneChanged: user.phone !== phone, photoMode } } });
    });
  } catch (error) { return fail(error instanceof AccountError ? error.message : "Não foi possível salvar o perfil. Tente novamente."); }
  revalidatePath("/erp/" + encodeURIComponent(session.tenantCode), "layout");
  return success("Perfil atualizado com sucesso.");
}

