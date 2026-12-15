import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

export function embeddedApproved() {
  return process.env.META_EMBEDDED_SIGNUP_APPROVED === "true";
}
export function credentialKey() {
  const hex = process.env.GROMMA_META_ENCRYPTION_KEY || "";
  if (!/^[a-f0-9]{64}$/i.test(hex)) throw Error("META_ENCRYPTION_NOT_CONFIGURED");
  return Buffer.from(hex, "hex");
}
export function sealMeta(value: string, context: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", credentialKey(), iv);
  cipher.setAAD(Buffer.from(context));
  const data = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map(x => x.toString("base64url")).join(".");
}
export function openMeta(value: string, context: string) {
  const parts = value.split(".");
  if (parts.length !== 3) throw Error("META_INVALID_CREDENTIAL");
  const [iv, tag, data] = parts.map(x => Buffer.from(x, "base64url"));
  if (iv.length !== 12 || tag.length !== 16) throw Error("META_INVALID_CREDENTIAL");
  const decipher = createDecipheriv("aes-256-gcm", credentialKey(), iv);
  decipher.setAAD(Buffer.from(context));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
}
export const credentialContext = (shopId: string, wabaId: string, phoneId: string) =>
  JSON.stringify(["gromma-meta-v1", shopId, wabaId, phoneId]);
