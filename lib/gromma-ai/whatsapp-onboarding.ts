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
  // Exija o "+" para evitar confundir DDD local com DDI.
  if (!raw.trim().startsWith("+")) throw new Error("INVALID_WHATSAPP_NUMBER");
  const digits = raw.replace(/\D/g, "");
  if (!/^[1-9]\d{7,14}$/.test(digits)) throw new Error("INVALID_WHATSAPP_NUMBER");
  // Brasil: DDI 55 + DDD (2 dígitos) + fixo (8) ou celular (9).
  if (digits.startsWith("55") && !/^55[1-9]\d{1}[2-9]\d{7,8}$/.test(digits)) {
    throw new Error("INVALID_WHATSAPP_NUMBER");
  }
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
