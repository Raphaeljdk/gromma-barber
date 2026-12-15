import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { AI_SETUP_STEPS, type AiSetupStep } from "@/lib/gromma-ai/setup-steps";
import styles from "./gromma-ai-step-navigation.module.css";

export function GrommaAiStepNavigation({ tenantCode, step, canOperate, footer = false }: {
  tenantCode: string; step: AiSetupStep; canOperate: boolean; footer?: boolean;
}) {
  const steps = AI_SETUP_STEPS.filter(item => canOperate || ["whatsapp", "atendente", "campanhas"].includes(item.id));
  const index = steps.findIndex(item => item.id === step);
  const current = steps[index];
  const href = (id: AiSetupStep) => `/erp/${encodeURIComponent(tenantCode)}/gromma-ia?etapa=${id}`;
  if (footer) {
    return <nav className={styles.footer} aria-label="Navegação entre etapas">
      {index > 0 ? <Link className="btn secondary" prefetch={false} href={href(steps[index - 1].id)}><ChevronLeft size={16} /> Anterior</Link> : <span />}
      {index < steps.length - 1 ? <Link className="btn" prefetch={false} href={href(steps[index + 1].id)}>Próxima etapa <ChevronRight size={16} /></Link> : <Link className="btn secondary" prefetch={false} href={href(steps[0].id)}>Voltar ao início</Link>}
    </nav>;
  }
  return <div className={styles.panel}>
    <div className={styles.heading}>
      <div><small>Etapa {index + 1} de {steps.length}</small><h3>{current.label}</h3><p>{current.description}</p></div>
      <div className={styles.progress} aria-hidden="true">{steps.map((item, i) => <span key={item.id} className={i <= index ? styles.filled : undefined} />)}</div>
    </div>
    <nav className={styles.steps} aria-label="Etapas da Gromma I.A.">
      {steps.map((item, i) => <Link key={item.id} prefetch={false} href={href(item.id)} aria-current={item.id === step ? "step" : undefined} className={item.id === step ? styles.active : undefined}>
        <span>{i + 1}</span>{item.label}
      </Link>)}
    </nav>
    <p className={styles.hint}>Salve as alterações da etapa antes de avançar. Você pode retornar a qualquer etapa quando precisar.</p>
  </div>;
}
