export const GROMMA_AI_AUTOMATIONS = [
  { key: "answerQuestions", label: "Responder dúvidas", detail: "Serviços, horários, preços e regras cadastradas" },
  { key: "bookAppointments", label: "Solicitar agendamentos", detail: "Consultar disponibilidade e confirmar com o cliente" },
  { key: "reschedule", label: "Remarcação e cancelamento", detail: "Somente com identidade e autorização verificadas" },
  { key: "confirmAppointments", label: "Confirmação de horário", detail: "Conforme regras e modelos aprovados pela Meta" },
  { key: "appointmentReminders", label: "Lembretes de atendimento", detail: "Respeitar consentimento e janelas de mensagem" },
  { key: "birthdayGreetings", label: "Aniversariantes", detail: "Campanhas somente quando autorizadas" },
  { key: "winback", label: "Recuperação de clientes", detail: "Contatar clientes elegíveis, com consentimento" },
  { key: "serviceRepurchase", label: "Retorno e recompra", detail: "Usar os serviços já cadastrados no ERP" },
  { key: "delinquency", label: "Lembretes de inadimplência", detail: "Dia seguinte e a cada três dias enquanto pendente" },
  { key: "subscriptionSales", label: "Venda de assinaturas", detail: "Oferta com consentimento e contratação pelo portal" },
  { key: "reviews", label: "Pedido de avaliação", detail: "Após o atendimento concluído" },
  { key: "professionalRoutine", label: "Avisos para profissionais", detail: "Encaminhar eventos para responsáveis" },
] as const;

export type GrommaAiAutomationKey = typeof GROMMA_AI_AUTOMATIONS[number]["key"];
export type GrommaAiTone = "friendly" | "professional" | "casual" | "direct";
export type GrommaAiLateRecipient = "professional" | "reception" | "manager";
export type GrommaAiSettings = {
  assistantName: string;
  tone: GrommaAiTone;
  welcomeMessage: string;
  businessDescription: string;
  promotions: string;
  customInstructions: string;
  humanHandoffMessage: string;
  maximumLateMinutes: number;
  lateNoticeTo: GrommaAiLateRecipient;
  automations: Record<GrommaAiAutomationKey, boolean>;
  updatedAt?: string;
};

const asRecord = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown> : {};
const tones = ["friendly", "professional", "casual", "direct"] as const;
const recipients = ["professional", "reception", "manager"] as const;
const safe = (value: unknown, length: number, fallback: string) =>
  typeof value === "string" && value.length <= length ? value : fallback;

// Only implemented workflows default to enabled. Delivery still requires explicit consent,
// approved templates, a verified Meta connection and the global dispatch gate.
const enabledByDefault = new Set<GrommaAiAutomationKey>([
  "answerQuestions", "bookAppointments", "reschedule", "confirmAppointments",
  "birthdayGreetings", "winback", "serviceRepurchase", "delinquency", "subscriptionSales",
]);

export const DEFAULT_GROMMA_AI_SETTINGS: GrommaAiSettings = {
  assistantName: "Gromma",
  tone: "friendly",
  welcomeMessage: "Olá! Seja bem-vindo à nossa barbearia. Como posso ajudar?",
  businessDescription: "",
  promotions: "",
  customInstructions: "",
  humanHandoffMessage: "Vou encaminhar você para a nossa equipe.",
  maximumLateMinutes: 10,
  lateNoticeTo: "professional",
  automations: Object.fromEntries(GROMMA_AI_AUTOMATIONS.map(option => [option.key, enabledByDefault.has(option.key)])) as Record<GrommaAiAutomationKey, boolean>,
};

export function readGrommaAiSettings(features: unknown): GrommaAiSettings {
  // Stored outside operations so legacy workspace writes preserve settings.
  const raw = asRecord(asRecord(features).grommaAiSettings);
  const toggles = asRecord(raw.automations);
  return {
    assistantName: safe(raw.assistantName, 60, DEFAULT_GROMMA_AI_SETTINGS.assistantName),
    tone: tones.includes(raw.tone as GrommaAiTone) ? raw.tone as GrommaAiTone : DEFAULT_GROMMA_AI_SETTINGS.tone,
    welcomeMessage: safe(raw.welcomeMessage, 500, DEFAULT_GROMMA_AI_SETTINGS.welcomeMessage),
    businessDescription: safe(raw.businessDescription, 1600, ""),
    promotions: safe(raw.promotions, 1200, ""),
    customInstructions: safe(raw.customInstructions, 2000, ""),
    humanHandoffMessage: safe(raw.humanHandoffMessage, 450, DEFAULT_GROMMA_AI_SETTINGS.humanHandoffMessage),
    maximumLateMinutes: Number.isInteger(raw.maximumLateMinutes) && Number(raw.maximumLateMinutes) >= 0 && Number(raw.maximumLateMinutes) <= 120
      ? Number(raw.maximumLateMinutes) : 10,
    lateNoticeTo: recipients.includes(raw.lateNoticeTo as GrommaAiLateRecipient) ? raw.lateNoticeTo as GrommaAiLateRecipient : "professional",
    automations: Object.fromEntries(GROMMA_AI_AUTOMATIONS.map(option => [option.key, typeof toggles[option.key] === "boolean" ? toggles[option.key] : DEFAULT_GROMMA_AI_SETTINGS.automations[option.key]])) as Record<GrommaAiAutomationKey, boolean>,
    updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : undefined,
  };
}

export function validateGrommaAiSettings(input: Record<string, unknown>): GrommaAiSettings {
  const value = (key: string, max: number, required = false) => {
    const raw = input[key];
    if (typeof raw !== "string" || raw.length > max || (required && !raw.trim())) throw Error("INVALID_" + key);
    return raw.trim();
  };
  if (!tones.includes(input.tone as GrommaAiTone)) throw Error("INVALID_TONE");
  if (!recipients.includes(input.lateNoticeTo as GrommaAiLateRecipient)) throw Error("INVALID_RECIPIENT");
  const minutes = Number(input.maximumLateMinutes);
  if (!Number.isInteger(minutes) || minutes < 0 || minutes > 120) throw Error("INVALID_LATENESS");
  const rawToggles = asRecord(input.automations);
  const automations = Object.fromEntries(GROMMA_AI_AUTOMATIONS.map(option => {
    if (typeof rawToggles[option.key] !== "boolean") throw Error("INVALID_AUTOMATION");
    return [option.key, rawToggles[option.key]];
  })) as Record<GrommaAiAutomationKey, boolean>;
  return {
    assistantName: value("assistantName", 60, true),
    tone: input.tone as GrommaAiTone,
    welcomeMessage: value("welcomeMessage", 500, true),
    businessDescription: value("businessDescription", 1600),
    promotions: value("promotions", 1200),
    customInstructions: value("customInstructions", 2000),
    humanHandoffMessage: value("humanHandoffMessage", 450, true),
    maximumLateMinutes: minutes,
    lateNoticeTo: input.lateNoticeTo as GrommaAiLateRecipient,
    automations,
  };
}
