export const day = 86400000;
export const money = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export const clock = (d: Date) =>
  d.toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
export const date = (d: Date) => d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
export function segment(visits: number, age: number) {
  return age >= 60 && visits ? "Inativo" : visits >= 6 ? "VIP" : visits >= 2 ? "Recorrente" : "Novo";
}
export function projection(income: number, cost: number, days: number) {
  return [30, 60, 90].map((period) => ({
    period,
    total: Math.round((((income - cost) * period) / days) * 100) / 100,
  }));
}
export function reconcile(ledger: { day: string; value: number }[], csv: string) {
  const remaining = ledger.slice();
  return csv
    .trim()
    .split(/\r?\n/)
    .map((line) => {
      const [key, amount, extra] = line.trim().split(";"),
        value = Number(amount?.replace(",", "."));
      if (
        extra !== undefined ||
        !/^[-+]?\d+(?:[.,]\d{1,2})?$/.test(amount || "") ||
        !/^\d{4}-\d{2}-\d{2}$/.test(key) ||
        !Number.isFinite(value) ||
        !Number.isFinite(Date.parse(key)) ||
        new Date(key).toISOString().slice(0, 10) !== key
      )
        return "Formato inválido";
      const matches = remaining.filter(
        (l) => l.day === key && Math.round(l.value * 100) === Math.round(value * 100),
      );
      if (matches.length !== 1) return matches.length ? "Revisar duplicidade" : "Sem correspondência";
      remaining.splice(remaining.indexOf(matches[0]), 1);
      return "Correspondência";
    });
}
export function split(total: number, percent: number) {
  const cents = Math.round(total * 100),
    share = Math.round((cents * percent) / 100);
  return [share / 100, (cents - share) / 100];
}
export function safeUrl(v: string) {
  try {
    const u = new URL(v);
    return u.protocol === "https:" && !u.username && !u.password ? u.href : "";
  } catch {
    return "";
  }
}
export function ticket(id: string) {
  return id.slice(-6).toUpperCase();
}
export type Display = { media: string[]; headline: string; font: string; booking: string; club: string };
export const blank: Display = { media: [], headline: "", font: "inherit", booking: "", club: "" };

export const centralLabels: Record<string, string> = {
  resumo: "Resumo",
  agenda: "Agenda",
  financeiro: "Financeiro",
  clientes: "Clientes",
  clube: "Clube",
  totem: "Totem e TV",
  profissional: "Meu dia",
  academy: "Academy",
  avisos: "Avisos",
  seguranca: "Segurança",
};
export function centralTabs(owner: boolean, pro: boolean, account: boolean) {
  const ids = [
    ...(owner ? ["resumo", "agenda", "financeiro", "clientes", "clube", ...(pro ? ["totem"] : [])] : []),
    ...(account ? ["profissional"] : []),
    "academy",
    "avisos",
    "seguranca",
  ];
  return ids.map((id) => [id, centralLabels[id]]);
}
export function homeArea(entry: string, owner: boolean, pro: boolean) {
  return centralTabs(owner, pro, true).some(([id]) => entry === id) ? entry : "";
}

export function statement(entries: { value: number; group: string }[]) {
  const totals = { income: 0, operating: 0, fixed: 0, commissions: 0, other: 0 };
  for (const row of entries) {
    const cents = Math.round(row.value * 100);
    if (cents >= 0) totals.income += cents;
    else if (row.group === "EXPENSE_FIXED") totals.fixed -= cents;
    else if (row.group === "EXPENSE_COMMISSION") totals.commissions -= cents;
    else if (row.group === "EXPENSE_OPERATIONAL") totals.operating -= cents;
    else totals.other -= cents;
  }
  return {
    ...totals,
    result: totals.income - totals.fixed - totals.commissions - totals.operating - totals.other,
  };
}
