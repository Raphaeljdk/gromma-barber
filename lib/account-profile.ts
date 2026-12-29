/** Private account avatar; do not reuse public professional or customer photo records. */
export const ACCOUNT_AVATAR_KIND = "account-avatar";
const PREFIX = "data:image/jpeg;base64,";
export const MAX_AVATAR_BYTES = 64 * 1024;

export type AccountResult = { status: "idle" | "error" | "success"; message: string };
export const accountInitial: AccountResult = { status: "idle", message: "" };

function jpegDimensions(bytes: Buffer): boolean {
  if (bytes.length < 16 || bytes[0] !== 0xff || bytes[1] !== 0xd8 ||
      bytes[bytes.length - 2] !== 0xff || bytes[bytes.length - 1] !== 0xd9) return false;
  let i = 2;
  while (i + 4 < bytes.length) {
    if (bytes[i++] !== 0xff) return false;
    while (bytes[i] === 0xff) i++;
    const marker = bytes[i++];
    if (marker === 0xda || marker === 0xd9 || i + 2 > bytes.length) return false;
    const length = bytes.readUInt16BE(i);
    if (length < 2 || i + length > bytes.length) return false;
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      if (length < 8) return false;
      const height = bytes.readUInt16BE(i + 3);
      const width = bytes.readUInt16BE(i + 5);
      return width > 0 && height > 0 && width <= 512 && height <= 512;
    }
    i += length;
  }
  return false;
}

export function validAccountAvatar(value: unknown): value is string {
  if (typeof value !== "string" || !value.startsWith(PREFIX) ||
      value.length > PREFIX.length + Math.ceil(MAX_AVATAR_BYTES / 3) * 4) return false;
  const encoded = value.slice(PREFIX.length);
  if (!encoded || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) return false;
  const bytes = Buffer.from(encoded, "base64");
  return bytes.length <= MAX_AVATAR_BYTES && bytes.toString("base64") === encoded && jpegDimensions(bytes);
}

export function readAccountAvatar(raw: string | undefined | null): string {
  try {
    const avatar: unknown = JSON.parse(raw || "{}").avatar;
    return validAccountAvatar(avatar) ? avatar : "";
  } catch { return ""; }
}

export function parseAccountProfile(form: FormData) {
  const name = form.get("name"), phone = form.get("phone"), photoMode = form.get("photoMode");
  if (typeof name !== "string" || name.trim().length < 2 || name.trim().length > 120 ||
      /[\x00-\x1f\x7f]/.test(name)) return { error: "Informe um nome válido com 2 a 120 caracteres." } as const;
  if (typeof phone !== "string" || phone.length > 30 || !/^[\d\s()+.-]*$/.test(phone))
    return { error: "Informe um telefone válido com DDD." } as const;
  const digits = phone.replace(/\D/g, "");
  if (digits && !/^(55)?\d{10,11}$/.test(digits)) return { error: "Informe um telefone válido com DDD." } as const;
  if (photoMode !== "keep" && photoMode !== "replace" && photoMode !== "remove")
    return { error: "Revise a alteração da foto." } as const;
  const avatar = form.get("avatar");
  if (photoMode === "replace" && !validAccountAvatar(avatar))
    return { error: "A foto é inválida ou excede o limite. Selecione outra imagem." } as const;
  return { data: { name: name.trim(), phone: digits || null, photoMode, avatar: photoMode === "replace" ? avatar as string : "" } } as const;
}

export function parsePasswordChange(form: FormData) {
  const current = form.get("currentPassword"), next = form.get("newPassword"), confirmation = form.get("confirmPassword");
  if (typeof current !== "string" || current.length < 1 || current.length > 128 ||
      typeof next !== "string" || next.length < 10 || next.length > 128 || !/\S/.test(next))
    return { error: "Informe a senha atual e uma nova senha de 10 a 128 caracteres." } as const;
  if (next === current) return { error: "A nova senha deve ser diferente da atual." } as const;
  if (next !== confirmation) return { error: "As novas senhas não coincidem." } as const;
  return { data: { current, next } } as const;
}
