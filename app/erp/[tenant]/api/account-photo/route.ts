import { prisma } from "@/lib/prisma";
import { requireTenantAccess } from "@/lib/tenant-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BYTES = 1024 * 1024;
const privateHeaders = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
type Context = { params: Promise<{ tenant: string }> };

async function currentUser({ params }: Context) {
  const tenant = (await params).tenant.trim().toUpperCase();
  const viewer = await requireTenantAccess(tenant);
  // Only an actual tenant account can read or change its own avatar.
  // Never accept a user ID or company ID from the form or query string.
  return viewer.type === "TENANT" ? viewer : null;
}
function sameOrigin(request: Request) {
  return request.headers.get("origin") === new URL(request.url).origin;
}
function failure(message: string, status: number) {
  return Response.json({ error: message }, { status, headers: privateHeaders });
}
export async function GET(_request: Request, context: Context) {
  const viewer = await currentUser(context);
  if (!viewer) return failure("Acesso negado.", 403);
  try {
    const photo = await prisma.accountProfilePhoto.findUnique({
      where: { userId: viewer.userId, user: { barberShopId: viewer.barberShopId, active: true } },
      select: { bytes: true },
    });
    if (!photo) return new Response(null, { status: 204, headers: privateHeaders });
    return new Response(new Uint8Array(photo.bytes), {
      headers: { ...privateHeaders, "Content-Type": "image/jpeg" },
    });
  } catch {
    return failure("Não foi possível carregar a foto.", 503);
  }
}
export async function POST(request: Request, context: Context) {
  if (!sameOrigin(request)) return failure("Acesso negado.", 403);
  const viewer = await currentUser(context);
  if (!viewer) return failure("Acesso negado.", 403);
  if (Number(request.headers.get("content-length") || 0) > MAX_BYTES + 65536)
    return failure("A foto excede o limite de 1 MB.", 413);
  try {
    const form = await request.formData();
    const file = form.get("photo");
    if (!(file instanceof File) || file.type !== "image/jpeg" || file.size < 4 || file.size > MAX_BYTES)
      return failure("Envie uma foto JPEG válida de até 1 MB.", 400);
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (bytes[0] !== 255 || bytes[1] !== 216 || bytes[2] !== 255 || bytes[bytes.length - 2] !== 255 || bytes[bytes.length - 1] !== 217)
      return failure("Arquivo de imagem inválido.", 400);
    await prisma.$transaction(async tx => {
      const user = await tx.shopUser.findFirst({
        where: { id: viewer.userId, barberShopId: viewer.barberShopId, active: true,
          barberShop: { status: "APPROVED", accessReleased: true } },
        select: { id: true },
      });
      if (!user) throw new Error("Account unavailable");
      await tx.accountProfilePhoto.upsert({
        where: { userId: user.id },
        create: { userId: user.id, bytes },
        update: { bytes },
      });
    }, { isolationLevel: "Serializable" });
    return Response.json({ ok: true }, { headers: privateHeaders });
  } catch {
    return failure("Não foi possível salvar a foto. Tente novamente.", 503);
  }
}
export async function DELETE(request: Request, context: Context) {
  if (!sameOrigin(request)) return failure("Acesso negado.", 403);
  const viewer = await currentUser(context);
  if (!viewer) return failure("Acesso negado.", 403);
  try {
    await prisma.accountProfilePhoto.deleteMany({
      where: { userId: viewer.userId, user: { barberShopId: viewer.barberShopId, active: true } },
    });
    return Response.json({ ok: true }, { headers: privateHeaders });
  } catch {
    return failure("Não foi possível remover a foto.", 503);
  }
}
