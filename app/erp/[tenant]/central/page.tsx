import { reviewCounter } from "../checkout-actions";
import { compatible } from "@/lib/central-waitlist";
import { PersonalPerformance } from "@/components/commercial-performance";
import { calculateCommission } from "@/lib/commission-calculation";
import { effectiveClubMember } from "@/lib/club-lifecycle";
import { saveCampaign, changeClubMemberPlan, updateClubMemberStatus } from "../module-actions";
import { customerPage, context, display } from "@/lib/central";
import { prisma } from "@/lib/prisma";
import {
  statement,
  centralTabs,
  date,
  clock,
  day,
  money,
  projection,
  ticket,
  safeUrl,
} from "@/lib/central-model";
import { dayKey, APPOINTMENT_LABELS } from "@/lib/customer-reports-model";
import { hasStaffPermission } from "@/lib/role-permissions";
import { readTotems, totemPath } from "@/lib/totem-config";
import { QR } from "@/components/central-screen";
import { Daily, Codes, Sim, Refresh, Shortcuts, Ask, Print } from "./tools";
import { save } from "./actions";
import styles from "./central.module.css";

export default async function Central({
  params,
  searchParams,
}: {
  params: Promise<{ tenant: string }>;
  searchParams: Promise<{
    area?: string;
    status?: string;
    id?: string;
    filter?: string;
    q?: string;
    page?: string;
    date?: string;
  }>;
}) {
  const { tenant } = await params,
    q = await searchParams;
  const { session, shop, actor, ws, owner, business, features, pro } = await context(tenant);
  const base = "/erp/" + encodeURIComponent(tenant),
    action = save.bind(null, tenant);
  const tabs = centralTabs(owner, pro, session.type === "TENANT");
  const preferences = await prisma.centralItem.findUnique({
    where: { shop_kind_subject: { shop, kind: "preferences", subject: actor } },
  });
  const prefs = preferences ? JSON.parse(preferences.data) : {};
  const area = tabs.find((t) => t[0] === q.area)?.[0] ?? tabs[0][0];
  const now = new Date(),
    today = dayKey(now),
    start = new Date(today + "T00:00:00-03:00"),
    end = new Date(+start + day),
    since = new Date(+now - 30 * day);
  const scope = { barberShopId: shop };
  async function content() {
    if (area === "avisos") {
      const [attempts, leaves, appointments] = await Promise.all([
        prisma.adminAuditLog.count({
          where: {
            ...scope,
            adminEmail: session.email,
            action: "SECOND_FACTOR_DENIED",
            createdAt: { gte: new Date(+now - day) },
          },
        }),
        prisma.centralItem.count({
          where: {
            shop,
            kind: "leave",
            ...(!owner ? { actor } : {}),
            created: { gte: new Date(+now - 7 * day) },
          },
        }),
        prisma.appointment.findMany({
          where: {
            ...scope,
            ...(!owner ? { barberId: actor } : {}),
            startsAt: { gte: now },
            createdAt: { gte: new Date(+now - day) },
            status: { in: ["CONFIRMED", "SCHEDULED"] },
          },
          select: { id: true, startsAt: true, service: { select: { name: true } } },
          orderBy: { startsAt: "asc" },
          take: 30,
        }),
      ]);
      return (
        <>
          <section>
            <h2>Últimas 24 horas</h2>
            <p>{attempts} tentativas com código inválido na sua conta.</p>
            <a href="?area=seguranca">Ver dispositivos conectados</a>
          </section>
          <section>
            <h2>Operação</h2>
            <p>{leaves} solicitações de folga na última semana</p>
            {owner && (
              <>
                <a href="?area=agenda">Fila de espera · {ws.waitlist.length}</a>
                <p>
                  <a href="?area=clube">
                    Assinaturas em atraso · {ws.clubMembers.filter((m) => m.status === "PAST_DUE").length}
                  </a>
                </p>
              </>
            )}
          </section>
          <section>
            <h2>Novas reservas · 24 h</h2>
            <Refresh ids={appointments.map((a) => a.id)} />
            {!appointments.length && <p>Nenhuma nova reserva futura.</p>}
            {appointments.map((a) => (
              <article key={a.id}>
                {date(a.startsAt)} · {clock(a.startsAt)} · {a.service?.name}
              </article>
            ))}
          </section>
        </>
      );
    }
    if (area === "seguranca") {
      const devices =
        session.type === "TENANT"
          ? await prisma.tenantDevice.findMany({
              where: { userId: actor, revoked: false, expires: { gt: now } },
              orderBy: { created: "desc" },
            })
          : [];
      const factor = await prisma.centralItem.findUnique({
        where: { shop_kind_subject: { shop, subject: actor, kind: "factor" } },
      });
      const logs = await prisma.adminAuditLog.findMany({
        where: {
          ...scope,
          ...(!owner
            ? {
                adminEmail: session.email,
                action: { in: ["SECOND_FACTOR_DENIED", "FACTOR_ENABLED", "FACTOR_DISABLED"] },
              }
            : {}),
        },
        orderBy: { createdAt: "desc" },
        take: 25,
        select: { createdAt: true, action: true, id: true },
      });
      return (
        <>
          {session.type === "TENANT" && (
            <>
              <section>
                <h2>Meus dispositivos</h2>
                {devices.map((d) => (
                  <article key={d.id}>
                    {date(d.created)} · {clock(d.created)}
                    <p>{d.agent}</p>
                    {session.device === d.id ? (
                      "Sessão atual"
                    ) : (
                      <form action={action}>
                        <input type="hidden" name="id" value={d.id} />
                        <button name="op" value="revoke">
                          Encerrar sessão
                        </button>
                      </form>
                    )}
                  </article>
                ))}
              </section>
              <section>
                <h2>Verificação em duas etapas</h2>
                <p>
                  {factor
                    ? JSON.parse(factor.data).length + " códigos restantes. Renove antes do último login."
                    : "Desativada"}
                </p>
                <Codes tenant={tenant} required={!!factor && JSON.parse(factor.data).length > 0} />
              </section>
            </>
          )}
          <section>
            <h2>Atividade recente</h2>
            {owner && <a href={base + "/grupos-acesso"}>Permissões da equipe</a>}
            {logs.map((l) => (
              <article key={l.id}>
                {date(l.createdAt)} · {clock(l.createdAt)} ·{" "}
                {l.action === "SECOND_FACTOR_DENIED" ? "Alerta de acesso com código inválido" : l.action}
              </article>
            ))}
          </section>
        </>
      );
    }
    if (area === "academy") {
      const courses = await prisma.centralItem.findMany({
        where: { shop, kind: "course" },
        orderBy: { created: "asc" },
      });
      const passes = await prisma.centralItem.findMany({ where: { shop, kind: "pass", actor } });
      const user = await prisma.shopUser.findFirst({
        where: { ...scope, id: actor },
        select: { name: true },
      });
      return (
        <>
          <section>
            <h2>
              Biblioteca · {passes.length}/{courses.length} concluídos
            </h2>
            {ws.training
              .filter((t) => t.active && safeUrl(t.url))
              .map((t) => (
                <p key={t.id}>
                  <a href={safeUrl(t.url)}>{t.title}</a>
                </p>
              ))}
            {!courses.length && <p>Nenhuma prova publicada.</p>}
          </section>
          {courses.map((c) => {
            const item = JSON.parse(c.data),
              pass = passes.find((p) => p.subject === actor + "/" + c.subject);
            return (
              <section key={c.id}>
                <small>{item.track}</small>
                <h2>{item.title}</h2>
                <p>{item.manual}</p>
                {item.url && <a href={item.url}>Abrir aula</a>}
                {pass ? (
                  <article data-certificate="">
                    <h2>Certificado de conclusão</h2>
                    <p>
                      {business} certifica que {user?.name || session.email} concluiu {item.title} em{" "}
                      {date(pass.created)}.
                    </p>
                    <small>{pass.id}</small>
                    <Print />
                  </article>
                ) : (
                  <form action={action}>
                    <input type="hidden" name="id" value={c.subject} />
                    <label>
                      {item.question}
                      <select name="answer" required defaultValue="">
                        <option disabled value="">
                          Escolher
                        </option>
                        <option value="a">{item.a}</option>
                        <option value="b">{item.b}</option>
                      </select>
                    </label>
                    <button value="answer" name="op">
                      Enviar resposta
                    </button>
                  </form>
                )}
              </section>
            );
          })}
          {owner && (
            <section>
              <h2>Publicar curso</h2>
              <form action={action}>
                <input name="track" placeholder="Trilha" defaultValue="Integração" />
                <input name="title" placeholder="Título" required />
                <input name="url" type="url" placeholder="Link do vídeo (HTTPS)" />
                <textarea name="manual" placeholder="Manual" maxLength={1000} required />
                <input name="question" placeholder="Pergunta da prova" required />
                <input name="a" placeholder="Alternativa A" required />
                <input name="b" placeholder="Alternativa B" required />
                <label>
                  Gabarito
                  <select name="answer">
                    <option value="a">A</option>
                    <option value="b">B</option>
                  </select>
                </label>
                <button value="course" name="op">
                  Publicar
                </button>
              </form>
            </section>
          )}
        </>
      );
    }
    if (area === "profissional" && session.type === "TENANT") {
      const can = hasStaffPermission(session.role, ws.rolePermissions, "VIEW_COMMISSIONS");
      const appointments = await prisma.appointment.findMany({
        where: {
          ...scope,
          barberId: actor,
          startsAt: { gte: start, lt: end },
          status: { not: "CANCELED" },
        },
        orderBy: { startsAt: "asc" },
        select: {
          id: true,
          startsAt: true,
          service: { select: { name: true } },
          customer: { select: { name: true } },
          status: true,
        },
      });
      const first = new Date(today.slice(0, 7) + "-01T00:00:00-03:00");
      const rate =
        ws.commissionRules.find((r) => r.userId === actor)?.percent ?? ws.settings.defaultCommissionPercent;
      const commission = can
        ? await calculateCommission(
            prisma,
            shop,
            actor,
            first,
            now,
            ws.settings.defaultCommissionPercent,
            rate,
            ws.serviceCommissionOverrides,
            ws.deductions,
            { workspace: ws },
          )
        : null;
      const payments = can
        ? await prisma.commissionPayment.findMany({
            where: { ...scope, userId: actor },
            orderBy: { paidAt: "desc" },
            take: 12,
          })
        : [];
      const transferred = ws.commandPayments
        .filter((p) => p.serviceSettlement?.userId === actor && new Date(p.paidAt) >= first)
        .reduce((t, p) => t + (p.serviceSettlement?.cents ?? 0), 0);
      const tips = can
        ? (
            await prisma.centralItem.findMany({
              where: { shop, kind: "tipSettled", actor, created: { gte: first } },
              select: { data: true },
            })
          ).reduce((t, x) => t + Number(x.data), 0)
        : 0;
      const ratings = await prisma.centralItem.findMany({
        where: { shop, kind: "rating", actor },
        orderBy: { created: "desc" },
        take: 6,
      });
      const board = hasStaffPermission(session.role, ws.rolePermissions, "VIEW_REPORTS")
        ? await prisma.appointment.groupBy({
            by: ["barberId"],
            where: {
              ...scope,
              status: "COMPLETED",
              startsAt: { gte: first, lte: now },
              barberId: { not: null },
            },
            _count: true,
          })
        : [];
      const rank = board.find((r) => r.barberId === actor);
      const reviews = [
        ...ws.reviews.filter((r) => r.barberId === actor),
        ...ratings.map((r) => ({
          id: r.id,
          score: JSON.parse(r.data).score,
          comment: "Totem · " + date(r.created),
        })),
      ];
      const leaves = await prisma.centralItem.findMany({
        where: { shop, kind: "leave", actor },
        orderBy: { created: "desc" },
        take: 6,
      });
      return (
        <>
          <section>
            <h2>Minha agenda · {appointments.length}</h2>
            <Refresh ids={appointments.map((a) => a.id)} />
            {appointments.map((a) => (
              <article key={a.id}>
                {clock(a.startsAt)} · {a.customer?.name}{" "}
                <p>
                  {a.service?.name} · {APPOINTMENT_LABELS[a.status]}
                </p>
              </article>
            ))}
          </section>
          <section>
            {rank && (
              <p>
                Minha posição em atendimentos no mês ·{" "}
                {board.filter((r) => r._count > rank._count).length + 1}º de {board.length}
              </p>
            )}
            <h2>Avaliações recentes</h2>
            {reviews.slice(-6).map((r) => (
              <article key={r.id}>
                {r.score}/5 · {r.comment}
              </article>
            ))}
            <h2>Solicitar folga</h2>
            <form action={action}>
              <input aria-label="Dia da folga" name="id" type="date" required min={today} />
              <input name="note" placeholder="Observação" />
              <button name="op" value="leave">
                Enviar ao proprietário
              </button>
            </form>
            {leaves.map((l) => (
              <p key={l.id}>
                {JSON.parse(l.data).date} · {JSON.parse(l.data).status || "Solicitada"}
              </p>
            ))}
          </section>
          {can && (
            <section data-money="">
              <h2>Apuração do mês</h2>
              <p>
                {money(Number(commission?.net || 0))} · antes do pote de assinaturas e dos pagamentos
                anteriores
              </p>
              <h2>Bônus de assinaturas</h2>
              <p>{money(Number(commission?.categories.SUBSCRIPTION || 0))} · já incluído na apuração</p>
              {(ws.subscriptionCommissionTiers[actor] || []).map((tier, i) => (
                <p key={i}>
                  A partir de {money(tier.min)} · {tier.percent}%
                </p>
              ))}
              <p>Comissões já repassadas pelo totem neste mês · {money(transferred / 100)}</p>
              <h2>Gorjetas repassadas pelo totem</h2>
              <p>{money(tips / 100)} · já transferidas separadamente pelo provedor</p>
              <h2>Comissões pagas</h2>
              <a href={base + "/comissoes"}>Consultar apuração</a>
              {payments.map((p) => (
                <article key={p.id}>
                  {date(p.paidAt)} · {money(+p.net)}
                </article>
              ))}
            </section>
          )}
          {can && (
            <div data-money="" style={{ gridColumn: "1/-1" }}>
              <PersonalPerformance
                shopId={shop}
                professionalId={actor}
                workspace={ws}
                features={features}
              />
            </div>
          )}
        </>
      );
    }
    if (!owner) return null;
    if (area === "totem" && pro) {
      const units = await prisma.barberShopUnit.findMany({
        where: { ...scope, active: true },
        select: { id: true, name: true },
      });
      const configs = readTotems(features);
      return Promise.all(
        units.map(async (u) => {
          const config = configs[u.id],
            d = await display(shop, u.id),
            url = config?.enabled ? totemPath(tenant, u.id, config.token) : "";
          return (
            <section key={u.id}>
              <h2>{u.name}</h2>
              <a href={base + "/totem"}>Escolher layout e identidade</a>
              {url ? (
                <nav>
                  <a href={url}>Totem</a>
                  <a href={url + "/tv"}>Abrir TV</a>
                </nav>
              ) : (
                <p>Ative o totem desta unidade.</p>
              )}
              <form action={action}>
                <input type="hidden" name="id" value={u.id} />
                <label>
                  Mensagem da tela de descanso
                  <input name="headline" defaultValue={d.headline} />
                </label>
                <label>
                  Imagens ou vídeos MP4 e WebM · até seis links HTTPS, um por linha
                  <textarea name="media" defaultValue={d.media.join("\n")} maxLength={1000} />
                </label>
                <label>
                  Fonte
                  <select name="font" defaultValue={d.font}>
                    <option value="inherit">Original</option>
                    <option value="sans-serif">Sem serifa</option>
                    <option value="serif">Clássica</option>
                    <option value="monospace">Monoespaçada</option>
                  </select>
                </label>
                <label>
                  QR de agendamento · página pública
                  <input name="booking" type="url" pattern="https://.*" defaultValue={d.booking} />
                </label>
                <label>
                  QR de assinatura
                  <input name="club" type="url" pattern="https://.*" defaultValue={d.club} />
                </label>
                <button name="op" value="display">
                  Salvar nesta filial
                </button>
              </form>
            </section>
          );
        }),
      );
    }
    if (area === "agenda") {
      const chosen =
        /^\d{4}-\d{2}-\d{2}$/.test(q.date || "") && Number.isFinite(Date.parse(q.date!)) ? q.date! : today;
      const focusDay = new Date(chosen + "T00:00:00-03:00");
      const permits = await prisma.centralItem.findMany({
        where: { shop, kind: "reserve" },
        select: { subject: true },
      });
      const apps = await prisma.appointment.findMany({
        where: { ...scope, startsAt: { gte: focusDay, lt: new Date(+focusDay + day) } },
        orderBy: { startsAt: "asc" },
        include: {
          barber: { select: { name: true } },
          customer: { select: { name: true } },
          service: { select: { name: true } },
          command: { select: { id: true } },
        },
      });
      const requests = await prisma.centralItem.findMany({
        where: {
          shop,
          OR: [
            { kind: "advance", subject: { in: apps.map((a) => a.id) } },
            { kind: "deposit", subject: { in: apps.map((a) => a.id) } },
            { kind: "tip", subject: { in: apps.flatMap((a) => (a.command ? [a.command.id] : [])) } },
          ],
        },
      });
      const leaves = await prisma.centralItem.findMany({
        where: { shop, kind: "leave" },
        orderBy: { created: "desc" },
        take: 20,
      });
      const users = await prisma.shopUser.findMany({ where: scope, select: { id: true, name: true } });
      return (
        <>
          <section>
            <form>
              <input type="hidden" name="area" value="agenda" />
              <label>
                Data
                <input name="date" type="date" defaultValue={chosen} />
              </label>
              <button>Consultar</button>
            </form>
            <h2>
              {date(focusDay)} · {apps.filter((a) => a.status === "NO_SHOW").length} faltas
            </h2>
            {apps.map((a) => {
              const delay = Math.max(0, Math.floor((+now - +a.startsAt) / 60000));
              const prev = apps.filter(
                (b) =>
                  a.barberId &&
                  b.barberId === a.barberId &&
                  b.startsAt < a.startsAt &&
                  ["IN_SERVICE", "CHECKED_IN"].includes(b.status),
              );
              const expected = prev.reduce(
                (t, b) =>
                  b.status === "IN_SERVICE"
                    ? Math.max(t, +(b.endsAt || b.startsAt))
                    : t + Math.max(0, +(b.endsAt || b.startsAt) - +b.startsAt),
                +now,
              );
              const tip = requests.find((r) => r.kind === "tip" && r.subject === a.command?.id),
                deposit = requests.find((r) => r.kind === "deposit" && r.subject === a.id);
              const advance = requests.find((r) => r.kind === "advance" && r.subject === a.id);
              const amount = deposit ? JSON.parse(deposit.data).cents / 100 : 0;
              return (
                <article key={a.id}>
                  {clock(a.startsAt)} · {a.customer?.name} · {a.service?.name}
                  <p>
                    {a.barber?.name} · {APPOINTMENT_LABELS[a.status]}
                  </p>
                  {delay > 0 && ["CHECKED_IN", "CONFIRMED", "SCHEDULED"].includes(a.status) && (
                    <small>{delay} min após o horário previsto</small>
                  )}
                  {a.startsAt > now &&
                    expected > +a.startsAt &&
                    ["SCHEDULED", "CONFIRMED", "CHECKED_IN"].includes(a.status) && (
                      <p>Atraso estimado pela fila · {Math.ceil((expected - +a.startsAt) / 60000)} min</p>
                    )}
                  {tip && JSON.parse(tip.data).cents > 0 && (
                    <p data-money="">
                      Gorjeta sugerida · {money(JSON.parse(tip.data).cents / 100)} · confirmar no caixa
                    </p>
                  )}
                  {!advance && ["SCHEDULED", "CONFIRMED"].includes(a.status) && (
                    <details data-money="">
                      <summary>Sinal previsto · {money(amount)}</summary>
                      <form action={action}>
                        <input name="id" type="hidden" value={a.id} />
                        <label>
                          Valor a solicitar (R$)
                          <input
                            name="amount"
                            type="number"
                            min="0"
                            step="0.01"
                            defaultValue={amount}
                            required
                          />
                        </label>
                        <small>Não gera cobrança nem baixa automática.</small>
                        <button name="op" value="deposit">
                          Salvar sinal
                        </button>
                      </form>
                    </details>
                  )}
                  {(advance || amount > 0) &&
                    ["SCHEDULED", "CONFIRMED", "CHECKED_IN", "IN_SERVICE"].includes(a.status) && (
                      <details data-money="">
                        <summary>
                          {advance
                            ? "Sinal recebido · " + money(JSON.parse(advance.data).cents / 100)
                            : "Confirmar entrada do sinal"}
                        </summary>
                        <form action={action}>
                          <input type="hidden" name="id" value={a.id} />
                          <input
                            type="hidden"
                            name="expected"
                            value={advance ? JSON.parse(advance.data).cents : Math.round(amount * 100)}
                          />
                          <input
                            name="reference"
                            minLength={5}
                            required
                            placeholder="Identificador bancário único"
                          />
                          <label>
                            <input type="checkbox" required name="verified" />
                            Conferi o comprovante da {advance ? "devolução" : "transferência recebida"}.
                          </label>
                          <button name="op" value={advance ? "returned" : "received"}>
                            {advance ? "Registrar devolução" : "Registrar recebimento"}
                          </button>
                        </form>
                      </details>
                    )}
                  {pro &&
                    ["SCHEDULED", "CONFIRMED"].includes(a.status) &&
                    a.startsAt > now &&
                    ws.waitlist
                      .filter((w) => compatible(w, a))
                      .map((w) => {
                        const enrolled = permits.some((r) => r.subject === a.id + "/" + w.id);
                        return (
                          <details key={w.id}>
                            <summary>
                              {enrolled ? "Encaixe autorizado" : "Se houver cancelamento"} ·{" "}
                              {w.customerName}
                            </summary>
                            <form action={action}>
                              <input type="hidden" name="id" value={a.id} />
                              <input type="hidden" name="waiting" value={w.id} />
                              {!enrolled && (
                                <label>
                                  <input type="checkbox" name="consent" required />O cliente da fila
                                  autorizou a reserva automática deste horário com este profissional.
                                </label>
                              )}
                              <button name="op" value={enrolled ? "withdraw" : "reserve"}>
                                {enrolled ? "Revogar autorização" : "Ativar encaixe automático"}
                              </button>
                            </form>
                          </details>
                        );
                      })}
                  {pro && a.status === "CHECKED_IN" && (
                    <form action={action}>
                      <input name="id" type="hidden" value={a.id} />
                      <button name="op" value="call">
                        Chamar na TV · {ticket(a.id)}
                      </button>
                    </form>
                  )}
                  {pro && a.customerId && ["SCHEDULED", "CONFIRMED", "COMPLETED"].includes(a.status) && (
                    <details>
                      <summary>Repetir serviço principal</summary>
                      <form action={action}>
                        <input name="id" type="hidden" value={a.id} />
                        <label>
                          Semanas seguintes · requer totem ativo
                          <select name="count">
                            {[1, 2, 3, 4].map((i) => (
                              <option key={i}>{i}</option>
                            ))}
                          </select>
                        </label>
                        <button name="op" value="repeat">
                          Confirmar reservas
                        </button>
                      </form>
                    </details>
                  )}
                  {a.status === "CANCELED" &&
                    a.startsAt > now &&
                    ws.waitlist
                      .filter(
                        (w) =>
                          w.requestedDate === chosen &&
                          (!w.serviceId || w.serviceId === a.serviceId) &&
                          (!w.barberId || w.barberId === a.barberId) &&
                          (!w.unitId || w.unitId === a.unitId),
                      )
                      .map((w) => (
                        <details key={w.id}>
                          <summary>
                            Possível encaixe · {w.customerName} · {w.phone}
                          </summary>
                          {pro && (
                            <form action={action}>
                              <input type="hidden" name="id" value={a.id} />
                              <input type="hidden" name="waiting" value={w.id} />
                              <label>
                                <input type="checkbox" name="approved" required />
                                Cliente confirmou o horário e o profissional
                              </label>
                              <button name="op" value="fill">
                                Reservar e retirar da fila
                              </button>
                            </form>
                          )}
                        </details>
                      ))}
                </article>
              );
            })}
            <a href={base + "/agenda"}>Abrir agenda</a>
          </section>
          <section>
            <h2>Folgas solicitadas</h2>
            {leaves.map((l) => (
              <article key={l.id}>
                {users.find((u) => u.id === l.actor)?.name} · {JSON.parse(l.data).date}
                <p>{JSON.parse(l.data).note}</p>
                {!JSON.parse(l.data).status || JSON.parse(l.data).status === "Solicitada" ? (
                  <form action={action}>
                    <input type="hidden" name="id" value={l.id} />
                    <button name="op" value="approveLeave">
                      Aprovar e bloquear agenda
                    </button>
                    <button name="op" value="denyLeave">
                      Recusar
                    </button>
                  </form>
                ) : (
                  JSON.parse(l.data).status
                )}
              </article>
            ))}
          </section>
        </>
      );
    }
    if (area === "clientes") {
      const page = Math.max(1, Math.min(10000, Math.trunc(Number(q.page)) || 1));
      const perPage = 30;
      const href = (num: number) =>
        "?" +
        new URLSearchParams({
          area: "clientes",
          q: String(q.q || ""),
          filter: String(q.filter || ""),
          page: String(num),
        });
      const list = await customerPage(shop, String(q.q || ""), String(q.filter || ""), page, now);
      const customers = list.slice(0, perPage);
      const selected = customers.find((c) => c.id === q.id);
      const profile =
        selected &&
        (await prisma.centralItem.findUnique({
          where: { shop_kind_subject: { shop, kind: "profile", subject: selected.id } },
        }));
      const data = profile ? JSON.parse(profile.data) : {};
      const history = selected
        ? await prisma.appointment.findMany({
            where: { ...scope, customerId: selected.id },
            orderBy: { startsAt: "desc" },
            take: 15,
            select: { id: true, status: true, startsAt: true, service: { select: { name: true } } },
          })
        : [];
      return (
        <>
          <section>
            <h2>Carteira · página {page}</h2>
            <form>
              <input type="hidden" name="area" value="clientes" />
              <input name="q" placeholder="Nome" defaultValue={q.q} />
              <select name="filter" aria-label="Segmento" defaultValue={q.filter}>
                <option value="">Todos</option>
                {["VIP", "Recorrente", "Novo", "Inativo"].map((f) => (
                  <option key={f}>{f}</option>
                ))}
              </select>
              <button>Filtrar</button>
            </form>
            <p>VIP a partir de seis comandas fechadas. Inativo após 60 dias sem retorno.</p>
            {customers.map((c) => {
              const { count, tag } = c;
              return (
                <article key={c.id}>
                  <a href={href(page) + "&id=" + c.id}>{c.name}</a> · {tag}
                  <p>
                    {count} comandas · <span data-money="">{money(Number(c.amount))}</span>
                    {count > 1 && c.first && c.last && (
                      <small>
                        {" "}
                        · intervalo médio de {Math.round((+c.last - +c.first) / (day * (count - 1)))} dias
                      </small>
                    )}
                  </p>
                </article>
              );
            })}
            <nav>
              {page > 1 && <a href={href(page - 1)}>Anterior</a>}
              {list.length > perPage && <a href={href(page + 1)}>Próxima</a>}
            </nav>
          </section>
          {pro && (
            <section>
              <h2>Campanhas segmentadas</h2>
              <form action={saveCampaign}>
                <input type="hidden" name="tenantCode" value={tenant} />
                <input name="title" placeholder="Nome da campanha" required minLength={2} />
                <select name="audience" aria-label="Público">
                  <option value="INACTIVE_60">Inativos há 60 dias</option>
                  <option value="INACTIVE_30">Inativos há 30 dias</option>
                  <option value="INACTIVE_90">Inativos há 90 dias</option>
                  <option value="CLUB">Clube</option>
                  <option value="BIRTHDAY">Aniversariantes</option>
                </select>
                <textarea name="message" required minLength={2} maxLength={1200} placeholder="Mensagem" />
                <button>Criar campanha ativa</button>
              </form>
            </section>
          )}
          {selected && (
            <section>
              <h2>{selected.name}</h2>
              {data.photo && (
                <img src={data.photo} width="100" referrerPolicy="no-referrer" alt="Referência de corte" />
              )}
              <form action={action}>
                <input name="id" type="hidden" value={selected.id} />
                <label>
                  Foto autorizada · HTTPS
                  <input type="url" name="photo" defaultValue={data.photo} />
                </label>
                <label>
                  Preferências
                  <textarea name="notes" maxLength={1000} defaultValue={data.notes} />
                </label>
                <button name="op" value="profile">
                  Salvar preferências
                </button>
              </form>
              <p>
                Indicações recompensadas ·{" "}
                {
                  ws.loyaltyReferrals.filter((r) => r.referrerId === selected.id && r.status === "REWARDED")
                    .length
                }
              </p>
              {history.map((a) => (
                <article key={a.id}>
                  {date(a.startsAt)} · {a.service?.name} · {APPOINTMENT_LABELS[a.status]}
                </article>
              ))}
            </section>
          )}
        </>
      );
    }
    if (area === "clube") {
      const recoverySetting = await prisma.centralItem.findUnique({
        where: { shop_kind_subject: { shop, kind: "recovery", subject: "club" } },
      });
      const { readAutomationConfig } = await import("@/lib/gromma-ai/automation-config");
      const { readGrommaAiSettings } = await import("@/lib/gromma-ai/barbershop-settings");
      const available =
        process.env.GROMMA_RECOVERY_DAILY === "true" &&
        process.env.GROMMA_AI_AUTOMATIONS_ENABLED === "true" &&
        readGrommaAiSettings(features).automations.delinquency &&
        !!readAutomationConfig(features).templates.delinquency;
      const pending = await prisma.financialEntry.findMany({
        where: {
          ...scope,
          id: { in: ws.clubCharges.map((c) => c.entryId) },
          status: "PENDING",
          type: "RECEIVABLE",
        },
        orderBy: { dueDate: "asc" },
        select: { id: true, dueDate: true, amount: true, unitId: true },
      });
      const members = ws.clubMembers.map((m) => effectiveClubMember(m, now)),
        active = members.filter((m) => m.status === "ACTIVE"),
        due = members.filter((m) => m.status === "PAST_DUE");
      const cohort = members.filter(
        (m) =>
          new Date(m.startedAt) < since &&
          (!m.canceledAt || new Date(m.canceledAt) >= since) &&
          !(m.status === "CANCELED" && !m.canceledAt),
      );
      const lost = cohort.filter((m) => m.status === "CANCELED").length;
      const groups = await prisma.centralItem.findMany({
        where: { shop, kind: "clubGroup" },
        orderBy: { created: "desc" },
      });
      const people = await prisma.customer.findMany({
        where: { ...scope, id: { in: ws.clubMembers.map((m) => m.customerId) } },
        select: { id: true, name: true },
      });
      return (
        <>
          <section>
            <h2>Clube · {active.length} ativos</h2>
            {pro && (
              <details>
                <summary>Recuperação de mensalidades</summary>
                <p>
                  {available
                    ? "Agendamento configurado. A entrega depende da conexão com a Meta."
                    : "Confira a automação de inadimplência, o modelo aprovado e o agendamento no servidor."}
                </p>
                <form action={action}>
                  <label>
                    <input
                      name="consent"
                      type="checkbox"
                      defaultChecked={!!recoverySetting && JSON.parse(recoverySetting.data).enabled}
                    />
                    Agendar lembretes de três em três dias para clientes com consentimento. Interromper após
                    a baixa.
                  </label>
                  <button name="op" value="recovery">
                    Salvar agendamento
                  </button>
                </form>
              </details>
            )}
            <p data-money="">
              Mensalidades previstas ·{" "}
              {money(
                active.reduce(
                  (s, m) => s + (ws.clubPlans.find((p) => p.id === m.planId)?.monthlyAmount ?? 0),
                  0,
                ),
              )}
            </p>
            <p>
              {due.length} em atraso · {ws.clubMembers.filter((m) => m.status === "PAUSED").length} pausados
              · {members.filter((m) => m.status === "CANCELED").length} cancelados
            </p>
            <p>
              Retenção em 30 dias ·{" "}
              {cohort.length ? ((1 - lost / cohort.length) * 100).toFixed(1) + "%" : "Sem base"} · {lost}{" "}
              cancelamentos entre {cohort.length} contratos anteriores com histórico
            </p>
            <a href={base + "/assinantes"}>Gerenciar assinantes</a>
            {due.map((m) => (
              <article key={m.id}>
                {people.find((c) => c.id === m.customerId)?.name} · {m.nextBillingAt}
              </article>
            ))}
          </section>
          <section>
            <h2>Famílias e empresas</h2>
            <p>
              Reúna assinaturas para acompanhar o grupo. As cobranças e os benefícios continuam individuais.
            </p>
            {groups.map((g) => {
              const group = JSON.parse(g.data) as { name: string; mode: string; ids: string[] };
              const linked = members.filter((m) => group.ids.includes(m.id));
              const bills = pending.filter((b) =>
                ws.clubCharges.some((c) => c.entryId === b.id && group.ids.includes(c.memberId)),
              );
              return (
                <details key={g.id}>
                  <summary>
                    {group.name} · {linked.length} pessoas
                  </summary>
                  <p>{group.mode}</p>
                  {!!bills.length && (
                    <details data-money="">
                      <summary>
                        Receber em grupo · {money(bills.reduce((sum, b) => sum + Number(b.amount), 0))} em
                        aberto
                      </summary>
                      <form action={action}>
                        <input type="hidden" name="id" value={g.subject} />
                        <p>
                          Marque as mensalidades de uma única unidade pagas pela mesma transferência.
                          Cobranças já iniciadas no provedor não podem ser baixadas aqui.
                        </p>
                        {bills.map((b) => (
                          <label key={b.id}>
                            <input type="checkbox" name="bill" value={b.id} />
                            {
                              people.find(
                                (p) => p.id === ws.clubCharges.find((c) => c.entryId === b.id)?.customerId,
                              )?.name
                            }{" "}
                            · {b.dueDate ? date(b.dueDate) : "Sem vencimento"} · {money(Number(b.amount))}
                          </label>
                        ))}
                        <input
                          type="number"
                          step="0.01"
                          required
                          min="0.01"
                          name="amount"
                          placeholder="Total transferido (R$)"
                        />
                        <input
                          required
                          name="reference"
                          minLength={5}
                          placeholder="Identificador bancário único"
                        />
                        <label>
                          <input type="checkbox" required name="verified" />
                          Conferi o crédito no banco
                        </label>
                        <button name="op" value="receiveGroup">
                          Baixar selecionadas
                        </button>
                      </form>
                    </details>
                  )}
                  {linked.map((m) => (
                    <p key={m.id}>
                      {people.find((p) => p.id === m.customerId)?.name} ·{" "}
                      {ws.clubPlans.find((p) => p.id === m.planId)?.name}
                    </p>
                  ))}
                  <p data-money="">
                    Mensalidades ativas ·{" "}
                    {money(
                      linked
                        .filter((m) => m.status === "ACTIVE")
                        .reduce(
                          (t, m) => t + (ws.clubPlans.find((p) => p.id === m.planId)?.monthlyAmount ?? 0),
                          0,
                        ),
                    )}
                  </p>
                  <form action={action}>
                    <input type="hidden" name="id" value={g.subject} />
                    <button name="op" value="ungroup">
                      Desfazer grupo e manter assinaturas
                    </button>
                  </form>
                </details>
              );
            })}
            <form action={action}>
              <input name="name" required placeholder="Família ou empresa" />
              <select name="mode" aria-label="Tipo de grupo">
                <option>Familiar</option>
                <option>Empresarial</option>
              </select>
              <label>
                Selecione pelo menos dois contratos
                <select multiple name="members" required>
                  {active.map((m) => (
                    <option value={m.id} key={m.id}>
                      {people.find((p) => p.id === m.customerId)?.name} ·{" "}
                      {ws.clubPlans.find((p) => p.id === m.planId)?.name}
                    </option>
                  ))}
                </select>
              </label>
              <button name="op" value="group">
                Agrupar
              </button>
            </form>
          </section>
          <section>
            <h2>Carteirinhas e planos</h2>
            {members
              .filter((m) => ["PAUSED", "ACTIVE"].includes(m.status))
              .map((m) => (
                <details key={m.id}>
                  <summary>{people.find((c) => c.id === m.customerId)?.name}</summary>
                  {m.status === "ACTIVE" ? (
                    <QR
                      label={ws.clubPlans.find((p) => p.id === m.planId)?.name || "Clube"}
                      value={"GROMMA:" + m.id}
                    />
                  ) : (
                    "Plano pausado"
                  )}
                  <small>Identificador para conferência. Verifique o status antes do resgate.</small>
                  <form action={updateClubMemberStatus}>
                    <input type="hidden" name="tenantCode" value={tenant} />
                    <input type="hidden" name="memberId" value={m.id} />
                    <input required minLength={5} placeholder="Motivo" name="reason" />
                    <button name="action" value={m.status === "PAUSED" ? "activate" : "pause"}>
                      {m.status === "PAUSED" ? "Reativar" : "Congelar"}
                    </button>
                  </form>
                  <form action={changeClubMemberPlan}>
                    <input type="hidden" name="tenantCode" value={tenant} />
                    <input type="hidden" name="memberId" value={m.id} />
                    <select name="planId" aria-label="Novo plano" defaultValue="" required>
                      <option value="">Escolha o plano</option>
                      {ws.clubPlans
                        .filter((p) => p.active && p.id !== m.planId)
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                    </select>
                    <input required minLength={5} placeholder="Motivo da troca" name="reason" />
                    <button>Solicitar troca de plano</button>
                  </form>
                </details>
              ))}
          </section>
        </>
      );
    }
    const monthBegin = new Date(today.slice(0, 7) + "-01T00:00:00-03:00");
    const entries = await prisma.financialEntry.findMany({
      where: {
        ...scope,
        status: "PAID",
        paidAt: { gte: area === "financeiro" ? since : new Date(Math.min(+monthBegin, +since)), lte: now },
      },
      select: { type: true, amount: true, paidAt: true, category: true },
    });
    const ledger = entries.map((e) => ({
      day: dayKey(e.paidAt!),
      value: (e.type === "RECEIVABLE" ? 1 : -1) * Number(e.amount),
    }));
    const income = ledger.reduce((s, e) => s + Math.max(0, e.value), 0),
      cost = ledger.reduce((s, e) => s - Math.min(0, e.value), 0);
    const monday = dayKey(new Date(+start - ((start.getUTCDay() + 6) % 7) * day));
    const week = ledger.filter((e) => e.day >= monday).reduce((s, e) => s + e.value, 0),
      received = ledger.filter((e) => e.day === today && e.value > 0).reduce((s, e) => s + e.value, 0);
    if (area === "financeiro") {
      const splitOptions = await prisma.centralItem.findMany({ where: { shop, kind: "splitOpt" } });
      const bankUnits = await prisma.barberShopUnit.findMany({
        where: { ...scope, active: true },
        select: { id: true, name: true },
      });
      const links = await prisma.centralItem.findMany({
        where: { shop, kind: "bankMatch" },
        orderBy: { created: "desc" },
        take: 10,
      });
      const accrual = await prisma.financialEntry.findMany({
        where: {
          ...scope,
          status: { not: "CANCELED" },
          OR: [
            { dueDate: { gte: monthBegin, lte: now } },
            { dueDate: null, createdAt: { gte: monthBegin, lte: now } },
          ],
        },
        select: { type: true, amount: true, category: true },
      });
      const payments = await prisma.centralItem.findMany({
        where: { shop, kind: "counter" },
        orderBy: { created: "desc" },
      });

      const groups = new Map(
        ws.financialCategories
          .filter((c) => c.type !== "RECEIVABLE")
          .flatMap(
            (c) =>
              [
                [c.name, c.classification],
                [c.id, c.classification],
              ] as const,
          ),
      );
      const accrued = statement(
        accrual.map((r) => ({
          value: Number(r.amount) * (r.type === "PAYABLE" ? -1 : 1),
          group: groups.get(r.category) || "GENERAL",
        })),
      );
      const totals = statement(
        ledger.map((r, i) => ({ ...r, group: groups.get(entries[i].category) || "GENERAL" })),
      );
      const services = await prisma.service.findMany({
        where: { ...scope, active: true },
        select: { id: true, name: true, price: true },
        orderBy: { name: "asc" },
      });
      return (
        <div data-money="" className={styles.grid} style={{ gridColumn: "1/-1" }}>
          <section>
            <h2>Caixa realizado · 30 dias</h2>
            {pro && (
              <details>
                <summary>Repasse automático por filial</summary>
                <p>
                  Usa o percentual do profissional no pagamento de um único serviço. Comandas mistas ou com
                  saldo insuficiente seguem para a apuração normal. O repasse exige habilitação no provedor.
                </p>
                {bankUnits.map((u) => (
                  <form key={u.id} action={action}>
                    <input type="hidden" value={u.id} name="id" />
                    <label>
                      <input
                        type="checkbox"
                        name="consent"
                        defaultChecked={splitOptions.some(
                          (o) => o.subject === u.id && JSON.parse(o.data).enabled,
                        )}
                      />
                      {u.name}
                    </label>
                    <button name="op" value="splitOpt">
                      Salvar preferência
                    </button>
                  </form>
                ))}
              </details>
            )}
            {payments
              .filter((p) => !JSON.parse(p.data).paid)
              .map((p) => {
                const order = JSON.parse(p.data);
                return (
                  <form key={p.id} action={reviewCounter}>
                    <p>
                      Comanda {ticket(p.subject)} · {money(order.ctx.amountCents / 100)} · aguardando
                      confirmação externa
                    </p>
                    <input type="hidden" name="tenantCode" value={tenant} />
                    <input type="hidden" name="unit" value={order.ctx.unitId} />
                    <input type="hidden" name="commandId" value={p.subject} />
                    <button>Consultar provedor e concluir</button>
                  </form>
                );
              })}
            <p>Entradas · {money(income)}</p>
            <p>Saídas · {money(cost)}</p>
            <p>Saldo · {money(income - cost)}</p>
            <h2>Projeção de saldo</h2>
            <small>Média diária dos lançamentos pagos, mantida constante.</small>
            {projection(income, cost, 30).map((p) => (
              <article key={p.period}>
                {p.period} dias · {money(p.total)}
              </article>
            ))}
          </section>
          <section>
            <h2>DRE gerencial · mês atual</h2>
            <p>
              Por vencimento até hoje ou data de criação quando não há vencimento. Inclui pendências e
              exclui cancelados.
            </p>
            <article>Receita · {money(accrued.income / 100)}</article>
            <article>
              Operação e comissões · {money((accrued.operating + accrued.commissions) / 100)}
            </article>
            <article>
              Margem · {money((accrued.income - accrued.commissions - accrued.operating) / 100)}
            </article>
            <article>Despesas fixas e outras · {money((accrued.fixed + accrued.other) / 100)}</article>
            <article>Resultado · {money(accrued.result / 100)}</article>
          </section>
          <section>
            <h2>Resultado gerencial · 30 dias</h2>
            <p>Regime de caixa, por classificação dos lançamentos pagos.</p>
            {(
              [
                ["Entradas", totals.income],
                ["Operação", -totals.operating],
                ["Comissões", -totals.commissions],
                ["Custos fixos", -totals.fixed],
                ["Demais saídas", -totals.other],
                ["Resultado", totals.result],
              ] as const
            ).map(([label, value]) => (
              <article key={label}>
                {label} · {money(value / 100)}
              </article>
            ))}
          </section>
          <section>
            <h2>Margem estimada por serviço</h2>
            <p>Preço de tabela menos custo direto e comissão de referência. Exclui impostos e descontos.</p>
            {services.map((service) => {
              const cost = ws.serviceCatalogSettings[service.id]?.costPrice,
                rate = ws.serviceCommissionOverrides[service.id] ?? ws.settings.defaultCommissionPercent;
              return (
                <article key={service.id}>
                  {service.name} ·{" "}
                  {cost == null
                    ? "Cadastre o custo direto"
                    : money(Number(service.price) * (1 - rate / 100) - cost)}
                  <small> · {rate}% de comissão</small>
                </article>
              );
            })}
          </section>
          <section>
            <h2>Conciliação bancária</h2>
            <p>
              Data, valor com sinal e identificador. Apenas movimentos pagos nos últimos 90 dias. Se houver
              duplicidade ou ambiguidade, nenhuma linha será vinculada.
            </p>
            <form action={action}>
              <select name="unit" required aria-label="Unidade">
                {bankUnits.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
              <textarea
                required
                maxLength={20000}
                name="csv"
                rows={5}
                placeholder="2026-12-20;45,00;REF-1024"
              />
              <label>
                <input required type="checkbox" name="verified" />
                Conferi os movimentos desta unidade
              </label>
              <button name="op" value="bank">
                Conciliar e salvar
              </button>
            </form>
            {links.map((l) => {
              const row = JSON.parse(l.data);
              return (
                <article key={l.id}>
                  {row.date} · {row.ref} · {money(row.signed / 100)}
                </article>
              );
            })}
          </section>
          <Sim ledger={ledger} />
        </div>
      );
    }
    const monthStart = dayKey(new Date(today.slice(0, 7) + "-01T00:00:00-03:00"));
    const totalsFor = (sinceDay: string, toDay: string) =>
      ledger
        .filter((row) => row.day >= sinceDay && row.day <= toDay)
        .reduce(
          (t, row) => ({
            incoming: t.incoming + Math.max(0, row.value),
            outgoing: t.outgoing - Math.min(0, row.value),
          }),
          { incoming: 0, outgoing: 0 },
        );
    const yesterday = dayKey(new Date(+start - day));
    const periods = {
      hoje: totalsFor(today, today),
      ontem: totalsFor(yesterday, yesterday),
      semana: totalsFor(monday, today),
      mes: totalsFor(monthStart, today),
    };
    const reportSetting = await prisma.centralItem.findUnique({
      where: { shop_kind_subject: { shop, kind: "daily", subject: actor } },
    });
    const lastReport = await prisma.grommaAiDelivery.findFirst({
      where: { ...scope, kind: "OWNER_REPORT", key: { startsWith: "OWNER_REPORT:" + actor + ":" } },
      orderBy: { createdAt: "desc" },
      select: { status: true, createdAt: true },
    });
    const { destination } = await import("@/lib/central-mail");
    const verified = destination(shop, actor);
    const ready =
      verified &&
      process.env.META_EMBEDDED_SIGNUP_APPROVED === "true" &&
      !!process.env.GROMMA_REPORT_TEMPLATE;
    const visits = await prisma.appointment.findMany({
      where: { ...scope, startsAt: { gte: since, lt: end }, status: { not: "CANCELED" } },
      select: { startsAt: true, status: true },
    });
    const hours = new Map<string, number>();
    for (const a of visits) {
      const h = clock(a.startsAt).slice(0, 2);
      hours.set(h, (hours.get(h) || 0) + 1);
    }
    const sorted = [...hours].sort((a, b) => a[1] - b[1]),
      risk = ws.clubMembers.filter(
        (m) => m.status === "PAST_DUE" || (m.cancelRequestedAt && m.status === "ACTIVE"),
      ).length;
    const quiet =
      sorted.length > 1
        ? "Teste uma oferta às " + sorted[0][0] + "h, a menor demanda entre horários registrados."
        : "Histórico insuficiente para recomendar um horário.";
    return (
      <>
        <section data-money="">
          <h2>Hoje · {date(now)}</h2>
          <p>Entradas · {money(received)}</p>
          <p>Saldo desde segunda · {money(week)}</p>
          <p>Caixa calculado pelos lançamentos pagos.</p>
          {session.type === "TENANT" && session.role === "OWNER" && (
            <details>
              <summary>WhatsApp diário · 9h</summary>
              <p>
                {ready
                  ? "Destino verificado · final " + verified.slice(-4)
                  : "Aguardando número verificado e modelo aprovado na Meta."}
              </p>
              <form action={action}>
                <label>
                  <input
                    type="checkbox"
                    name="confirm"
                    defaultChecked={reportSetting?.data === "true"}
                    disabled={!ready && reportSetting?.data !== "true"}
                  />
                  Autorizo receber o movimento financeiro do dia anterior no meu telefone de proprietário.
                </label>
                <button name="op" value="daily" disabled={!ready && reportSetting?.data !== "true"}>
                  Salvar preferência
                </button>
              </form>
              {lastReport && (
                <p>
                  Última tentativa · {date(lastReport.createdAt)} ·{" "}
                  {lastReport.status === "SENT" ? "Aceita pela Meta" : "Verificar entrega"}
                </p>
              )}
            </details>
          )}
          <Daily
            summary={[
              business + " · " + date(now),
              "Recebido hoje · " + money(received),
              "Saldo do dia · " +
                money(ledger.filter((r) => r.day === today).reduce((sum, r) => sum + r.value, 0)),
              "Atendimentos concluídos · " +
                visits.filter((v) => v.startsAt >= start && v.status === "COMPLETED").length,
              "Faltas · " + visits.filter((v) => v.startsAt >= start && v.status === "NO_SHOW").length,
              "Lista de espera · " + ws.waitlist.length,
              "Assinaturas para revisar · " + risk,
            ].join("\n")}
          />
        </section>
        <section>
          <h2>Atenção</h2>
          <p>{risk} assinaturas com atraso ou pedido de cancelamento</p>
          <p>{ws.waitlist.length} na lista de espera</p>
          <p>{quiet}</p>
          {sorted
            .reverse()
            .slice(0, 4)
            .map(([h, n]) => (
              <article key={h}>
                {h}h · {n} reservas nos últimos 30 dias até hoje
              </article>
            ))}
        </section>
        <div data-money="">
          <Ask
            periods={periods}
            forecast={ledger
              .filter((_, i) => entries[i].paidAt! >= since)
              .reduce((v, r) => v + Math.max(0, r.value), 0)}
            risk={risk}
            quiet={quiet}
          />
        </div>
      </>
    );
  }
  return (
    <main className={styles.central} data-private={prefs.private ? "" : undefined}>
      <header>
        <a href={base}>← Voltar ao ERP</a>
        <span>{business}</span>
      </header>
      <h1>Central Gromma</h1>
      <Shortcuts
        area={area}
        tabs={tabs}
        base={base}
        user={session.email}
        hiddenInitially={!!prefs.private}
      />
      {session.type === "TENANT" && (
        <details>
          <summary>Personalizar meu painel</summary>
          <form action={action}>
            <input type="hidden" name="id" value={area} />
            <label>
              Ao entrar, abrir
              <select name="home" defaultValue={prefs.home || ""}>
                <option value="">ERP padrão</option>
                {tabs.map(([id, label]) => (
                  <option value={id} key={id}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <input type="checkbox" name="private" defaultChecked={!!prefs.private} />
              Iniciar a Central com valores ocultos
            </label>
            <button name="op" value="home">
              Salvar preferências
            </button>
          </form>
        </details>
      )}
      {q.status && (
        <p role="status">
          {q.status === "pending"
            ? "Pagamento ainda pendente."
            : q.status === "expired"
              ? "Cobrança expirada."
              : q.status === "paid"
                ? "Pagamento confirmado."
                : q.status === "renew"
                  ? "Seus códigos de acesso estão acabando. Renove e guarde os novos antes de sair."
                  : q.status === "conflito"
                    ? "Há atendimentos marcados. Reagende antes de aprovar a folga."
                    : q.status === "salvo"
                      ? "Operação concluída."
                      : q.status === "rever"
                        ? "Revise a aula e tente novamente."
                        : "Não foi possível salvar. Confira os dados, a disponibilidade e as permissões."}
        </p>
      )}
      <div className={styles.grid}>{await content()}</div>
    </main>
  );
}
