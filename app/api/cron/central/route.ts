import { timingSafeEqual } from "node:crypto";
import { dailyReports } from "@/lib/central-mail";
export const maxDuration = 60;
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET || "",
    given = Buffer.from(request.headers.get("authorization") || ""),
    expected = Buffer.from("Bearer " + secret);
  if (secret.length < 32 || given.length !== expected.length || !timingSafeEqual(given, expected))
    return new Response("Unauthorized", { status: 401 });
  return Response.json(await dailyReports(), { headers: { "Cache-Control": "no-store" } });
}
