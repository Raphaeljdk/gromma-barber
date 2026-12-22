import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { accessTotem, catalog, type Access } from "@/lib/totem-booking";
import { display } from "@/lib/central";
import { day, ticket } from "@/lib/central-model";
import { dayKey } from "@/lib/customer-reports-model";
import { Screen, QR, CheckinQR } from "@/components/central-screen";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Gromma TV",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function TV({ params }: { params: Promise<Access> }) {
  const access = await params,
    c = await accessTotem(prisma, access).catch(() => null);
  if (!c) notFound();
  const shop = c.shop.id,
    unitId = c.branch.id,
    now = new Date(),
    start = new Date(dayKey(now) + "T00:00:00-03:00");
  const [config, call, rows, { users }] = await Promise.all([
    display(shop, unitId),
    prisma.centralItem.findUnique({
      where: { shop_kind_subject: { shop, kind: "call", subject: unitId } },
    }),
    prisma.appointment.findMany({
      where: {
        barberShopId: shop,
        unitId,
        startsAt: { gte: start, lt: new Date(+start + day) },
        status: { in: ["IN_SERVICE", "CHECKED_IN"] },
      },
      select: { id: true, barberId: true, status: true, startsAt: true, endsAt: true },
      orderBy: { startsAt: "asc" },
    }),
    catalog(prisma, c),
  ]);
  const waiting = rows.filter((r) => r.status === "CHECKED_IN");
  const current =
    call && +now - +call.created < 120000 && waiting.find((r) => r.id === JSON.parse(call.data).id);
  const free = users.filter((u) => !rows.some((a) => a.barberId === u.id));
  return (
    <main
      style={{
        background: c.cfg.background,
        color: c.cfg.text,
        fontFamily: config.font,
        padding: "5vw",
        minHeight: "100dvh",
        fontSize: "clamp(18px,2vw,40px)",
      }}
    >
      <p>
        {c.shop.tradeName} · {c.branch.name}
      </p>
      <h1 style={{ fontSize: "6vw", color: "inherit" }}>
        {current ? "Senha " + ticket(current.id) : "Aguardando · " + waiting.length}
      </h1>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit,minmax(min(310px,100%),1fr))",
          gap: "4vw",
        }}
      >
        <section>
          {waiting.map((a, i) => {
            const busy = rows.find((b) => b.barberId === a.barberId && b.status === "IN_SERVICE");
            const delay = Math.max(0, +(busy?.endsAt ?? now) - +now);
            const ahead = waiting
              .slice(0, i)
              .filter((b) => b.barberId === a.barberId)
              .reduce((s, b) => s + Math.max(0, +(b.endsAt ?? b.startsAt) - +b.startsAt), 0);
            return (
              <p key={a.id}>
                {ticket(a.id)} · ~{Math.ceil((delay + ahead) / 60000)} min
              </p>
            );
          })}
          <p>
            Sem atendimento em curso ou fila · {free.map((u) => u.name.split(" ")[0]).join(", ") || "—"}
          </p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 24 }}>
            <CheckinQR />
            {config.booking && <QR value={config.booking} label="Agendamento" />}
            {config.club && <QR value={config.club} label="Assinatura" />}
          </div>
        </section>
        <Screen display={config} call={current ? ticket(current.id) : ""} />
      </div>
    </main>
  );
}
