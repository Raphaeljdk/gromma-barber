import { createHmac, randomBytes, scrypt } from "node:crypto";
import { promisify } from "node:util";
import type { Prisma, PrismaClient } from "@prisma/client";

const hashPassword = promisify(scrypt);
const states = new Set("AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" "));
const phonePattern = /^(55)?\d{10,11}$/;

// Never turn this into a paid checkout through a client-supplied field.
export function selfSignupPilotEnabled(env: NodeJS.ProcessEnv = process.env) {
  return env.VERCEL_ENV === "production"
    ? env.GROMMA_SELF_SIGNUP_ENABLED === "true"
    : env.GROMMA_SELF_SIGNUP_ENABLED === "true" || env.GROMMA_SELF_SIGNUP_PILOT === "true";
}

// HMAC keyed by a server secret; never persist an address in an audit record.
export function signupFingerprint(ip: string | null, env: NodeJS.ProcessEnv = process.env) {
  const secret = env.SESSION_SECRET || env.ADMIN_PASSWORD;
  const normalized = ip?.split(",")[0].trim();
  if (!secret || !normalized || normalized.length > 64) return null;
  const day = new Date().toISOString().slice(0, 10);
  return createHmac("sha256", secret).update("signup:" + day + ":" + normalized).digest("hex");
}

export function readPilotRegistration(form: FormData) {
  const read = (key: string) => {
    const value = form.get(key);
    return typeof value === "string" ? value.trim() : "";
  };
  const digits = (key: string) => read(key).replace(/\D/g, "");
  const tradeName = read("tradeName");
  const legalName = read("legalName");
  const ownerName = read("ownerName");
  const document = digits("document");
  const email = read("email").toLowerCase();
  const phone = digits("phone");
  const whatsapp = digits("whatsapp");
  const city = read("city");
  const state = read("state").toUpperCase();
  const address = read("address");
  const password = form.get("password");
  const confirmation = form.get("confirmation");

  if ([tradeName, ownerName, city].some((value) => value.length < 2 || value.length > 120) ||
      legalName.length > 180 || address.length > 250 ||
      email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      !states.has(state)) return { error: "Revise os dados obrigatórios da empresa e do responsável." } as const;
  if (![11, 14].includes(document.length) || /^(\d)\1+$/.test(document))
    return { error: "Informe um CPF ou CNPJ com formato válido." } as const;
  if (!phonePattern.test(phone) || (whatsapp && !phonePattern.test(whatsapp)))
    return { error: "Informe um telefone válido com DDD." } as const;
  if (typeof password !== "string" || password.length < 10 || password.length > 128 ||
      !/\S/.test(password))
    return { error: "A senha deve ter entre 10 e 128 caracteres." } as const;
  if (password !== confirmation)
    return { error: "As senhas não coincidem." } as const;
  if (read("pilotConsent") !== "on")
    return { error: "Confirme que a criação da conta não representa contratação de um plano." } as const;

  return { data: {
    tradeName, legalName: legalName || null, ownerName, document, email,
    phone, whatsapp: whatsapp || null, city, state, address: address || null, password,
  } } as const;
}

type PilotData = Extract<ReturnType<typeof readPilotRegistration>, { data: object }>["data"];
type PilotPlan = {
  features: readonly string[];
  setupLabel: string;
  maxUnits: number | null;
  personalizedBrand: boolean;
};
export class PilotRegistrationConflict extends Error {}
export class PilotRegistrationLimit extends Error {}

export async function provisionPilotShop(
  db: PrismaClient, data: PilotData, plan: PilotPlan, fingerprint: string | null = null,
) {
  const { password, ...profile } = data;
  const suffix = randomBytes(12).toString("hex");
  const base = profile.tradeName.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
  const tenantCode = `GROMMA-${suffix.toUpperCase()}`;
  const slug = `${base || "barbearia"}-${suffix}`;

  return db.$transaction(async (tx: Prisma.TransactionClient) => {
    // Serialize public signups, including the global quota and email conflict check.
    // Unlike in-memory locks, this also works across Vercel instances.
    await tx.$queryRaw`SELECT 1 FROM (SELECT pg_advisory_xact_lock(73129041, 1)) AS pilot_lock`;
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const signups = await tx.adminAuditLog.count({
      where: { action: { in: ["SELF_SIGNUP_PILOT", "SELF_SIGNUP_ACCOUNT"] }, createdAt: { gte: since } },
    });
    if (signups >= 30) throw new PilotRegistrationLimit();
    if (fingerprint && await tx.adminAuditLog.count({
      where: { action: "SELF_SIGNUP_ACCOUNT", createdAt: { gte: since },
        details: { path: ["signupFingerprint"], equals: fingerprint } },
    }) >= 3) throw new PilotRegistrationLimit();

    const [existingShop, existingUser] = await Promise.all([
      tx.barberShop.findFirst({
        where: { OR: [
          { document: profile.document },
          { email: { equals: profile.email, mode: "insensitive" } },
        ] }, select: { id: true },
      }),
      tx.shopUser.findFirst({
        where: { email: { equals: profile.email, mode: "insensitive" } },
        select: { id: true },
      }),
    ]);
    if (existingShop || existingUser) throw new PilotRegistrationConflict();

    // Hash only after limits and duplicate checks. Match the existing login contract.
    const passwordHash = (await hashPassword(password, `gromma:${profile.email}`, 32) as Buffer).toString("hex");
    const shop = await tx.barberShop.create({
      data: {
        ...profile, slug, tenantCode, isDemo: false,
        // PRO is only the internal configuration capability profile, not a contract.
        requestedPlan: "PRO", activePlan: null, status: "APPROVED",
        accessReleased: true, onboardingStage: "ACTIVE",
        enabledFeatures: {
          version: 4, selfSignupPendingContract: true, plan: "PRO",
          features: [...plan.features],
          commercial: {
            pendingContract: true, checkoutEnabled: false, maxUnits: plan.maxUnits,
            personalizedBrand: plan.personalizedBrand,
          },
        },
      }, select: { id: true },
    });
    const unit = await tx.barberShopUnit.create({
      data: { barberShopId: shop.id, code: "MATRIZ", name: "Unidade Matriz",
        address: profile.address, city: profile.city, state: profile.state },
      select: { id: true },
    });
    const owner = await tx.shopUser.create({
      data: {
        barberShopId: shop.id, unitId: unit.id, role: "OWNER", active: true,
        name: profile.ownerName, email: profile.email, phone: profile.phone, passwordHash,
      }, select: { id: true },
    });
    // Registration is not contracting: never create a subscription, invoice, or payment.
    await tx.adminAuditLog.create({
      data: { barberShopId: shop.id, action: "SELF_SIGNUP_ACCOUNT",
        adminEmail: "self-signup", details: { pendingContract: true, tenantCode, defaultUnit: "MATRIZ", ...(fingerprint ? { signupFingerprint: fingerprint } : {}) } },
    });
    return { userId: owner.id, barberShopId: shop.id, tenantCode,
      email: profile.email, role: "OWNER" as const };
  }, { timeout: 15_000 });
}
