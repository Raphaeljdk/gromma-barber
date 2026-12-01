/** Categorias comerciais de produto. Serviços são comissionados no módulo
 * de serviços e não entram como categoria de produtos. */
export const PRODUCT_COMMISSION_CATEGORIES = [
  { id: "COSMETICS", label: "Cosméticos" },
  { id: "DRINKS", label: "Bebidas" },
] as const;
export type ProductCommissionCategory = typeof PRODUCT_COMMISSION_CATEGORIES[number]["id"];
export type ProductCommissionMode = "FIXED" | "SCALED";
export type ProductCommissionRule = {
  mode: ProductCommissionMode;
  fixedPercent: number;
  tiers: { min: number; percent: number }[];
};
export function isProductCommissionCategory(value: string): value is ProductCommissionCategory {
  return PRODUCT_COMMISSION_CATEGORIES.some(c => c.id===value);
}
export function categoryName(value: string | undefined): string {
  return PRODUCT_COMMISSION_CATEGORIES.find(c=>c.id===value)?.label ?? "Sem categoria";
}
/** Para escalonamento, a faixa considera o total de vendas de produto daquela
 * categoria pelo profissional no período, não cada item isoladamente. */
export function resolveProductCommissionRate(
  rule: ProductCommissionRule | undefined, categorySales: number, legacyPercent: number,
): number {
  if(!rule)return legacyPercent;
  if(rule.mode==="FIXED")return rule.fixedPercent;
  const tier=[...rule.tiers].filter(t=>t.min<=categorySales).sort((a,b)=>b.min-a.min)[0];
  return tier?.percent ?? 0;
}

/** Finalidade de entrada independente das categorias comerciais e comissões. */
export const PRODUCT_ENTRY_FORMATS = [
  { id: "RESALE", label: "Revenda" },
  { id: "CONSUMPTION", label: "Consumo" },
  { id: "INPUT", label: "Insumo" },
  { id: "FIXED_ASSET", label: "Ativo imobilizado" },
] as const;
export type ProductEntryFormat = typeof PRODUCT_ENTRY_FORMATS[number]["id"];
export function isProductEntryFormat(value: string): value is ProductEntryFormat {
  return PRODUCT_ENTRY_FORMATS.some(item => item.id === value);
}
export function entryFormatName(value: string | undefined): string {
  return PRODUCT_ENTRY_FORMATS.find(item => item.id === value)?.label ?? "Não classificado";
}
