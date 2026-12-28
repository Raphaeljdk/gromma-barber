import { parseFiscalTaxDraft, TAX_GROUPS, type FiscalTaxDraft } from "./wlg-fiscal-tax";
// Draft fiscal profile only. Never stores passwords, CSC or certificates.
export const WLG_PROFILE_KIND = "wlg-fiscal-draft";
export const FISCAL_REGIMES = ["MEI", "SIMPLES", "PRESUMIDO", "REAL"] as const;
export type FiscalDraft = {
  cnpj: string; legalName: string; municipalRegistration: string;
  stateRegistration: string; municipalityCode: string; state: string;
  zip: string; street: string; number: string; district: string;
  regime: typeof FISCAL_REGIMES[number]; serviceCode: string; nbs: string;
  wantsNfse: boolean; wantsNfce: boolean; wantsAutomation: boolean;
  wantsPartner: boolean; savedAt: string; tax: FiscalTaxDraft;
};
const states = new Set("AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" "));
const field = (form: FormData, key: string, max: number) => {
  const value = form.get(key);
  if (typeof value !== "string" || value.trim().length > max || /[\x00-\x1f<>]/.test(value)) throw Error("dados");
  return value.trim();
};
export function parseFiscalDraft(form: FormData): FiscalDraft {
  const cnpj = field(form, "cnpj", 24).toUpperCase().replace(/[.\/\- ]/g, "");
  const legalName = field(form, "legalName", 150);
  const municipalityCode = field(form, "municipalityCode", 7);
  const state = field(form, "state", 2).toUpperCase();
  const zip = field(form, "zip", 9).replace(/-/g, "");
  const regime = field(form, "regime", 20) as FiscalDraft["regime"];
  // Syntactic check only, supports the alphanumeric CNPJ format. Registry verification comes later.
  if (!/^[A-Z0-9]{12}\d{2}$/.test(cnpj) || /^([0-9])\1{13}$/.test(cnpj) ||
      legalName.length < 3 || !/^\d{7}$/.test(municipalityCode) || !states.has(state) ||
      !/^\d{8}$/.test(zip) || !FISCAL_REGIMES.includes(regime)) throw Error("dados");
  const street = field(form, "street", 150), number = field(form, "number", 20), district = field(form, "district", 80);
  if (!street || !number || !district) throw Error("dados");
  const wantsNfse = form.get("wantsNfse") === "on", wantsNfce = form.get("wantsNfce") === "on";
  if (!wantsNfse && !wantsNfce) throw Error("dados");
  return { cnpj, legalName, municipalityCode, state, zip, street, number, district, regime,
    municipalRegistration: field(form, "municipalRegistration", 30), stateRegistration: field(form, "stateRegistration", 30),
    serviceCode: field(form, "serviceCode", 30), nbs: field(form, "nbs", 20),
    wantsNfse, wantsNfce, wantsAutomation: form.get("wantsAutomation") === "on",
    wantsPartner: form.get("wantsPartner") === "on", tax:parseFiscalTaxDraft(form), savedAt: new Date().toISOString() };
}
export function readFiscalDraft(raw?: string | null): FiscalDraft | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const form = new FormData();
    for (const key of ["cnpj","legalName","municipalRegistration","stateRegistration","municipalityCode","state","zip","street","number","district","regime","serviceCode","nbs"]) {
      if (typeof parsed[key] !== "string") return null;
      form.set(key, parsed[key] as string);
    }
    for (const key of ["wantsNfse","wantsNfce","wantsAutomation","wantsPartner"]) if (parsed[key] === true) form.set(key, "on");
    if (parsed.tax && typeof parsed.tax === "object" && !Array.isArray(parsed.tax)) {
      const tax=parsed.tax as Record<string,unknown>;
      for(const group of TAX_GROUPS)for(const f of group.fields){if(typeof tax[f.key]==="string")form.set("tax_"+f.key,tax[f.key] as string);}
    }
    if (typeof parsed.savedAt !== "string" || !Number.isFinite(Date.parse(parsed.savedAt))) return null;
    return { ...parseFiscalDraft(form), savedAt: parsed.savedAt };
  } catch { return null; }
}
export function documentCandidates(kinds: readonly string[]) {
  return { nfse: kinds.includes("SERVICE"), nfce: kinds.includes("PRODUCT"),
    requiresReview: kinds.some(kind => kind !== "SERVICE" && kind !== "PRODUCT") || kinds.length === 0 };
}
