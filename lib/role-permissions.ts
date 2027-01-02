export const STAFF_PERMISSION_KEYS = [
  "VIEW_FINANCE", "VIEW_COMMISSIONS", "VIEW_REPORTS", "VIEW_AUDIT", "MANAGE_CAMPAIGNS",
  "VIEW_PRICING", "VIEW_PRICING_COSTS", "VIEW_PRICING_MARGINS", "EDIT_PRICING_COSTS", "EDIT_PRICING_SHEETS", "SIMULATE_PRICING", "APPROVE_PRICING_SERVICE", "APPROVE_PRICING_PLAN", "APPROVE_PRICING_PACKAGE", "MANAGE_PRICING_ALERTS", "VIEW_PRICING_HISTORY", "EXPORT_PRICING",
] as const;
export type StaffPermission = typeof STAFF_PERMISSION_KEYS[number];
export const STAFF_PERMISSION_LABELS: Record<StaffPermission,string> = {
  VIEW_FINANCE: "Visualizar financeiro",
  VIEW_COMMISSIONS: "Consultar comissões (profissionais: somente próprias)",
  VIEW_REPORTS: "Visualizar relatórios",
  VIEW_AUDIT: "Consultar auditoria",
  MANAGE_CAMPAIGNS: "Gerenciar campanhas e mensagens",
  VIEW_PRICING: "Acessar precificação",
  VIEW_PRICING_COSTS: "Visualizar custos de precificação",
  VIEW_PRICING_MARGINS: "Visualizar margens de precificação",
  EDIT_PRICING_COSTS: "Editar custos e capacidade",
  EDIT_PRICING_SHEETS: "Editar fichas financeiras",
  SIMULATE_PRICING: "Criar simulações financeiras",
  APPROVE_PRICING_SERVICE: "Aprovar preço global de serviço",
  APPROVE_PRICING_PLAN: "Aprovar versão comercial de plano",
  APPROVE_PRICING_PACKAGE: "Aprovar preço de pacote",
  MANAGE_PRICING_ALERTS: "Tratar alertas financeiros",
  VIEW_PRICING_HISTORY: "Consultar histórico de precificação",
  EXPORT_PRICING: "Exportar relatórios de precificação",
};
export const STAFF_PERMISSION_ROLES = ["MANAGER","RECEPTIONIST","BARBER","ACCOUNTANT"] as const;
export type StaffPermissionRole = typeof STAFF_PERMISSION_ROLES[number];
export type StaffPermissions = Partial<Record<StaffPermissionRole,StaffPermission[]>>;
export const DEFAULT_ROLE_PERMISSIONS: Record<StaffPermissionRole,StaffPermission[]> = {
  MANAGER: ["VIEW_FINANCE","VIEW_COMMISSIONS","VIEW_REPORTS","VIEW_AUDIT","MANAGE_CAMPAIGNS"],
  RECEPTIONIST: [],
  BARBER: ["VIEW_COMMISSIONS"],
  ACCOUNTANT: ["VIEW_FINANCE","VIEW_REPORTS"],
};
export function isPermissionRole(role: string): role is StaffPermissionRole {
  return (STAFF_PERMISSION_ROLES as readonly string[]).includes(role);
}
export function permissionsForRole(role: string, config: StaffPermissions): StaffPermission[] {
  if (role === "OWNER" || role === "ADMIN") return [...STAFF_PERMISSION_KEYS];
  if (!isPermissionRole(role)) return [];
  return config[role] ?? DEFAULT_ROLE_PERMISSIONS[role];
}
export function hasStaffPermission(role: string, config: StaffPermissions, permission: StaffPermission): boolean {
  return permissionsForRole(role,config).includes(permission);
}

/** Full financial view requires explicit consent to both confidential dimensions. */
export function canViewPricing(role:string, config:StaffPermissions){return ["VIEW_PRICING","VIEW_PRICING_COSTS","VIEW_PRICING_MARGINS"].every(key=>hasStaffPermission(role,config,key as StaffPermission));}
