import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "no-store" };

export async function GET() {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return Response.json({ ok: true, database: "connected" }, { headers });
  } catch {
    console.error("Database health probe failed");
    return Response.json(
      { ok: false, database: "error" },
      { status: 503, headers },
    );
  }
}
