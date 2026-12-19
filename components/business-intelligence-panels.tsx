import Link from "next/link";
import { CommercialPerformanceDashboard } from "./commercial-performance";
import type { ErpWorkspace } from "@/lib/erp-workspace";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { addAgendaDays, agendaDateKey, isAgendaDate } from "@/lib/agenda";
import { PERFORMANCE_STATUS_LABELS, summarizeAppointments, type PerformanceStatus } from "@/lib/business-performance";
import styles from "./business-intelligence-panels.module.css";

type Query = Record<string, string | string[] | undefined>;
type Unit = { id: string; name: string };
type BaseProps = { shopId: string; tenantCode: string; query: Query };
const read = (query: Query, key: string) => {
  const value = query[key];
  return (Array.isArray(value) ? value[0] : value ?? "")?.trim() ?? "";
};
const money = (amount: number) => amount.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const integer = (amount: number) => amount.toLocaleString("pt-BR");
const percentage = (amount: number | null) => amount === null ? "—" : amount.toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + "%";

function Metric({ label, value, note }: { label: string; value: string; note?: string }) {
  return <article className={styles.metric}><span>{label}</span><strong>{value}</strong>{note && <small>{note}</small>}</article>;
}

export async function PerformancePanel({ restrictedUnit, owner, shopId, tenantCode, query, units, canViewFinance, canManageGoals, workspace, features }: BaseProps & { restrictedUnit?:string|null;owner:string; units: Unit[]; canViewFinance: boolean; canManageGoals: boolean; workspace: ErpWorkspace; features: unknown }) {
  const base = "/erp/" + encodeURIComponent(tenantCode);
  if(canViewFinance && read(query,"view")!=="agenda")return <CommercialPerformanceDashboard restrictedUnit={restrictedUnit} owner={owner} shopId={shopId} tenantCode={tenantCode} query={query} units={units} workspace={workspace} features={features} canManageGoals={canManageGoals}/>;

  const today = agendaDateKey(new Date());
  const rawFrom = read(query, "de"), rawTo = read(query, "ate"), rawUnit = read(query, "filial");
  const from = rawFrom || today.slice(0, 8) + "01";
  const to = rawTo || today;
  const unit = restrictedUnit || (units.some(item => item.id === rawUnit) ? rawUnit : "");
  const error = !isAgendaDate(from) || !isAgendaDate(to) ? "Informe datas válidas."
    : from > to ? "A data inicial deve ser anterior ou igual à final."
    : (Date.parse(to) - Date.parse(from)) / 86400000 > 365 ? "Selecione um intervalo de até 366 dias."
    : rawUnit && !unit ? "Selecione uma filial válida." : "";
  const start = !error ? new Date(from + "T00:00:00-03:00") : null;
  const end = !error ? new Date(addAgendaDays(to, 1) + "T00:00:00-03:00") : null;
  const scope = { barberShopId: shopId, ...(unit ? { unitId: unit } : {}) };
  const groups = start && end ? await prisma.appointment.groupBy({
    by: ["barberId", "status"],
    where: { ...scope, startsAt: { gte: start, lt: end } },
    _count: { _all: true },
  }) : [];
  const summary = summarizeAppointments(groups);
  const peopleIds = [...summary.people.keys()].filter((id): id is string => id !== null);
  const [people, closed] = await Promise.all([
    peopleIds.length ? prisma.shopUser.findMany({
      where: { barberShopId: shopId, id: { in: peopleIds } },
      select: { id: true, name: true },
    }) : Promise.resolve([]),
    canViewFinance && start && end ? prisma.serviceCommand.aggregate({
      where: { ...scope, status: "CLOSED", closedAt: { gte: start, lt: end } },
      _sum: { total: true }, _count: { _all: true },
    }) : Promise.resolve(null),
  ]);
  const names = new Map(people.map(p => [p.id, p.name]));
  const rows = [...summary.people.entries()].map(([id, stats]) => ({
    id, name: id ? names.get(id) ?? "Profissional não identificado" : "Sem profissional", ...stats,
  })).sort((a, b) => b.completed - a.completed || b.total - a.total || a.name.localeCompare(b.name, "pt-BR"));
  const commandTotal = Number(closed?._sum.total ?? 0);
  const commandCount = closed?._count._all ?? 0;
  return <section className={styles.wrap} aria-label="Performance">
    <div className="section-head"><div><h2>Desempenho da agenda</h2><p className="muted small">Acompanhe os resultados da agenda e da operação por período e filial.</p></div>{canViewFinance&&<Link className="btn secondary" href={base+"/performance"}>Voltar à Performance</Link>}</div>
    <form method="get" action={base + "/performance"} className={styles.panel}>
      <input type="hidden" name="view" value="agenda"/>
      <div className={styles.filters}>
        <label>De<input className="input" type="date" name="de" defaultValue={isAgendaDate(from) ? from : today} required /></label>
        <label>Até<input className="input" type="date" name="ate" defaultValue={isAgendaDate(to) ? to : today} required /></label>
        <label>Filial<select className="select" name="filial" defaultValue={unit}>{!restrictedUnit&&<option value="">Todas as filiais</option>}{units.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
        <button className="btn" type="submit">Filtrar</button>
      </div>
      <nav className={styles.actions} aria-label="Períodos rápidos">
        {([["Mês atual", today.slice(0, 8) + "01"], ["Últimos 7 dias", addAgendaDays(today, -6)], ["Últimos 30 dias", addAgendaDays(today, -29)]] as const).map(([label, de]) =>
          <Link className="btn secondary" key={label} href={base + "/performance?" + new URLSearchParams({ view:"agenda", de, ate: today, filial: unit })}>{label}</Link>)}
      </nav>
    </form>
    {error ? <p className="notice error-notice" role="alert">{error}</p> : <>
      <div className={styles.metrics}>
        <Metric label="Agendamentos" value={integer(summary.total)} note="Todos os status no período" />
        <Metric label="Atendimentos concluídos" value={integer(summary.statuses.COMPLETED)} />
        <Metric label="Cancelamentos" value={integer(summary.statuses.CANCELED)} />
        <Metric label="Não comparecimentos" value={integer(summary.statuses.NO_SHOW)} />
        <Metric label="Comparecimento" value={percentage(summary.attendanceRate)} note="Concluídos ÷ (concluídos + faltas)" />
        {closed && <>
          <Metric label="Valor de comandas fechadas" value={money(commandTotal)} note="Pela data do fechamento · não representa lucro" />
          <Metric label="Comandas fechadas" value={integer(commandCount)} />
          <Metric label="Ticket médio por comanda" value={commandCount ? money(commandTotal / commandCount) : "—"} />
        </>}
      </div>
      <article className={styles.panel}>
        <h3>Distribuição dos agendamentos</h3>
        {summary.total === 0 ? <p className="muted small">Nenhum agendamento no período selecionado.</p> : <div className={styles.bars}>
          {(Object.entries(PERFORMANCE_STATUS_LABELS) as [PerformanceStatus, string][]).map(([status, label]) => {
            const count = summary.statuses[status];
            return <div className={styles.barRow} key={status}>
              <div><span>{label}</span><strong>{integer(count)}</strong></div>
              <progress aria-label={label} value={count} max={summary.total} />
            </div>;
          })}
        </div>}
      </article>
      <article className={styles.panel}>
        <h3>Performance por profissional</h3>
        <div className="table-wrap"><table className={styles.table}><thead><tr><th>Profissional</th><th>Agendamentos</th><th>Concluídos</th><th>Cancelados</th><th>Faltas</th><th>Comparecimento</th></tr></thead>
          <tbody>{rows.map(row => <tr key={row.id ?? "unassigned"}><td>{row.name}</td><td>{integer(row.total)}</td><td>{integer(row.completed)}</td><td>{integer(row.canceled)}</td><td>{integer(row.noShow)}</td><td>{percentage(row.completed + row.noShow ? 100 * row.completed / (row.completed + row.noShow) : null)}</td></tr>)}
            {!rows.length && <tr><td colSpan={6}>Nenhum atendimento encontrado.</td></tr>}</tbody></table></div>
        <p className="muted small">Os dados da agenda consideram a data de início do agendamento. Os valores de comandas consideram a data de fechamento.</p>
      </article>
    </>}
  </section>;
}

export async function PricingPanel({ shopId, tenantCode, query }: BaseProps) {
  const base = "/erp/" + encodeURIComponent(tenantCode);
  const catalog = read(query, "catalogo") === "produtos" ? "produtos" : "servicos";
  const term = read(query, "busca").slice(0, 100);
  const pageSize = 25;
  const requestedPage = Math.max(1, Math.floor(Number(read(query, "pagina")) || 1));
  const scope = { barberShopId: shopId, active: true, ...(term ? { name: { contains: term, mode: "insensitive" as const } } : {}) };
  const count = catalog === "produtos" ? await prisma.product.count({ where: scope }) : await prisma.service.count({ where: scope });
  const pages = Math.max(1, Math.ceil(count / pageSize));
  const page = Math.min(requestedPage, pages);
  const paging = { skip: (page - 1) * pageSize, take: pageSize, orderBy: [{ name: "asc" as const }, { id: "asc" as const }] };
  const [services, products] = await Promise.all([
    catalog === "servicos" ? prisma.service.findMany({ where: scope as Prisma.ServiceWhereInput, ...paging,
      select: { id: true, name: true, price: true, durationMinutes: true } }) : Promise.resolve([]),
    catalog === "produtos" ? prisma.product.findMany({ where: scope as Prisma.ProductWhereInput, ...paging,
      select: { id: true, name: true, sku: true, costPrice: true, salePrice: true } }) : Promise.resolve([]),
  ]);
  const href = (kind: string, target = 1) => base + "/precificacao?" + new URLSearchParams({ catalogo: kind, busca: term, pagina: String(target) });
  return <section className={styles.wrap} aria-label="Precificação">
    <div className="section-head"><div><h2>Catálogo e formação de preços</h2><p className="muted small">Consulte os preços atuais dos serviços e produtos cadastrados.</p></div></div>
    <article className={styles.panel}><h3>Calculadora de precificação</h3><p className="muted">Aguardando a definição das fórmulas de cálculo. Nesta etapa, os valores são apenas consultados; nenhuma sugestão de preço é gerada ou aplicada.</p></article>
    <article className={styles.panel}>
      <nav className={styles.actions} aria-label="Catálogo de precificação">
        <Link className={catalog === "servicos" ? "btn" : "btn secondary"} aria-current={catalog === "servicos" ? "page" : undefined} href={href("servicos")}>Serviços</Link>
        <Link className={catalog === "produtos" ? "btn" : "btn secondary"} aria-current={catalog === "produtos" ? "page" : undefined} href={href("produtos")}>Produtos</Link>
      </nav>
      <form method="get" action={base + "/precificacao"} className={styles.filters}>
        <input type="hidden" name="catalogo" value={catalog} />
        <label>Buscar por nome<input className="input" type="search" name="busca" defaultValue={term} maxLength={100} placeholder={catalog === "servicos" ? "Ex.: Corte" : "Ex.: Pomada"} /></label>
        <button className="btn secondary" type="submit">Buscar</button>
        {term && <Link className="btn secondary" href={base + "/precificacao?catalogo=" + catalog}>Limpar</Link>}
      </form>
      <div className={styles.catalogHeading}><h3>{catalog === "servicos" ? "Serviços ativos" : "Produtos ativos"}</h3><span className="muted small">{integer(count)} registros</span></div>
      <div className="table-wrap"><table className={styles.table}><thead>{catalog === "servicos" ? <tr><th>Serviço</th><th>Duração cadastrada</th><th>Preço atual</th></tr> : <tr><th>Produto</th><th>SKU</th><th>Custo cadastrado</th><th>Preço de venda atual</th></tr>}</thead>
        <tbody>{catalog === "servicos" ? services.map(item => <tr key={item.id}><td>{item.name}</td><td>{item.durationMinutes} min</td><td>{money(Number(item.price))}</td></tr>) : products.map(item => <tr key={item.id}><td>{item.name}</td><td>{item.sku || "—"}</td><td>{money(Number(item.costPrice))}</td><td>{money(Number(item.salePrice))}</td></tr>)}
          {!count && <tr><td colSpan={catalog === "servicos" ? 3 : 4}>Nenhum item encontrado.</td></tr>}</tbody></table></div>
      {pages > 1 && <nav className={styles.actions} aria-label="Paginação">{page > 1 && <Link className="btn secondary" href={href(catalog, page - 1)}>Anterior</Link>}<span>Página {page} de {pages}</span>{page < pages && <Link className="btn secondary" href={href(catalog, page + 1)}>Próxima</Link>}</nav>}
      <p className="muted small">Os preços e custos acima vêm do cadastro do ERP. Para atualizar o cadastro de origem, acesse <Link href={base + (catalog === "servicos" ? "/servicos" : "/estoque")}>{catalog === "servicos" ? "Serviços" : "Estoque"}</Link>.</p>
    </article>
  </section>;
}
