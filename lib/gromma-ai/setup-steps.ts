export const AI_SETUP_STEPS = [
  { id: "atendente", label: "Atendente", description: "Defina a identidade, o tom de voz, as regras e as habilidades da I.A." },
  { id: "automacoes", label: "Automações", description: "Configure modelos, horários, consentimentos e regras de relacionamento." },
  { id: "simulador", label: "Simulador", description: "Teste o atendimento antes de liberar a operação." },
  { id: "conversas", label: "Conversas", description: "Acompanhe os atendimentos e as transferências para a equipe." },
  { id: "consumo", label: "Consumo", description: "Acompanhe os tokens, custos e limites de utilização." },
  { id: "campanhas", label: "Campanhas", description: "Organize os contatos e as oportunidades de retorno." },
  { id: "whatsapp", label: "WhatsApp", description: "Configure o número e a conexão oficial da barbearia." },
] as const;

export type AiSetupStep = typeof AI_SETUP_STEPS[number]["id"];

export function resolveAiSetupStep(requested: string, result: string, campaign: string, canOperate: boolean): AiSetupStep {
  const available = AI_SETUP_STEPS.filter(step => canOperate || ["whatsapp", "atendente", "campanhas"].includes(step.id));
  const resultStep: Record<string, AiSetupStep> = {
    "whatsapp-number": "whatsapp", "gromma-ia-config": "atendente",
    "gromma-automation": "automacoes", "gromma-consent": "automacoes",
    "gromma-handoff": "conversas", "gromma-usage": "consumo",
    "campanha": "campanhas", "permissao": "campanhas",
  };
  const candidate = requested || (campaign ? "campanhas" : resultStep[result]);
  return available.find(step => step.id === candidate)?.id ?? "atendente";
}
