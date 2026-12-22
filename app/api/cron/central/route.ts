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
  const [reports, recovery] = await Promise.all([
    dailyReports(),
    process.env.GROMMA_RECOVERY_DAILY === "true"
      ? (await import("@/lib/gromma-ai/automation-runner")).runGrommaAutomations(new Date(), true)
      : null,
  ]);
  return Response.json({ reports, recovery }, { headers: { "Cache-Control": "no-store" } });
}
