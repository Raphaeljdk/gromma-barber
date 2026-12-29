import { createHash, createHmac, scryptSync, timingSafeEqual } from "node:crypto";
import {randomUUID} from "node:crypto";
import { headers, cookies } from "next/headers";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getAdminSession } from "@/lib/auth";

const COOKIE_NAME = "gromma_tenant_session";
const MAX_AGE = 60 * 60 * 10;

type TenantSession = {
  device?: string;
  userId: string;
  barberShopId: string;
  tenantCode: string;
  email: string;
  role: string;
  exp: number;
};

function secret() {
  const configured = process.env.SESSION_SECRET;
  if (configured && configured.length >= 32) return configured;

  const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD;
  if (!adminEmail || !adminPassword) {
    throw new Error("Segredo de sessão indisponível.");
  }

  return createHash("sha256")
    .update(`gromma-tenant-session:${adminEmail}:${adminPassword}`)
    .digest("hex");
}

function sign(payload: string) {
  return createHmac("sha256", secret()).update(payload).digest("base64url");
}

function encode(data: TenantSession) {
  const payload = Buffer.from(JSON.stringify(data)).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

function decode(value?: string): TenantSession | null {
  if (!value) return null;
  const [payload, signature] = value.split(".");
  if (!payload || !signature) return null;

  try {
    const expected = Buffer.from(sign(payload));
    const received = Buffer.from(signature);
    if (expected.length !== received.length || !timingSafeEqual(expected, received)) return null;

    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as TenantSession;
    if (!parsed.tenantCode || !parsed.userId || parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function authenticateTenant(email: string, password: string) {
  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail || !password) return null;

  const candidates = await prisma.shopUser.findMany({
    where: {
      email: { equals: normalizedEmail, mode: "insensitive" },
      active: true,
      passwordHash: { not: null },
      barberShop: {
        status: "APPROVED",
        accessReleased: true,
        tenantCode: { not: null },
      },
    },
    include: {
      barberShop: {
        select: {
          id: true,
          tenantCode: true,
        },
      },
    },
    take: 5,
  });

  const matches = candidates.filter((user) => {
    if (!user.passwordHash) return false;

    const saltEmail = user.email.trim().toLowerCase();
    const supplied = scryptSync(password, `gromma:${saltEmail}`, 32);
    const expected = Buffer.from(user.passwordHash, "hex");

    return supplied.length === expected.length && timingSafeEqual(supplied, expected);
  });

  // E-mail/senha precisam identificar uma única operação.
  if (matches.length !== 1) return null;

  const user = matches[0];
  const rawTenantCode = user.barberShop.tenantCode;
  if (!rawTenantCode) return null;

  const tenantCode = rawTenantCode.trim().toUpperCase();

  return {
    userId: user.id,
    barberShopId: user.barberShop.id,
    tenantCode,
    email: normalizedEmail,
    role: user.role,
    // Bind session creation to the credential checked before acquiring the user lock.
    credentialVersion: createHash("sha256").update(user.passwordHash!).digest("hex"),
  };
}

export async function createTenantSession(data: Omit<TenantSession, "exp"> & { credentialVersion?: string }, code = "") {
  const { credentialVersion, ...sessionData } = data;
  const device=randomUUID(), agent=((await headers()).get("user-agent") || "Dispositivo").slice(0,160);
  const {userId,barberShopId:shop}=data;
  const allowed=await prisma.$transaction(async tx=>{
    await tx.$queryRaw`SELECT id FROM "ShopUser" WHERE id=${userId} FOR UPDATE`;
    if (credentialVersion) {
      const current = await tx.shopUser.findFirst({ where: { id: userId, barberShopId: shop, active: true,
        barberShop: { status: "APPROVED", accessReleased: true } }, select: { passwordHash: true } });
      if (!current?.passwordHash || createHash("sha256").update(current.passwordHash).digest("hex") !== credentialVersion) return false;
    }
    const factor=await tx.centralItem.findUnique({where:{shop_kind_subject:{shop,kind:"factor",subject:userId}}});
    if(factor){
      const digest=createHash("sha256").update(code.trim()).digest("hex");
      const codes:string[]=JSON.parse(factor.data);
      if(!codes.includes(digest)){
        await tx.adminAuditLog.create({data:{barberShopId:shop,action:"SECOND_FACTOR_DENIED",adminEmail:data.email,details:{userId}}});
        return false;
      }
      await tx.centralItem.update({where:{id:factor.id},data:{data:JSON.stringify(codes.filter(c=>c!==digest))}});
    }
    const expires=new Date(Date.now()+MAX_AGE*1000);
    await tx.tenantDevice.deleteMany({where:{userId,expires:{lt:new Date()}}});
    await tx.tenantDevice.create({data:{id:device,userId,agent,expires}});
    return true;
  });
  if(!allowed)return false;
  const jar = await cookies();
  jar.set(
    COOKIE_NAME,
    encode({ ...sessionData, device, exp: Date.now() + MAX_AGE * 1000 }),
    {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: MAX_AGE,
    },
  );
  return true;
}

export async function clearTenantSession() {
  const jar = await cookies();
  const session=decode(jar.get(COOKIE_NAME)?.value);
  if(session?.device)await prisma.tenantDevice.updateMany({where:{userId:session.userId,id:session.device},data:{revoked:true}});
  jar.delete(COOKIE_NAME);
}

export async function getTenantSession() {
  const jar = await cookies();
  const session=decode(jar.get(COOKIE_NAME)?.value);
  if(!session?.device)return null;
  const device=await prisma.tenantDevice.findFirst({where:{id:session.device,userId:session.userId,revoked:false,expires:{gt:new Date()}},select:{id:true}});
  return device?session:null;
}

export async function requireTenantAccess(tenantCode: string) {
  const normalizedTenant = tenantCode.trim().toUpperCase();

  const session = await getTenantSession();
  if (session && session.tenantCode === normalizedTenant) {
    // Role/active status must come from the database; session claims may be stale
    // after an administrator blocks an employee or changes their permissions.
    const current = await prisma.shopUser.findFirst({
      where: { id: session.userId, barberShopId: session.barberShopId,
        active: true, barberShop: { tenantCode: normalizedTenant,
          status: "APPROVED", accessReleased: true } },
      select: { role: true, email: true, barberShopId: true },
    });
    if (current) return { type: "TENANT" as const, ...session,
      role: current.role, email: current.email, barberShopId: current.barberShopId };
  }

  const admin = await getAdminSession();
  if (admin) {
    return { type: "ADMIN" as const, email: admin.email };
  }

  redirect("/cliente/login");
}
