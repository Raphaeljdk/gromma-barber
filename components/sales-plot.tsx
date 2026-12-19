"use client";
import { useState } from "react";
import {
  money,
  monthLabel,
  quantity,
  attainment,
  type CommercialSeries,
  type GoalBook,
  type Totals,
} from "@/lib/commercial-performance-model";

const labels: Record<keyof Totals | string, string> = {
  revenue: "Faturamento total",
  services: "Venda de serviços",
  walkIn: "Serviços avulsos",
  extras: "Serviços extras",
  subscription: "Assinaturas",
  products: "Produtos",
  subscriberSales: "Vendas para assinantes",
  pot: "Valor do pote",
  percent: "Pote (%)",
  serviceCount: "Serviços (un.)",
  walkInCount: "Avulsos (un.)",
  productCount: "Produtos (un.)",
  extraCount: "Extras (un.)",
  subscriptionCount: "Assinaturas (un.)",
};
type Row = { id: string; name: string; series: CommercialSeries };
export function SalesPlot({
  pref,
  branches,
  rows,
  months,
  compare = false,
  goals,
  categories = false,
}: {
  pref?: string;
  branches?: boolean;
  rows: Row[];
  months: string[];
  compare?: boolean;
  goals?: GoalBook;
  categories?: boolean;
}) {
  const formats = [
    "Pizza",
    "Rosca",
    "Barras verticais",
    "Barras horizontais",
    "Linhas",
    "Área",
  ];
  const choices: Record<string, string> = categories
    ? { revenue: "Vendas por categoria", serviceCount: "Quantidade" }
    : {
        ...labels,
        ...(goals ? { target: "Atingimento da meta de faturamento" } : {}),
      };
  function saved(key: string) {
    try {
      return (pref && localStorage.getItem(pref + key)) || "";
    } catch {
      return "";
    }
  }
  const [metric, setMetric] = useState(() =>
      Object.hasOwn(choices, saved(".metric")) ? saved(".metric") : "revenue",
    ),
    [kind, setKind] = useState(() =>
      compare
        ? "Linhas"
        : (formats.find((f) => f === saved(".kind")) ?? "Pizza"),
    ),
    [hidden, hide] = useState<string[]>([]),
    [tip, show] = useState("");
  const [from, start] = useState(months[0]),
    [to, end] = useState(months[months.length - 1]);
  const dates = months.filter((m) => m >= from && m <= to);
  const pct = metric === "percent" || metric === "target";
  const format = (v: number | null) =>
    v === null
      ? "—"
      : pct
        ? quantity(v) + "%"
        : metric.endsWith("Count")
          ? quantity(v)
          : money(v);
  const series = categories
    ? rows[0].series.categories.map((c) => ({
        id: c.kind + c.name,
        name: c.name,
        values: dates.map((m) =>
          metric === "serviceCount" ? c.months[m].quantity : c.months[m].cents,
        ),
      }))
    : rows.map((r) => ({
        id: r.id,
        name: r.name,
        values: dates.map((m) => {
          const t = r.series.months[m];
          if (metric === "target")
            return attainment(
              t.revenue,
              goals?.[m]?.professionals?.[r.id]?.revenue,
            );
          if (metric === "percent") return r.series.pot[m]?.percent ?? null;
          if (metric === "pot") return r.series.pot[m]?.cents ?? null;
          return t[metric as keyof Totals];
        }),
      }));
  const active = series
    .map((r, i) => ({ ...r, color: "hsl(" + i * 137.508 + " 63% 42%)" }))
    .filter((r) => !hidden.includes(r.id));
  const points = active.flatMap((r) =>
    r.values.map((value, i) => ({
      value,
      color: r.color,
      label: r.name + " · " + monthLabel(dates[i]) + " · " + format(value),
    })),
  );
  const values = points.map((p) => p.value ?? 0),
    max = Math.max(1, ...values),
    min = Math.min(0, ...values);
  const x = (i: number) =>
      dates.length === 1 ? 300 : 28 + (i * 544) / (dates.length - 1),
    y = (v: number) => 180 - (162 * (v - min)) / (max - min);
  let total = 0;
  const bounds:number[][]=[];
  for(const v of values){
    const before = total;
    total += v;
    bounds.push([before,total]);
  }
  const pie = ["Pizza", "Rosca"].includes(kind) && min >= 0 && !pct;
  const last = active
    .filter((r) => r.values.at(-1) != null)
    .sort((a, b) => Number(b.values.at(-1)) - Number(a.values.at(-1)));
  return (
    <section
      style={{ display: "grid", gap: 12, minWidth: 0, marginBlock: 16 }}
      onChange={() => show("")}
    >
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <select
          aria-label="Indicador"
          className="select"
          value={metric}
          onChange={(e) => setMetric(e.target.value)}
        >
          {Object.entries(choices).map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
        {!compare && (
          <select
            aria-label="Formato"
            className="select"
            value={kind}
            onChange={(e) => setKind(e.target.value)}
          >
            {formats.map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        )}
        {pref && (
          <button
            className="btn secondary"
            type="button"
            onClick={() => {
              try {
                localStorage.setItem(pref + ".metric", metric);
                localStorage.setItem(pref + ".kind", kind);
                show("Preferências salvas neste navegador.");
              } catch {
                show("Não foi possível salvar neste navegador.");
              }
            }}
          >
            Salvar visualização
          </button>
        )}
        <label>
          De{" "}
          <input
            type="month"
            min={months[0]}
            max={to}
            value={from}
            onChange={(e) => start(e.target.value)}
          />
        </label>
        <label>
          {" "}
          até{" "}
          <input
            type="month"
            min={from}
            max={months.at(-1)}
            value={to}
            onChange={(e) => end(e.target.value)}
          />
        </label>
      </div>
      {series.length > 1 && (
        <div>
          <button
            type="button"
            className="btn secondary"
            onClick={() => hide([])}
          >
            Todos
          </button>
          {series.map((r, i) => (
            <button
              type="button"
              key={r.id}
              aria-pressed={!hidden.includes(r.id)}
              style={{
                padding: 9,
                background: "transparent",
                color: "inherit",
                border: 0,
                borderBottom: "3px solid hsl(" + i * 137.508 + " 63% 42%)",
                opacity: hidden.includes(r.id) ? 0.45 : 1,
              }}
              onClick={() => {
                show("");
                hide(
                  hidden.includes(r.id)
                    ? hidden.filter((v) => v !== r.id)
                    : [...hidden, r.id],
                );
              }}
            >
              {r.name}
            </button>
          ))}
        </div>
      )}
      {!values.some(Boolean) ? (
        <p>Sem movimentações para o indicador e período.</p>
      ) : pie ? (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 18,
            flexWrap: "wrap",
          }}
        >
          <div
            role="img"
            aria-label="Distribuição por mês"
            style={{
              width: 180,
              height: 180,
              borderRadius: "50%",
              background:
                "conic-gradient(" +
                points
                  .map(
                    (p, i) =>
                      "hsl(" +
                      i * 137.508 +
                      " 63% 42%) " +
                      (100 * bounds[i][0]) / total +
                      "% " +
                      (100 * bounds[i][1]) / total +
                      "%",
                  )
                  .join(",") +
                ")",
              maskImage:
                kind === "Rosca"
                  ? "radial-gradient(transparent 43%,black 44%)"
                  : undefined,
            }}
          />
          <div>
            {points.map((p, i) => (
              <div
                key={i}
                style={{
                  paddingLeft: 8,
                  borderLeft: "5px solid hsl(" + i * 137.508 + " 63% 42%)",
                }}
              >
                {p.label}
              </div>
            ))}
          </div>
        </div>
      ) : kind === "Barras horizontais" ? (
        points.map((p, i) => (
          <div key={i}>
            {p.label}
            <div
              style={{
                height: 10,
                width: (Math.abs(values[i]) * 100) / (max - min) + "%",
                background: p.color,
              }}
            />
          </div>
        ))
      ) : (
        <svg viewBox="0 0 600 215" style={{ width: "100%", maxHeight: 340 }}>
          <path d={"M0 " + y(0) + "h600"} stroke="currentColor" opacity=".25" />
          {dates.map((d, i) => (
            <text
              key={d}
              x={x(i)}
              y={207}
              textAnchor="middle"
              fill="currentColor"
              fontSize={13}
            >
              {monthLabel(d)}
            </text>
          ))}
          {active.map((r, j) => (
            <g key={r.id} fill={r.color}>
              {r.values.map((v, i) => {
                const prev = r.values[i - 1],
                  label = points[j * dates.length + i].label,
                  w = 48 / active.length;
                return v === null ? null : (
                  <g
                    key={i}
                    tabIndex={0}
                    aria-label={label}
                    onFocus={() => show(label)}
                    onPointerEnter={() => show(label)}
                    onClick={() => show(label)}
                  >
                    <title>{label}</title>
                    {kind === "Barras verticais" ? (
                      <rect
                        x={x(i) - 24 + j * w}
                        y={Math.min(y(0), y(v))}
                        height={Math.abs(y(0) - y(v))}
                        width={w}
                      />
                    ) : (
                      <>
                        {prev != null && (
                          <>
                            <line
                              x1={x(i - 1)}
                              y1={y(prev)}
                              x2={x(i)}
                              y2={y(v)}
                              stroke={r.color}
                              strokeWidth={3}
                            />
                            {kind === "Área" && (
                              <polygon
                                opacity=".2"
                                points={[
                                  [x(i - 1), y(0)],
                                  [x(i - 1), y(prev)],
                                  [x(i), y(v)],
                                  [x(i), y(0)],
                                ].join(" ")}
                              />
                            )}
                          </>
                        )}
                        <circle cx={x(i)} cy={y(v)} r={6} />
                      </>
                    )}
                  </g>
                );
              })}
            </g>
          ))}
        </svg>
      )}
      <output>{tip}</output>
      {compare && (
        <>
          {last.length > 0 && values.some(Boolean) && (
            <strong>
              Maior resultado em {monthLabel(dates[dates.length - 1])} ·{" "}
              {last
                .filter((r) => r.values.at(-1) === last[0].values.at(-1))
                .map((r) => r.name)
                .join(", ")}
            </strong>
          )}
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{branches ? "Filial" : "Profissional"}</th>
                  {dates.map((m) => (
                    <th key={m}>{monthLabel(m)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {active.map((r) => (
                  <tr key={r.id}>
                    <th>{r.name}</th>
                    {r.values.map((v, i) => (
                      <td key={i}>{format(v)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
