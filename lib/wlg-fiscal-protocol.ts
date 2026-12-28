// Internal normalized WLG protocol projection, not a provider response schema.
// Only a future authenticated server-side reconciliation worker may persist this kind.
// Never store complete provider payloads, certificates, or credentials here.
export const WLG_PROTOCOL_KIND = "wlg-fiscal-protocol-v1";
export const WLG_DOCUMENT_TYPES = ["NFS-e", "NFC-e"] as const;
export type WlgDocumentType = typeof WLG_DOCUMENT_TYPES[number];
const states = ["PROCESSING","AUTHORIZED","REJECTED","DENIED","CANCELED"] as const;
export type WlgProtocolStatus = typeof states[number];
export type WlgProtocol = {
  type: WlgDocumentType;
  status: WlgProtocolStatus;
  environment: "production" | "homologation";
  protocol: string | null;
  code: string | null;
  reason: string | null;
  updatedAt: string;
};
const object = (x: unknown): x is Record<string, unknown> =>
  typeof x === "object" && x !== null && !Array.isArray(x);
const safeText = (value: unknown, max: number) =>
  typeof value === "string" && value.length <= max && !/[\x00-\x1f\x7f<>]/.test(value)
    ? value.trim() || null : null;

export function readWlgProtocols(raw: string | null | undefined, unitId: string, commandId: string): WlgProtocol[] {
  if (!raw || raw.length > 12000) return [];
  try {
    const data: unknown = JSON.parse(raw);
    if (!object(data) || data.version !== 1 || data.source !== "WLG" ||
        data.unitId !== unitId || data.commandId !== commandId ||
        !Array.isArray(data.documents) || data.documents.length > 2) return [];
    const result: WlgProtocol[] = [];
    for (const doc of data.documents) {
      if (!object(doc) || !WLG_DOCUMENT_TYPES.includes(doc.type as WlgDocumentType) ||
          !states.includes(doc.status as WlgProtocolStatus) ||
          (doc.environment !== "production" && doc.environment !== "homologation") ||
          typeof doc.updatedAt !== "string" || !Number.isFinite(Date.parse(doc.updatedAt))) return [];
      const protocol = safeText(doc.protocol, 120);
      // Never present an authorization/cancellation without its recorded identifier.
      if ((doc.status === "AUTHORIZED" || doc.status === "CANCELED") && !protocol) return [];
      const type = doc.type as WlgDocumentType;
      if (result.some(r => r.type === type)) return [];
      result.push({type, status:doc.status as WlgProtocolStatus, environment:doc.environment,
        protocol, code:safeText(doc.code, 40), reason:safeText(doc.reason, 500), updatedAt:doc.updatedAt});
    }
    return result;
  } catch { return []; }
}
export const WLG_PROTOCOL_LABELS: Record<WlgProtocolStatus,string> = {
  PROCESSING:"Em processamento", AUTHORIZED:"Autorizada", REJECTED:"Rejeitada",
  DENIED:"Negada", CANCELED:"Cancelada",
};
