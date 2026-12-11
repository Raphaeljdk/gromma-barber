/**
 * Registro inicial de número para o fluxo oficial Embedded Signup.
 * Não representa uma conexão à API nem armazena credenciais Meta.
 */
export type GrommaWhatsappSetupMode = "EXISTING_BUSINESS_APP" | "NEW_NUMBER";
export type GrommaWhatsappOnboarding = {
  phoneNumber: string;
  mode: GrommaWhatsappSetupMode;
  state: "PENDING_META";
  updatedAt?: string;
};

const setupModes = ["EXISTING_BUSINESS_APP", "NEW_NUMBER"] as const;

export function normalizeWhatsappBusinessPhone(raw: unknown): string {
  if (typeof raw !== "string" || raw.length > 30 || !/^[+\d\s()-]+$/.test(raw)) {
    throw new Error("INVALID_WHATSAPP_NUMBER");
  }
  const digits = raw.replace(/\D/g, "");
  // E.164 exige DDI e no máximo quinze dígitos.
  if (!/^[1-9]\d{7,14}$/.test(digits)) throw new Error("INVALID_WHATSAPP_NUMBER");
  return "+" + digits;
}

export function validateGrommaWhatsappOnboarding(input: Record<string, unknown>): GrommaWhatsappOnboarding {
  if (!setupModes.includes(input.mode as GrommaWhatsappSetupMode)) throw new Error("INVALID_WHATSAPP_MODE");
  return {
    phoneNumber: normalizeWhatsappBusinessPhone(input.phoneNumber),
    mode: input.mode as GrommaWhatsappSetupMode,
    state: "PENDING_META",
  };
}

export function readGrommaWhatsappOnboarding(features: unknown): GrommaWhatsappOnboarding | null {
  if (!features || typeof features !== "object" || Array.isArray(features)) return null;
  const info = (features as Record<string, unknown>).grommaWhatsappOnboarding;
  if (!info || typeof info !== "object" || Array.isArray(info)) return null;
  const raw = info as Record<string, unknown>;
  try {
    const parsed = validateGrommaWhatsappOnboarding(raw);
    return { ...parsed, updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : undefined };
  } catch {
    return null;
  }
}
