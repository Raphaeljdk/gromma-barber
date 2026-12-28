import { PLAN_CONFIG, brl } from "@/lib/plans";

/** Informational catalog only: no client-controlled flag or payment request. */
export function GrommaPlanCatalog() {
  return <div className="grid grid-2">
    {(["ESSENTIAL", "PRO"] as const).map(key => {
      const plan = PLAN_CONFIG[key];
      return <article className="card grid" key={key}>
        <div><h3>{plan.name}</h3><p>{plan.subtitle}</p></div>
        <p>{plan.description}</p>
        <div className="kv"><span>Mensalidade de referência</span><strong>{brl(plan.monthlyFee)}</strong></div>
        <div className="kv"><span>{plan.setupLabel}</span><strong>{brl(plan.setupFee)}</strong></div>
        <div className="kv"><span>Filiais</span><strong>{plan.maxUnits ?? "Sem limite"}</strong></div>
        <button type="button" className="btn secondary full" disabled>Contratação em breve</button>
      </article>;
    })}
  </div>;
}
