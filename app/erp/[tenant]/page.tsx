import {requestKey} from "@/lib/totem-items";
import {addCommandItem} from "./checkout-actions";
import { Suspense } from "react";
import { InventoryNotificationProvider, InventoryPurchaseSummary } from "@/components/inventory-notification-provider";
import { unitHours } from "@/lib/unit-hours";
import { PerformancePanel, PricingPanel } from "@/components/business-intelligence-panels";
import { resolveAiSetupStep } from "@/lib/gromma-ai/setup-steps";
import { GrommaAiStepNavigation } from "@/components/gromma-ai-step-navigation";
import { GrommaAiAutomationPanel } from "@/components/gromma-ai-automation-panel";
import { ClubPlansPanel } from "@/components/club-plans-panel";
import { CommissionSelectionTable } from "@/components/commission-selection-table";
import {FeaturedProfessionalSwitch} from "@/components/featured-professional-switch";
import { saveBarbershopUnit } from "./unit-actions";
import { UnitOperationsForm } from "@/components/unit-operations-form";
import { ArchiveUnitButton } from "@/components/archive-unit-button";
import { getBrazilBankDirectory } from "@/lib/bank-directory";
import { BusinessDataSection } from "@/components/business-data-section";
import { BrandingSettingsSection } from "@/components/branding-settings-section";
import { unitPolicy } from "@/lib/unit-operations-policy";
import { SubscriptionReports } from "@/components/subscription-reports";
import { ClubManagementPanels, CLUB_MANAGEMENT_MODULES, type ClubManagementModule } from "@/components/erp-club-management";
import { SUBSCRIPTION_REPORTS } from "@/lib/subscription-reports";
import { FINANCIAL_MANAGEMENT_REPORTS } from "@/lib/management-finance-model";
import { ManagementFinanceReport } from "@/components/management-finance-report";
import {PROFESSIONAL_REPORTS} from "@/lib/professional-reports-model";
import {ProfessionalReports} from "@/components/professional-reports";
import { createClubInvite } from "./subscription-actions";
import type { Prisma } from "@prisma/client";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import {
  BellRing,
  CalendarDays,
  ClipboardList,
  FileText,
  MessageCircle,
  PackageSearch,
  Plus,
  Pencil,
  ChevronDown,
  Trash2,
  ReceiptText,
  Star,
  Store,
  Users,
  WalletCards,
} from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requireTenantAccess } from "@/lib/tenant-auth";
import { logoutTenant } from "@/app/cliente/actions";
import { brl, PLAN_CONFIG, PLAN_FEATURES } from "@/lib/plans";
import { DemoCommissionPay } from "@/components/demo-commission-pay";
import { ErpSidebar, ErpMobileNavigationProvider, ErpMobileMenuButton } from "@/components/erp-sidebar";
import { ErpAccountMenu } from "@/components/erp-account-menu";
import { ACCOUNT_AVATAR_KIND, readAccountAvatar } from "@/lib/account-profile";
import { ArchiveProfessionalButton } from "@/components/archive-professional-button";
import { CustomerPhotos } from "@/components/customer-photos";
import { CustomerDeactivateButton } from "@/components/customer-deactivate-button";
import { ErpCommandPalette } from "@/components/erp-command-palette";
import { SectionPagination } from "@/components/section-pagination";
import { ErpListToolbar } from "@/components/erp-list-toolbar";
import {effectiveServiceMinutes,dueServiceRepurchases} from "@/lib/service-scheduling";
import {ServiceRepurchaseReminders} from "@/components/service-repurchase-reminders";
import {ServiceEditDialog} from "@/components/service-edit-dialog";
import {ArchiveServiceButton} from "@/components/archive-service-button";
import {FinancialSubpage,FINANCIAL_SUBMODULES,type FinancialSubmodule} from "@/components/financial-subpages";
import {ClubPartnerManager} from "@/components/marketing-partners";
import {LoyaltyPointsManager} from "@/components/loyalty-points-manager";
import {LoyaltyRedemptionsReport} from "@/components/loyalty-redemptions-report";
import {MarketingPromotions} from "@/components/marketing-promotions";
import {couponPayments} from "@/lib/coupon-analytics";
import {planColor,planLabel} from "@/lib/plan-colors";
import {eligibleForCampaign} from "@/lib/marketing-audience";
import {TotemSettings} from "@/components/totem-settings";
import {CustomerReports} from "@/components/customer-reports";
import {CUSTOMER_REPORTS} from "@/lib/customer-reports-model";
import {FinanceCurrentDashboard} from "@/components/finance-current-dashboard";
import {classifyFinanceExpense,classifyFinanceOrigin,type FinanceOverviewRow,type FinanceRefundRow} from "@/lib/finance-overview";
import { CommandCheckout } from "@/components/command-checkout";
import { CashRegister } from "@/components/cash-register";
import { CashHistory } from "@/components/cash-history";
import { StockBalance } from "@/components/stock-balance";
import { StockAudit } from "@/components/stock-audit";
import { AppointmentManagementAudit } from "@/components/management-appointment-audit";
import { ManagementCashClosing } from "@/components/management-cash-closing";
import { ManagementProductivity } from "@/components/management-productivity";
import { StockPurchases } from "@/components/stock-purchases";
import { StockInvoices } from "@/components/stock-invoices";
import { CustomerCpfLookup } from "@/components/customer-cpf-lookup";
import { serproCpfAvailable } from "@/lib/serpro-cpf";
import { WlgFiscalRejectionAlert } from "@/components/wlg-fiscal-rejection-alert";
import { WlgFiscalCenter } from "@/components/wlg-fiscal-center";
import { SubscriptionFiscalCenter } from "@/components/subscription-fiscal-center";
import { createCustomerPointsLink } from "./loyalty-actions";
import { tokenHash } from "@/lib/loyalty";
import { FiscalXmlExports } from "@/components/fiscal-xml-exports";
import { StockNotifications } from "@/components/stock-notifications";
import { InventoryNotificationBell } from "@/components/inventory-notification-bell";
import { loadInventoryNotifications } from "@/lib/inventory-notifications";
import { ErpAgendaBoard } from "@/components/erp-agenda-board";
import { ErpOperationalSubpage } from "@/components/erp-operational-subpages";
import { CustomerPurchaseHistory } from "@/components/customer-purchase-history";
import { parseAgendaUnits } from "@/lib/agenda-unit-selection";
import { readWorkspace } from "@/lib/erp-workspace";
import { GROMMA_AI_AUTOMATIONS, readGrommaAiSettings } from "@/lib/gromma-ai/barbershop-settings";
import { GrommaAiSettingsPanel } from "@/components/gromma-ai-settings-panel";
import { GrommaAiSimulator } from "@/components/gromma-ai-simulator";
import { GrommaWhatsappConnectionPanel } from "@/components/gromma-whatsapp-connection-panel";
import { readGrommaWhatsappOnboarding } from "@/lib/gromma-ai/whatsapp-onboarding";
import { effectiveClubMember } from "@/lib/club-lifecycle";
import { hasStaffPermission, permissionsForRole, STAFF_PERMISSION_KEYS, STAFF_PERMISSION_LABELS, STAFF_PERMISSION_ROLES } from "@/lib/role-permissions";
import { calculateCommission } from "@/lib/commission-calculation";
import { subscriptionSalesEnabled } from "@/lib/professional-profile";
import { createProfessional } from "./professional-actions";
import { StockAdjustments } from "@/components/stock-adjustments";
import { PRODUCT_COMMISSION_CATEGORIES,categoryName,PRODUCT_ENTRY_FORMATS,entryFormatName } from "@/lib/product-commission-rules";
import { StockProductCategoryForm } from "@/components/stock-product-category-form";
import { calculateSubscriptionPot } from "@/lib/subscription-commission-pool";
import { addAgendaDays, agendaDateKey, agendaMonthDays, isAgendaDate, type AgendaClientFilter } from "@/lib/agenda";
import { createCustomer, updateCustomer, deactivateCustomer, createFinancialEntry, createService, updateService, createStockMovement, markFinancialPaid, updateAppointmentStatus } from "./actions";
import { isPendingGrommaContract } from "@/lib/contract-status";
import { GrommaPlanCatalog } from "@/components/gromma-plan-catalog";
import { addClubMember, addDeduction, generateClubCharge, processClubBilling, saveCampaign, saveClubPlan, editClubPlan, changeClubMemberPlan, saveCommissionRule, saveServiceCommissionOverride, payCommission, saveCoupon, saveCustomerGroup, saveDocument, saveOperationalSettings, savePromotion, saveTrainingItem, updateClubMemberStatus, saveRolePermissions, changeClubBillingDay, saveSubscriptionPotRate, requestBillingRegularization } from "./module-actions";

function StatusPill({
  children,
  tone = "neutral",
}: {
  children: React.ReactNode;
  tone?: "neutral" | "ready" | "pending" | "pro";
}) {
  return <span className={`erp-status-pill ${tone}`}>{children}</span>;
}

function ModuleCard({
  title,
  description,
  status,
  tone = "neutral",
}: {
  title: string;
  description: string;
  status: string;
  tone?: "neutral" | "ready" | "pending" | "pro";
}) {
  return (
    <article className="card erp-module-card">
      <div className="erp-module-card-head">
        <strong>{title}</strong>
        <StatusPill tone={tone}>{status}</StatusPill>
      </div>
      <p>{description}</p>
    </article>
  );
}

const APPOINTMENT_STATUSES = ["SCHEDULED", "CONFIRMED", "CHECKED_IN", "IN_SERVICE", "COMPLETED", "CANCELED", "NO_SHOW"] as const;
const COMMAND_STATUSES = ["OPEN", "CLOSED", "CANCELED"] as const;
const FINANCIAL_TYPES = ["RECEIVABLE", "PAYABLE"] as const;
const FINANCIAL_STATUSES = ["PENDING", "PAID", "CANCELED"] as const;

function allowedValue<T extends readonly string[]>(value: string, allowed: T): T[number] | undefined {
  return value && allowed.includes(value as T[number]) ? value as T[number] : undefined;
}

const STATUS_LABELS: Record<string, string> = {
  SCHEDULED: "Agendado",
  CONFIRMED: "Confirmado",
  CHECKED_IN: "No local",
  IN_SERVICE: "Em atendimento",
  COMPLETED: "Concluído",
  CANCELED: "Cancelado",
  NO_SHOW: "Não compareceu",
  OPEN: "Aberta",
  CLOSED: "Fechada",
  PENDING: "Pendente",
  PAID: "Pago",
  RECEIVABLE: "Receber",
  PAYABLE: "Pagar",
};

const APPOINTMENT_STATUS_OPTIONS = APPOINTMENT_STATUSES.map((value) => ({
  value,
  label: STATUS_LABELS[value] ?? value,
}));
const COMMAND_STATUS_OPTIONS = COMMAND_STATUSES.map((value) => ({
  value,
  label: STATUS_LABELS[value] ?? value,
}));
const FINANCIAL_TYPE_OPTIONS = FINANCIAL_TYPES.map((value) => ({
  value,
  label: STATUS_LABELS[value] ?? value,
}));
const FINANCIAL_STATUS_OPTIONS = FINANCIAL_STATUSES.map((value) => ({
  value,
  label: STATUS_LABELS[value] ?? value,
}));

const ROLE_LABELS: Record<string, string> = {
  OWNER: "Proprietário",
  MANAGER: "Gerente",
  RECEPTIONIST: "Recepção",
  BARBER: "Barbeiro",
  ACCOUNTANT: "Financeiro",
};

const AUDIENCE_LABELS: Record<string, string> = {
  ALL: "Todos os clientes",
  INACTIVE_30: "Inativos há 30 dias",
  INACTIVE_60: "Inativos há 60 dias",
  INACTIVE_90: "Inativos há 90 dias",
  BIRTHDAY: "Aniversariantes do mês",
  CLUB: "Assinantes do clube",
};

const MODULE_TITLES: Record<string, string> = {
  ...SUBSCRIPTION_REPORTS,
  ...FINANCIAL_MANAGEMENT_REPORTS,
  ...PROFESSIONAL_REPORTS,
  assinantes: "Quantidade de assinantes",
  dashboard: "Dashboard",
  agenda: "Agenda",
  "agenda-feriados": "Cadastro de Feriados",
  "clientes-bloqueados": "Clientes bloqueados",
  "clientes-ranking": "Ranking de clientes",
  "clientes-historico-compras": "Histórico de compras",
  clientes: "Clientes",
  servicos: "Serviços",
  comandas: "Comandas",
  assinaturas: "Clube / Assinaturas",
  "clube-pag": "Dashboard Gromma Pag",
  "clube-reajustes": "Programar reajuste",
  "clube-pagamentos": "Calendário de assinaturas",
  "clube-recebiveis": "Calendário de recebíveis",
  "clube-cancelados": "Clientes cancelados",
  "clube-novos": "Novos contratos",
  "clube-ativos": "Contratos ativos",
  "clube-pote": "Distribuição do pote",
  "clube-planos": "Planos",
  "clube-inadimplentes": "Inadimplentes",
  "clube-saques": "Solicitar saque",
  "clube-transacoes": "Transações financeiras",
  mensagens: "Mensagens",
  "marketing-pontos":"Pontos e recompensas",
  "assinaturas-resgate-pontos":"Resgate de pontos",
  "marketing-cupons":"Cupons",
  "marketing-promocoes-servicos":"Promoções · Serviços",
  "marketing-promocoes-produtos":"Promoções · Produtos e bebidas",
  "marketing-aniversariantes":"Aniversariantes",
  ...CUSTOMER_REPORTS,
  promocoes: "Promoções / Cupons",
  financeiro: "Financeiro",
  "financeiro-contas-pagar": "Contas a pagar",
  "financeiro-contas-receber": "Contas a receber",
  "financeiro-criar-receita": "Criar receita",
  "financeiro-criar-despesa": "Criar despesas",
  "financeiro-despesas": "Despesas",
  "financeiro-categorias": "Categorias financeiras",
  "financeiro-contas-bancarias": "Contas bancárias",
  "financeiro-formas-comanda": "Formas de pagamento · Comanda",
  "financeiro-formas-despesas": "Formas de pagamento · Despesas",
  "financeiro-contabilidade": "Contabilidade",
  "financeiro-cardex": "Kardex",
  "financeiro-relatorio-entrada": "Relatório de entrada",
  "financeiro-relatorio-saida": "Relatório de saída",
  "financeiro-portal-contador": "Portal do contador",
  "financeiro-gromma-nf": "Gromma NF",
  "gromma-ia": "Gromma I.A.",
  skills: "Skills",
  performance: "Performance",
  precificacao: "Precificação",
  caixa: "Caixa",
  "caixa-historico": "Histórico de caixas",
  estoque: "Estoque",
  "estoque-balanco": "Balanço de estoque",
  "estoque-compras": "Solicitação de compra",
  "estoque-ajuste": "Ajuste de estoque",
  "estoque-notas": "Notas fiscais de entrada",
  "auditoria-estoque": "Auditoria de estoque",
  "auditoria-agendamentos": "Auditoria de agendamentos",
  "auditoria-fechamento-caixa": "Fechamento de caixa",
  "auditoria-produtividade": "Produtividade",
  notificacoes: "Notificações",
  comissoes: "Comissões",
  equipe: "Profissionais",
  unidades: "Unidades",
  dados: "Dados gerais do negócio",
  identidade: "Identidade visual",
  "clube-config": "Apresentação do Clube",
  relatorios: "Relatórios",
  gerencial: "Gerencial",
  auditoria: "Auditoria",
  documentos: "Documentos",
  avaliacoes: "Avaliações",
  alertas: "Alertas",
  treinamentos: "Tutoriais / Cursos",
  totem: "Totem / Check-in",
  "totem-personalizacao": "Personalização do totem",
  configuracoes: "Configurações",
  plano: "Plano",
  "funcionarios-destaque": "Funcionários em destaque",
  "grupos-acesso": "Grupos de acesso",
  fatura: "Fatura",
};

const APPOINTMENT_NEXT_ACTION: Record<string, { action: string; label: string }> = {
  SCHEDULED: { action: "confirm", label: "Confirmar" },
  CONFIRMED: { action: "checkin", label: "Check-in" },
  CHECKED_IN: { action: "start", label: "Iniciar" },
  IN_SERVICE: { action: "complete", label: "Concluir" },
};

function operationalBadge(value: string) {
  const positive = ["CONFIRMED", "CHECKED_IN", "IN_SERVICE", "COMPLETED", "CLOSED", "PAID"];
  const negative = ["CANCELED", "NO_SHOW"];
  const tone = positive.includes(value)
    ? "approved"
    : negative.includes(value)
      ? "rejected"
      : "pending";

  return <span className={`badge ${tone}`}>{STATUS_LABELS[value] ?? value}</span>;
}

const requestClock=()=>performance.now();
const sampleRequest=()=>process.env.VERCEL_ENV === "production" && Math.random() < 0.2;
async function WorkspaceContent({render}:{render:()=>Promise<React.ReactNode>}){
  return render();
}

export async function TenantERPView({
  params,
  searchParams,
  moduleId,
}: {
  params: Promise<{ tenant: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
  moduleId?: string;
}) {
  const requestStarted = requestClock();
  // Sample only durations and public module names, never tenant identifiers or business data.
  const measureLoading = sampleRequest();
  const { tenant } = await params;
  const tenantCode = decodeURIComponent(tenant).toUpperCase();
  const viewer = await requireTenantAccess(tenantCode);
  if (viewer.type === "TENANT" && viewer.role === "BARBER") redirect(`/erp/${encodeURIComponent(tenantCode)}/profissional`);
  const qs = await searchParams;

  const valueOf = (key: string) => {
    const value = qs[key];
    return (Array.isArray(value) ? value[0] : value) ?? "";
  };
  const pageOf = (key: string) => {
    const parsed = Number.parseInt(valueOf(key) || "1", 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
  };

  const clientesQ = valueOf("clientesQ").trim();
  const clientesPlano = ["com", "sem"].includes(valueOf("clientesPlano")) ? valueOf("clientesPlano") : "";
  const servicosQ = valueOf("servicosQ").trim();
  const estoqueQ = valueOf("estoqueQ").trim();
  const estoqueFormato = PRODUCT_ENTRY_FORMATS.some(item => item.id === valueOf("estoqueFormato")) ? valueOf("estoqueFormato") : "";
  const estoqueCategoria = PRODUCT_COMMISSION_CATEGORIES.some(category => category.id === valueOf("estoqueCategoria")) ? valueOf("estoqueCategoria") : "";
  const equipeQ = valueOf("equipeQ").trim();
  const unidadesQ = valueOf("unidadesQ").trim();
  const financeiroQ = valueOf("financeiroQ").trim();
  const comandaStatus = allowedValue(valueOf("comandaStatus"), COMMAND_STATUSES);
  const comissoesDe = isAgendaDate(valueOf("comissoesDe")) ? valueOf("comissoesDe") : addAgendaDays(agendaDateKey(new Date()), -29);
  const comissoesAte = isAgendaDate(valueOf("comissoesAte")) ? valueOf("comissoesAte") : agendaDateKey(new Date());
  const invalidCommissionPeriod = Boolean(comissoesDe && comissoesAte && comissoesDe > comissoesAte);
  const comandaDe = isAgendaDate(valueOf("comandaDe")) ? valueOf("comandaDe") : "";
  const comandaAte = isAgendaDate(valueOf("comandaAte")) ? valueOf("comandaAte") : "";
  const invalidCommandPeriod = Boolean(comandaDe && comandaAte && comandaDe > comandaAte);
  const financeiroTipo = allowedValue(valueOf("financeiroTipo"), FINANCIAL_TYPES);
  const financeiroStatus = allowedValue(valueOf("financeiroStatus"), FINANCIAL_STATUSES);
  const agendaDateRaw = valueOf("agendaDate");
  const agendaViewRaw = valueOf("agendaView");
  const agendaProfessional = valueOf("agendaProfessional").trim();
  const agendaUnit = valueOf("agendaUnit").trim();
  const agendaDraftStart = valueOf("startsAt").trim();
  const agendaDraftBarberId = valueOf("barberId").trim();
  const agendaQuickOpen = valueOf("novo") === "1";
  const agendaClientRaw = valueOf("agendaClient");
  const agendaClient: AgendaClientFilter = ["with-plan", "without-plan", "on-site"].includes(agendaClientRaw) ? agendaClientRaw as AgendaClientFilter : "";
  const agendaView = agendaViewRaw === "month"
    ? "month" as const
    : agendaViewRaw === "week"
      ? "week" as const
      : "day" as const;
  const todayDate = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const agendaDate = isAgendaDate(agendaDateRaw) ? agendaDateRaw : todayDate;
  // Período de caixa: pagos por paidAt, pendentes por dueDate.
  const finInicio = isAgendaDate(valueOf("finInicio")) ? valueOf("finInicio") : todayDate.slice(0,8) + "01";
  const finFim = isAgendaDate(valueOf("finFim")) ? valueOf("finFim") : todayDate;
  const invalidFinancePeriod = finInicio > finFim;
  const financePeriodStart = new Date(finInicio + "T00:00:00.000-03:00");
  const financePeriodEnd = new Date(finFim + "T23:59:59.999-03:00");
  const actionOk = valueOf("ok");
  const actionError = valueOf("erro");
  const activeModule = moduleId ?? "dashboard";
  if(activeModule==="mensagens")redirect("/erp/"+encodeURIComponent(tenantCode)+"/gromma-ia?etapa=campanhas");
  if(activeModule==="marketing-promocoes-servicos"||activeModule==="marketing-promocoes-produtos")
    redirect("/erp/"+encodeURIComponent(tenantCode)+"/promocoes");
  const canOperateAi = viewer.type === "ADMIN" || ["OWNER", "MANAGER", "RECEPTIONIST"].includes(viewer.role);
  const aiStep = resolveAiSetupStep(valueOf("etapa"), actionError || actionOk, valueOf("campanha"), canOperateAi);
  const needsRelationship = activeModule === "gromma-ia" && aiStep === "campanhas";
  const needsCustomerList = activeModule === "clientes";
  const needsCustomerDirectory = ["agenda", "assinaturas"].includes(activeModule) || needsRelationship;
  const needsCustomerCount = ["dashboard", "clientes"].includes(activeModule);
  const needsAgendaCount = ["dashboard", "gerencial"].includes(activeModule);
  const needsCommandList = activeModule === "comandas";
  const needsOpenCommands = ["dashboard", "caixa", "gerencial", "alertas"].includes(activeModule);
  const needsProductList = activeModule === "estoque";
  const needsProductCount = ["dashboard", "estoque"].includes(activeModule);
  const needsStockHealth = ["estoque", "alertas"].includes(activeModule);
  const financeSubmodule = FINANCIAL_SUBMODULES.includes(activeModule as FinancialSubmodule);
  const needsFinanceList = ["financeiro","financeiro-contas-pagar","financeiro-contas-receber","financeiro-despesas","financeiro-contabilidade"].includes(activeModule);
  const needsFinanceCount = activeModule === "dashboard";
  const needsFinancialHealth = ["dashboard", "gerencial", "alertas"].includes(activeModule);
  const needsCashAggregates = ["dashboard", "caixa", "gerencial"].includes(activeModule);
  const needsAgendaBoard = activeModule === "agenda";
  const needsProduction = ["dashboard", "comissoes", "gerencial"].includes(activeModule);

  const pageSize = 10;
  const clientesPage = pageOf("clientesPage");
  const servicosPage = pageOf("servicosPage");
  const comandasPage = pageOf("comandasPage");
  const financeiroPage = pageOf("financeiroPage");
  const estoquePage = pageOf("estoquePage");
  const equipePage = pageOf("equipePage");
  const unidadesPage = pageOf("unidadesPage");
  const assinaturasQ = valueOf("assinaturasQ").trim().toLocaleLowerCase("pt-BR");
  const assinaturasPlano = valueOf("assinaturasPlano");
  const assinaturasStatus = valueOf("assinaturasStatus");
  const assinaturasPage = pageOf("assinaturasPage");
  const mensagensPage = pageOf("mensagensPage");
  const promocoesPage = pageOf("promocoesPage");
  const comissoesPage = pageOf("comissoesPage");
  const documentosPage = pageOf("documentosPage");
  const avaliacoesPage = pageOf("avaliacoesPage");
  const treinamentosPage = pageOf("treinamentosPage");

  const foundShop = await prisma.barberShop.findUnique({
    where: { tenantCode },
    include: {
      units: { orderBy: { createdAt: "asc" } },
      users: { where: { active: true }, orderBy: [{ role: "asc" }, { name: "asc" }], omit: { passwordHash: true } },
      services: { where: { active: true }, orderBy: { name: "asc" } },
      subscriptions: { where: { status: "ACTIVE" }, orderBy: { createdAt: "desc" }, take: activeModule === "fatura" ? 1 : 0 },
    },
  });

  if (!foundShop || foundShop.status !== "APPROVED" || !foundShop.accessReleased) notFound();
  const shop = foundShop;
  const ownAccount = viewer.type === "TENANT" ? {
    tenantCode,
    phone: shop.users.find(user => user.id === viewer.userId)?.phone || "",
    avatar: readAccountAvatar((await prisma.centralItem.findUnique({ where: { shop_kind_subject: {
      shop: shop.id, kind: ACCOUNT_AVATAR_KIND, subject: viewer.userId,
    } }, select: { data: true } }))?.data),
  } : undefined;

  const workspace = readWorkspace(shop.enabledFeatures);
  if (activeModule === "precificacao" && viewer.type === "TENANT" && viewer.role !== "OWNER") notFound();
  const financeSelectedUnit = shop.units.some(unit=>unit.id===valueOf("finFilial")&&unit.active) ? valueOf("finFilial") : "";
  const controlledModulePermission = ["clube-pag","clube-pagamentos","clube-recebiveis","clube-pote","clube-transacoes"].includes(activeModule) ? "VIEW_FINANCE"
    : ["clube-cancelados","clube-inadimplentes","clube-novos","clube-ativos"].includes(activeModule) ? "VIEW_REPORTS"
    : Object.hasOwn(FINANCIAL_MANAGEMENT_REPORTS,activeModule) || Object.hasOwn(PROFESSIONAL_REPORTS,activeModule) ? "VIEW_FINANCE"
    : (activeModule==="financeiro" || financeSubmodule || activeModule==="financeiro-gromma-nf") ? "VIEW_FINANCE"
    : activeModule === "comissoes" ? "VIEW_COMMISSIONS"
    : activeModule === "performance" || activeModule === "relatorios" || Object.hasOwn(CUSTOMER_REPORTS,activeModule) || activeModule === "assinaturas-resgate-pontos" || Boolean(SUBSCRIPTION_REPORTS[activeModule]) ? "VIEW_REPORTS"
    : activeModule.startsWith("auditoria") ? "VIEW_AUDIT" : null;
  if (viewer.type === "TENANT" && controlledModulePermission &&
      !hasStaffPermission(viewer.role, workspace.rolePermissions, controlledModulePermission)) notFound();
  const planKey = shop.activePlan ?? shop.requestedPlan;
  const pendingContract = isPendingGrommaContract(shop.enabledFeatures);
  const plan = PLAN_CONFIG[planKey];
  const activeModuleTitle = MODULE_TITLES[moduleId ?? "dashboard"] ?? "Dashboard";
  const isPro = planKey === "PRO";
  const subscription = shop.subscriptions[0];
  const features = planKey === "PRO" ? PLAN_FEATURES.PRO : PLAN_FEATURES.ESSENTIAL;
  const reportUnit=viewer.type==="TENANT"&&viewer.role!=="OWNER"?shop.users.find(u=>u.id===viewer.userId)?.unitId:null;
  const viewerRole = viewer.type === "TENANT" ? viewer.role : "ADMIN";
  const canOperate = viewer.type === "ADMIN" || ["OWNER", "MANAGER", "RECEPTIONIST", "BARBER"].includes(viewerRole);
  const grommaAiSettings = readGrommaAiSettings(shop.enabledFeatures);
  const canManage = viewer.type === "ADMIN" || ["OWNER", "MANAGER"].includes(viewerRole);
  const canFinance = viewer.type === "ADMIN" || ["OWNER", "MANAGER", "ACCOUNTANT"].includes(viewerRole);
  const isOwner = viewerRole === "ADMIN" || viewerRole === "OWNER";
  if(activeModule==="totem-personalizacao"&&!canManage)notFound();
  if (!isOwner && ["grupos-acesso","funcionarios-destaque","fatura","clube-reajustes","clube-saques",
    "financeiro-criar-receita","financeiro-criar-despesa","financeiro-categorias",
    "financeiro-contas-bancarias","financeiro-formas-comanda","financeiro-formas-despesas",
    "marketing-parceiros"].includes(activeModule)) notFound();
  const canManageCampaigns = hasStaffPermission(viewerRole, workspace.rolePermissions, "MANAGE_CAMPAIGNS");
  const auditCanView = viewer.type === "ADMIN" || hasStaffPermission(viewer.role, workspace.rolePermissions, "VIEW_AUDIT");
  const supportEmail = process.env.SUPPORT_EMAIL || "raphaelfreitasdossantos651@gmail.com";
  const supportSubject = encodeURIComponent(`Suporte GROMMA - ${shop.tradeName}`);
  const supportBody = encodeURIComponent(
    `Olá, equipe GROMMA. Preciso de suporte para ${shop.tradeName}.\n\nDescreva aqui o que aconteceu:\n`,
  );
  const supportHref = `mailto:${supportEmail}?subject=${supportSubject}&body=${supportBody}`;

  const shellReady = requestClock();
  async function renderWorkspace() {
  const activeAgendaUnitIds = shop.units.filter(unit => unit.active).map(unit => unit.id);
  const agendaSelectedUnitIds = parseAgendaUnits(valueOf("agendaUnits"), activeAgendaUnitIds, agendaUnit);
  const comissoesUnidadeRaw = valueOf("comissoesUnidade");
  const comissoesUnidade = shop.units.some(unit => unit.id === comissoesUnidadeRaw && unit.active) ? comissoesUnidadeRaw : "";
  const agendaAvailableProfessionalIds = [
    ...shop.users.filter(user =>
      ["OWNER", "MANAGER", "BARBER"].includes(user.role) &&
      (!user.unitId || agendaSelectedUnitIds.includes(user.unitId)),
    ).map(user => user.id),
    "unassigned",
  ];
  const agendaSelectedProfessionalIds = parseAgendaUnits(
    valueOf("agendaProfessionals"), agendaAvailableProfessionalIds, agendaProfessional,
  );
  const agendaAnchorDate = new Date(`${agendaDate}T00:00:00-03:00`);
  const agendaRangeStart = new Date(agendaAnchorDate);
  if (agendaView === "week") {
    const weekDay = agendaRangeStart.getUTCDay();
    agendaRangeStart.setUTCDate(agendaRangeStart.getUTCDate() + (weekDay === 0 ? -6 : 1 - weekDay));
  }
  if (agendaView === "month") {
    agendaRangeStart.setUTCDate(1);
  }
  const agendaRangeEnd = new Date(agendaRangeStart);
  if (agendaView === "month") {
    agendaRangeEnd.setUTCMonth(agendaRangeEnd.getUTCMonth() + 1);
  } else {
    agendaRangeEnd.setUTCDate(agendaRangeEnd.getUTCDate() + (agendaView === "week" ? 7 : 1));
  }

  if (agendaView === "month") {
    const days = agendaMonthDays(agendaDate);
    agendaRangeStart.setTime(new Date(`${days[0]}T00:00:00-03:00`).getTime());
    agendaRangeEnd.setTime(new Date(`${addAgendaDays(days[41], 1)}T00:00:00-03:00`).getTime());
  }

  // Direitos do clube exigem ciclo vigente e nenhuma cobrança vencida em aberto.
  const entitlementNow = new Date();
  const dueChargeQuery = ["agenda", "clientes", "comandas", "assinaturas-resgate-pontos"].includes(activeModule) && workspace.clubCharges.length ? prisma.financialEntry.findMany({
    where: { barberShopId: shop.id, id: { in: workspace.clubCharges.map(charge => charge.entryId) },
      status: "PENDING", dueDate: { lte: entitlementNow } },
    select: { id: true },
  }) : Promise.resolve([]);
  const entitledFor = (dueChargeEntries: {id:string}[]) => {
    const overdueEntryIds = new Set(dueChargeEntries.map(entry => entry.id));
    const blockedMemberIds = new Set(workspace.clubCharges.filter(charge => overdueEntryIds.has(charge.entryId)).map(charge => charge.memberId));
    return workspace.clubMembers.map(member => effectiveClubMember(member, entitlementNow))
      .filter(member => member.status === "ACTIVE" && !blockedMemberIds.has(member.id) &&
        new Date(member.nextBillingAt).getTime() > entitlementNow.getTime());
  };
  const filterCharges = needsCustomerList && clientesPlano ? await dueChargeQuery : undefined;
  const filterPlanCustomerIds = filterCharges ? [...new Set(entitledFor(filterCharges).map(member => member.customerId))] : [];
  const customerWhere: Prisma.CustomerWhereInput = {
    barberShopId: shop.id,
    active: true,
    ...(clientesPlano === "com" ? { id: { in: filterPlanCustomerIds } } : clientesPlano === "sem" ? { id: { notIn: filterPlanCustomerIds } } : {}),
    ...(clientesQ
      ? {
          OR: [
            { name: { contains: clientesQ, mode: "insensitive" as const } },
            { email: { contains: clientesQ, mode: "insensitive" as const } },
            { phone: { contains: clientesQ } },
          ],
        }
      : {}),
  };
  const commandWhere: Prisma.ServiceCommandWhereInput = {
    barberShopId: shop.id,
    ...(valueOf("commandId") ? { id: valueOf("commandId").slice(0, 100) } : {}),
    ...(comandaStatus ? { status: comandaStatus } : {}),
    ...((comandaDe || comandaAte) ? { openedAt: {
      ...(comandaDe ? { gte: new Date(`${comandaDe}T00:00:00-03:00`) } : {}),
      ...(comandaAte ? { lt: new Date(`${addAgendaDays(comandaAte, 1)}T00:00:00-03:00`) } : {}),
    } } : {}),
  };
  const productWhere: Prisma.ProductWhereInput = {
    barberShopId: shop.id,
    active: true,
    AND: [
      ...(estoqueCategoria ? [{ id: { in: Object.entries(workspace.productCategoryAssignments).filter(([, category]) => category === estoqueCategoria).map(([id]) => id) } }] : []),
      ...(estoqueFormato ? [{ id: { in: Object.entries(workspace.productEntryFormats).filter(([, format]) => format === estoqueFormato).map(([id]) => id) } }] : []),
    ],
    ...(estoqueQ
      ? {
          OR: [
            { name: { contains: estoqueQ, mode: "insensitive" as const } },
            { sku: { contains: estoqueQ, mode: "insensitive" as const } },
            { barcode: { contains: estoqueQ } },
          ],
        }
      : {}),
  };
  const financialWhere: Prisma.FinancialEntryWhereInput = {
    barberShopId: shop.id,
    ...(["financeiro-contas-pagar","financeiro-despesas"].includes(activeModule)
       ? {type:"PAYABLE" as const}
       : activeModule==="financeiro-contas-receber" ? {type:"RECEIVABLE" as const}
       : financeiroTipo ? { type: financeiroTipo } : {}),
    ...(financeiroStatus ? { status: financeiroStatus } : {}),
    ...(financeiroQ
      ? {
          OR: [
            { description: { contains: financeiroQ, mode: "insensitive" as const } },
            { category: { contains: financeiroQ, mode: "insensitive" as const } },
          ],
        }
      : {}),
  };

  // Reuse a single request-scoped count when the list covers all active rows.
  const activeCustomers = needsCustomerCount
    ? prisma.customer.count({ where: { barberShopId: shop.id, active: true } }).then(n => n)
    : Promise.resolve(0);
  const activeProducts = needsProductCount
    ? prisma.product.count({ where: { barberShopId: shop.id, active: true } }).then(n => n)
    : Promise.resolve(0);
  const [
    dueChargeEntries,
    customers,
    customersTotal,
    customersAllTotal,
    appointmentCustomers,
    appointmentsAllTotal,
    commands,
    commandsTotal,
    openCommands,
    products,
    productsTotal,
    productsAllTotal,
    financialEntries,
    financialTotal,
    financialAllTotal,
    pendingFinance,
    receivableAggregate,
    payableAggregate,
    agendaBoardAppointments,
    relationshipAppointments,
    commissionCommands,
    stockAggregates,
    stockHealthProducts,
    stockProductDirectory,
  ] = await Promise.all([
    filterCharges ?? dueChargeQuery,
    needsCustomerList
      ? prisma.customer.findMany({
          where: customerWhere,
          orderBy: { createdAt: "desc" },
          skip: (clientesPage - 1) * pageSize,
          take: pageSize,
        })
      : Promise.resolve([]),
    !needsCustomerList ? Promise.resolve(0) : clientesQ || clientesPlano
      ? prisma.customer.count({ where: customerWhere }) : activeCustomers,
    activeCustomers,
    needsCustomerDirectory
      ? prisma.customer.findMany({
          where: { barberShopId: shop.id, active: true },
          orderBy: { name: "asc" },
          take: 1000,
          select: { id: true, name: true, phone: true, whatsapp: true, email: true, birthDate: true },
        })
      : Promise.resolve([]),
    needsAgendaCount ? prisma.appointment.count({ where: { barberShopId: shop.id } }) : Promise.resolve(0),
    needsCommandList
      ? prisma.serviceCommand.findMany({
          where: commandWhere,
          orderBy: { openedAt: "desc" },
          skip: (comandasPage - 1) * pageSize,
          take: pageSize,
          include: { customer: { select: { id: true, barberShopId: true, unitId: true, name: true, email: true, phone: true, whatsapp: true, birthDate: true, notes: true, active: true, createdAt: true, updatedAt: true } }, unit: true, items: true, appointment: true },
        })
      : Promise.resolve([]),
    needsCommandList ? prisma.serviceCommand.count({ where: commandWhere }) : Promise.resolve(0),
    needsOpenCommands ? prisma.serviceCommand.count({ where: { barberShopId: shop.id, status: "OPEN" } }) : Promise.resolve(0),
    needsProductList
      ? prisma.product.findMany({
          where: productWhere,
          orderBy: { name: "asc" },
          skip: (estoquePage - 1) * pageSize,
          take: pageSize,
        })
      : Promise.resolve([]),
    !needsProductList ? Promise.resolve(0) : estoqueQ || estoqueCategoria || estoqueFormato
      ? prisma.product.count({ where: productWhere }) : activeProducts,
    activeProducts,
    needsFinanceList
      ? prisma.financialEntry.findMany({
          where: financialWhere,
          orderBy: { createdAt: "desc" },
          skip: (financeiroPage - 1) * pageSize,
          take: pageSize,
          include: { unit: true },
        })
      : Promise.resolve([]),
    needsFinanceList ? prisma.financialEntry.count({ where: financialWhere }) : Promise.resolve(0),
    needsFinanceCount ? prisma.financialEntry.count({ where: { barberShopId: shop.id } }) : Promise.resolve(0),
    needsFinancialHealth ? prisma.financialEntry.count({ where: { barberShopId: shop.id, status: "PENDING" } }) : Promise.resolve(0),
    needsCashAggregates
      ? prisma.financialEntry.aggregate({
          where: { barberShopId: shop.id, type: "RECEIVABLE" },
          _sum: { amount: true },
        })
      : Promise.resolve({ _sum: { amount: null } }),
    needsCashAggregates
      ? prisma.financialEntry.aggregate({
          where: { barberShopId: shop.id, type: "PAYABLE" },
          _sum: { amount: true },
        })
      : Promise.resolve({ _sum: { amount: null } }),
    needsAgendaBoard
      ? prisma.appointment.findMany({
          where: {
            barberShopId: shop.id,
            startsAt: { gte: agendaRangeStart, lt: agendaRangeEnd },
          },
          orderBy: { startsAt: "asc" },
          include: { customer: { select: { id: true, barberShopId: true, unitId: true, name: true, email: true, phone: true, whatsapp: true, birthDate: true, notes: true, active: true, createdAt: true, updatedAt: true } }, barber: true, service: true, unit: true, command: { include: { items: true } } },
        })
      : Promise.resolve([]),
    needsRelationship
      ? prisma.appointment.groupBy({
          by: ["customerId"],
          where: { barberShopId: shop.id, customerId: { not: null }, status: "COMPLETED", startsAt: { lte: new Date() } },
          _max: { startsAt: true },
        })
      : Promise.resolve([]),
    (activeModule === "dashboard" || activeModule === "gerencial")
      ? prisma.serviceCommand.findMany({
          where: { barberShopId: shop.id, status: "CLOSED" },
          orderBy: { closedAt: "desc" },
          select: {
            total: true,
            appointment: { select: { barber: { select: { id: true } }, service: { select: { id: true, name: true } } } },
            customer: { select: { id: true, name: true } },
          },
          take: 1000,
        })
      : Promise.resolve([]),
    needsStockHealth
      ? prisma.stockMovement.groupBy({
          by: ["productId", "type"],
          where: { barberShopId: shop.id },
          _sum: { quantity: true },
        })
      : Promise.resolve([]),
    needsStockHealth
      ? prisma.product.findMany({
          where: { barberShopId: shop.id, active: true },
          select: { id: true, stockMin: true },
        })
      : Promise.resolve([]),
    activeModule === "estoque"
      ? prisma.product.findMany({
          where: { barberShopId: shop.id, active: true },
          orderBy: { name: "asc" },
          select: { id: true, name: true, sku: true },
        })
      : Promise.resolve([]),
  ]);

  const entitledMembers = entitledFor(dueChargeEntries);
  const activePlanCustomerIds = [...new Set(entitledMembers.map(member => member.customerId))];

  const stockSalesItems = activeModule === "estoque" ? await prisma.commandItem.findMany({
    where: { kind: "PRODUCT", command: { barberShopId: shop.id, status: "CLOSED" } },
    select: { description: true, quantity: true },
    take: 10000,
    orderBy: { createdAt: "desc" },
  }) : [];
  const soldByName = new Map<string, number>();
  for (const item of stockSalesItems) {
    const key = item.description.trim().toLocaleLowerCase("pt-BR");
    soldByName.set(key, (soldByName.get(key) ?? 0) + Number(item.quantity));
  }
  const stockSalesRanking = stockProductDirectory
    .map(product => ({ ...product, quantity: soldByName.get(product.name.trim().toLocaleLowerCase("pt-BR")) ?? 0 }))
    .filter(product => product.quantity > 0)
    .sort((a, b) => b.quantity - a.quantity || a.name.localeCompare(b.name, "pt-BR"));
  const stockSalesLeast = [...stockSalesRanking].sort((a, b) => a.quantity - b.quantity || a.name.localeCompare(b.name, "pt-BR"));
  const auditPage = Math.min(pageOf("auditoriaPage"), 1000);
  const auditWhere: Prisma.AdminAuditLogWhereInput = { barberShopId: shop.id, action: { startsWith: "APPOINTMENT_" } };
  const auditFinanceFrom = isAgendaDate(valueOf("auditFinanceDe")) ? valueOf("auditFinanceDe") : "";
  const auditFinanceTo = isAgendaDate(valueOf("auditFinanceAte")) ? valueOf("auditFinanceAte") : "";
  const auditFinanceActor = valueOf("auditFinanceActor").trim().slice(0,100);
  const financeAuditInvalid = Boolean(auditFinanceFrom && auditFinanceTo && auditFinanceFrom > auditFinanceTo);
  const financeAuditActions = ["FINANCIAL_PAYMENT_CONFIRMED","FINANCIAL_ENTRY_CREATED","COMMAND_DISCOUNT_APPLIED",
    "COMMAND_ITEM_REMOVED","COMMAND_REOPENED","CLUB_PLAN_CHANGE_SCHEDULED","CLUB_STATUS_CHANGE_REQUESTED",
    "CLUB_BILLING_DAY_CHANGED","SUBSCRIPTION_COMMISSION_TIERS_UPDATED","SUBSCRIPTION_POT_RATE_UPDATED","SUBSCRIPTION_POT_SHARE_UPDATED","ROLE_PERMISSIONS_UPDATED",
    "CLUB_REFUND_REQUESTED","CLUB_REFUND_CONFIRMED","CLUB_BROKEN_NONPAYMENT","CLUB_RECONTRACT_AFTER_BREAK",
    "UNIT_HOLIDAY_CREATED"] as const;
  const financeAuditWhere: Prisma.AdminAuditLogWhereInput = {barberShopId:shop.id,action:{in:[...financeAuditActions]},
    ...(auditFinanceFrom || auditFinanceTo ? {createdAt:{
      ...(auditFinanceFrom?{gte:new Date(auditFinanceFrom+"T00:00:00-03:00")}:{}),
      ...(auditFinanceTo?{lt:new Date(new Date(auditFinanceTo+"T00:00:00-03:00").getTime()+86400000)}:{})}}:{}),
    ...(auditFinanceActor ? {adminEmail:{contains:auditFinanceActor,mode:"insensitive"}}:{})};
  const financeAuditPage=Math.min(pageOf("auditFinancePage"),1000);
  const [financeAuditRows,financeAuditCount] = activeModule==="auditoria" && auditCanView && !financeAuditInvalid
    ? await Promise.all([
      prisma.adminAuditLog.findMany({where:financeAuditWhere,orderBy:[{createdAt:"desc"},{id:"desc"}],
        skip:(financeAuditPage-1)*25,take:25}),
      prisma.adminAuditLog.count({where:financeAuditWhere}),
    ]) : [[],0] as const;
  const [auditEvents, auditCount, legacyCancellations] = activeModule === "auditoria" && auditCanView ? await Promise.all([
    prisma.adminAuditLog.findMany({ where: auditWhere, orderBy: { createdAt: "desc" }, skip: (auditPage - 1) * 25, take: 25 }),
    prisma.adminAuditLog.count({ where: auditWhere }),
    prisma.appointment.findMany({ where: { barberShopId: shop.id, status: "CANCELED" }, orderBy: { updatedAt: "desc" }, select: { id: true, startsAt: true, updatedAt: true, customer: { select: { name: true } } }, take: 100 }),
  ]) : [[], 0, []];

  const checkoutProducts = needsCommandList ? await prisma.product.findMany({ where: { barberShopId: shop.id, active: true }, select: { id: true, name: true, salePrice: true }, orderBy: { name: "asc" } }) : [];
  // Históricos reais dos clientes da página atual, sem consultar outras empresas.
  const profileCustomerIds = customers.map(customer => customer.id);
  const [profileVisits, profileCommands] = profileCustomerIds.length ? await Promise.all([
    prisma.appointment.findMany({
      where: { barberShopId: shop.id, customerId: { in: profileCustomerIds } },
      orderBy: { startsAt: "desc" },
      take: 150,
      select: {
        id: true, customerId: true, startsAt: true, status: true,
        barber: { select: { name: true } },
        service: { select: { name: true } },
      },
    }),
    prisma.serviceCommand.findMany({
      where: { barberShopId: shop.id, customerId: { in: profileCustomerIds } },
      orderBy: { openedAt: "desc" },
      take: 150,
      select: {
        id: true, customerId: true, appointmentId: true, openedAt: true, status: true,
        items: { select: { kind: true, description: true } },
      },
    }),
  ]) : [[], []];
  const profileCommandsByAppointment = new Map(profileCommands.filter(cmd => cmd.appointmentId).map(cmd => [cmd.appointmentId, cmd]));
  const pendingItems=canOperate&&commands.length?await prisma.adminAuditLog.findMany({where:{barberShopId:shop.id,action:"TOTEM_ITEM_REQUEST",id:{in:commands.filter(c=>c.status==="OPEN").map(requestKey)}},select:{id:true,details:true}}):[];
  const historyIds=[...new Set(commands.flatMap(c=>c.customerId?[c.customerId]:[]))];
  const [historyCustomers,visitCounts]=historyIds.length?await Promise.all([
    prisma.customer.findMany({where:{barberShopId:shop.id,id:{in:historyIds}},select:{
      id:true,commands:{where:{barberShopId:shop.id,status:"CLOSED"},orderBy:{closedAt:"desc"},take:11,include:{items:true}}
    }}),
    prisma.appointment.groupBy({by:["customerId"],where:{barberShopId:shop.id,customerId:{in:historyIds},status:"COMPLETED"},_count:true,_max:{startsAt:true}})
  ]):[[],[]];
  const visitById=new Map(visitCounts.map(v=>[v.customerId,v]));
  const commandHistories=new Map(historyCustomers.map(c=>[c.id,{history:c.commands,visits:visitById.get(c.id)}]));
  const agendaCustomerIds = [...new Set(agendaBoardAppointments.flatMap((item) => item.customerId ? [item.customerId] : []))];
  const [firstVisits, lastVisits, customerHistories, agendaRecentCommands] = agendaCustomerIds.length ? await Promise.all([
    prisma.appointment.groupBy({
      by: ["customerId"],
      where: { barberShopId: shop.id, customerId: { in: agendaCustomerIds }, status: "COMPLETED" },
      _min: { startsAt: true },
    }),
    prisma.appointment.groupBy({
      by: ["customerId"], where: { barberShopId: shop.id, customerId: { in: agendaCustomerIds }, status: "COMPLETED", startsAt: { lt: new Date() } }, _max: { startsAt: true },
    }),
    prisma.customer.findMany({
      where: { barberShopId: shop.id, id: { in: agendaCustomerIds } },
      select: {
        appointments: {
          where: { barberShopId: shop.id, status: "COMPLETED", startsAt: { lt: new Date() } },
          select: {
            id: true, customerId: true, startsAt: true, status: true,
            service: { select: { name: true } }, barber: { select: { name: true } },
          },
          orderBy: { startsAt: "desc" },
          // One extra entry allows excluding the appointment currently being viewed.
          take: 4,
        },
      },
    }),
    prisma.serviceCommand.findMany({
    where: { barberShopId: shop.id, customerId: { in: agendaCustomerIds }, status: "CLOSED" },
    include: {
      items: { where: { kind: "PRODUCT" }, select: { description: true, quantity: true } },
      appointment: { select: { barber: { select: { name: true } } } },
    },
    orderBy: { closedAt: "desc" },
    take: Math.min(1000, agendaCustomerIds.length * 15),
  }),
  ]) : [[], [], [], []];
  const firstVisitByCustomer = new Map(firstVisits.map((item) => [item.customerId, item._min.startsAt]));
  const lastVisitByCustomer = new Map(lastVisits.map(item => [item.customerId, item._max.startsAt?.toISOString() || null]));
  const previousAppointments = customerHistories.flatMap(customer => customer.appointments);
  const lastThreeByCustomer = new Map<string, {
    id: string; date: string; service: string; professional: string; status: string;
  }[]>();
  for (const previous of previousAppointments) {
    if (!previous.customerId) continue;
    const current = lastThreeByCustomer.get(previous.customerId) ?? [];
    if (current.length >= 4) continue;
    current.push({
      id: previous.id, date: previous.startsAt.toISOString(),
      service: workspace.bookedServices.find(entry => entry.appointmentId === previous.id)?.services.map(v => v.name).join(" + ")
        || previous.service?.name || "Atendimento",
      professional: previous.barber?.name || "Sem preferência", status: previous.status,
    });
    lastThreeByCustomer.set(previous.customerId, current);
  }

  // Use only purchases from this tenant, already closed and linked to this client.
  // Bound the history query to protect the agenda from unbounded scans.
  const recentProductsByCustomer = new Map<string, { description: string; quantity: number; date: string; professional?: string }[]>();
  for (const previous of agendaRecentCommands) {
    if (!previous.customerId || !previous.items.length) continue;
    const collected = recentProductsByCustomer.get(previous.customerId) ?? [];
    if (collected.length >= 5) continue;
    for (const item of previous.items) {
      if (collected.length >= 5) break;
      if (!collected.some(existing => existing.description === item.description)) {
        collected.push({
          description: item.description, quantity: Number(item.quantity),
          date: (previous.closedAt || previous.openedAt).toISOString(),
          professional: previous.appointment?.barber?.name || "Não informado",
        });
      }
    }
    recentProductsByCustomer.set(previous.customerId, collected);
  }

  const activeClubPlans = new Map(workspace.clubPlans.filter((item) => item.active).map((item) => [item.id, item.name]));
  const customerPlan = new Map(entitledMembers.filter(item => activeClubPlans.has(item.planId)).map(item => [item.customerId, activeClubPlans.get(item.planId)!]));
  const dashboardPlanNames=[...new Set(workspace.clubPlans.filter(plan=>plan.active).map(plan=>plan.name))];

  const servicePool = servicosQ
    ? shop.services.filter((service) => service.name.toLowerCase().includes(servicosQ.toLowerCase()))
    : shop.services;
  const servicesTotal = servicePool.length;
  const services = servicePool.slice((servicosPage - 1) * pageSize, servicosPage * pageSize);

  const professionalPool = equipeQ
    ? shop.users.filter((user) =>
        [user.name, user.email, user.role].some((value) =>
          value.toLowerCase().includes(equipeQ.toLowerCase()),
        ),
      )
    : shop.users;
  const professionalsTotal = professionalPool.length;
  const professionals = professionalPool.slice((equipePage - 1) * pageSize, equipePage * pageSize);

  const unitPool = unidadesQ
    ? shop.units.filter((unit) =>
        [unit.name, unit.code, unit.city, unit.state].some((value) =>
          value.toLowerCase().includes(unidadesQ.toLowerCase()),
        ),
      )
    : shop.units;
  const unitsTotal = unitPool.length;
  const unitsPageItems = unitPool.slice((unidadesPage - 1) * pageSize, unidadesPage * pageSize);
  const bankDirectory = ["unidades","financeiro-contas-bancarias"].includes(moduleId??"") ? await getBrazilBankDirectory() : [];

  const inventoryNotices = activeModule === "notificacoes" && isOwner
    ? await loadInventoryNotifications(shop.id, tenantCode, shop.units.map(({id,name,active}) => ({id,name,active})))
    : [];

  const receivables = Number(receivableAggregate._sum.amount ?? 0);
  const payables = Number(payableAggregate._sum.amount ?? 0);
  const cashBalance = receivables - payables;
  const overviewRaw = activeModule === "financeiro" && !invalidFinancePeriod
    ? await prisma.financialEntry.findMany({
      where:{
        barberShopId:shop.id,
        ...(financeSelectedUnit ? {unitId:financeSelectedUnit} : {}),
        OR:[
          {status:"PAID",paidAt:{gte:financePeriodStart,lte:financePeriodEnd}},
          {type:"RECEIVABLE",status:"PENDING",dueDate:{gte:financePeriodStart,lte:financePeriodEnd}},
        ],
      },
      select:{id:true,unitId:true,unit:{select:{name:true}},description:true,category:true,type:true,
        status:true,amount:true,paidAt:true,dueDate:true,createdAt:true},
      orderBy:{createdAt:"desc"},
    }) : [];
  const subscriptionChargeIds = new Set(workspace.clubCharges.map(charge=>charge.entryId));
  const overviewEntries: FinanceOverviewRow[] = overviewRaw.map(entry=>({
    id:entry.id,
    description:entry.description,
    category:entry.category,
    type:entry.type,
    status:entry.status as "PAID"|"PENDING",
    amount:Number(entry.amount),
    date:(entry.status==="PAID"?entry.paidAt:entry.dueDate??entry.createdAt)?.toISOString()??entry.createdAt.toISOString(),
    unitName:entry.unit?.name??"Geral",
    origin:classifyFinanceOrigin(entry.category,subscriptionChargeIds.has(entry.id)),
    expenseGroup:(()=>{
      const subcategory=workspace.financialEntryMetadata[entry.id]?.subcategory??"";
      const config=workspace.financialCategories.find(item=>item.name===entry.category&&
        item.subcategory===subcategory&&(item.type==="PAYABLE"||item.type==="BOTH"));
      return config?.classification==="EXPENSE_FIXED"?"fixas":
        config?.classification==="EXPENSE_COMMISSION"?"comissoes":
        config?.classification==="EXPENSE_OPERATIONAL"?"operacionais":
        classifyFinanceExpense(entry.category);
    })(),
  }));
  const relevantRefunds = activeModule === "financeiro" && !invalidFinancePeriod
    ? workspace.clubRefunds.filter(refund=>{
        const timestamp=refund.status==="COMPLETED"?refund.completedAt:refund.requestedAt;
        if(!timestamp)return false;
        const date=new Date(timestamp);
        return date>=financePeriodStart && date<=financePeriodEnd;
      }) : [];
  // Estornos solicitados têm a venda original como referência; os concluídos
  // já geram uma despesa real no financeiro e não são deduzidos novamente.
  const refundOrigins = relevantRefunds.length
    ? await prisma.financialEntry.findMany({
      where:{barberShopId:shop.id,id:{in:relevantRefunds.map(refund=>refund.entryId)}},
      select:{id:true,unitId:true,unit:{select:{name:true}},amount:true,description:true},
    }) : [];
  const refundOriginById = new Map(refundOrigins.map(entry=>[entry.id,entry]));
  const overviewRefunds: FinanceRefundRow[] = relevantRefunds.flatMap(refund=>{
    const origin=refundOriginById.get(refund.entryId);
    if(!origin || (financeSelectedUnit && origin.unitId!==financeSelectedUnit))return [];
    return [{
      id:refund.id,entryId:refund.entryId,description:origin.description,reason:refund.reason,
      amount:Number(origin.amount),date:(refund.status==="COMPLETED" ? refund.completedAt : refund.requestedAt)??refund.requestedAt,
      unitName:origin.unit?.name??"Geral",status:refund.status,
    }];
  });

  const financeTotals = activeModule === "financeiro" || financeSubmodule
    ? await prisma.financialEntry.groupBy({by:["type","status"],where:{barberShopId:shop.id},_sum:{amount:true}})
    : [];
  const financeValue = (type:"RECEIVABLE"|"PAYABLE",status:"PENDING"|"PAID") =>
    Number(financeTotals.find(row=>row.type===type&&row.status===status)?._sum.amount??0);

  const serviceNameById = new Map(shop.services.map((service) => [service.id, service.name]));
  const waitlist = workspace.waitlist.map((item) => ({
    ...item,
    serviceName: item.serviceId ? serviceNameById.get(item.serviceId) ?? "Serviço" : "Qualquer serviço",
  }));

  const lastAppointmentByCustomer = new Map<string, Date>();
  relationshipAppointments.forEach((item) => {
    if (item.customerId && item._max.startsAt) {
      lastAppointmentByCustomer.set(item.customerId, item._max.startsAt);
    }
  });

  const customersForRelationship = appointmentCustomers.map((customer) => ({
    ...customer,
    lastAppointmentAt: lastAppointmentByCustomer.get(customer.id) ?? null,
  }));

  const now = new Date();
  const daysSince = (date: Date | null) =>
    date ? Math.floor((now.getTime() - date.getTime()) / (24 * 60 * 60 * 1000)) : 9999;
  const inactive30 = customersForRelationship.filter((customer) => Boolean(customer.lastAppointmentAt) && daysSince(customer.lastAppointmentAt) >= 30);
  const inactive60 = customersForRelationship.filter((customer) => Boolean(customer.lastAppointmentAt) && daysSince(customer.lastAppointmentAt) >= 60);
  const inactive90 = customersForRelationship.filter((customer) => Boolean(customer.lastAppointmentAt) && daysSince(customer.lastAppointmentAt) >= 90);
  const currentMonth = Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/Sao_Paulo", month: "numeric" }).format(now));
  const birthdayCustomers = customersForRelationship.filter((customer) => {
    if (!customer.birthDate) return false;
    return Number(customer.birthDate.toISOString().slice(5,7)) === currentMonth;
  });

  const memberCustomers = ["assinaturas", "assinantes"].includes(activeModule) && workspace.clubMembers.length
    ? await prisma.customer.findMany({
        where: { barberShopId: shop.id, id: { in: workspace.clubMembers.map(member => member.customerId) } },
        select: { id: true, name: true },
      })
    : appointmentCustomers;
  const clubMemberRows = workspace.clubMembers.map((member) => ({
    ...effectiveClubMember(member, now),
    customer: memberCustomers.find((customer) => customer.id === member.customerId) ?? null,
    plan: workspace.clubPlans.find((planItem) => planItem.id === effectiveClubMember(member, now).planId) ?? null,
  }));
  const overdueClubMembers = clubMemberRows.filter(
    (member) => member.status === "ACTIVE" && new Date(member.nextBillingAt).getTime() < now.getTime(),
  );
  const productionByUser = new Map<string, number>();
  const serviceRanking = new Map<string, { name: string; count: number; revenue: number }>();
  const customerRanking = new Map<string, { name: string; visits: number; spend: number }>();
  commissionCommands.forEach((command) => {
    const barber = command.appointment?.barber;
    if (barber) {
      productionByUser.set(barber.id, (productionByUser.get(barber.id) ?? 0) + Number(command.total));
    }
    const service = command.appointment?.service;
    if (service) {
      const current = serviceRanking.get(service.id) ?? { name: service.name, count: 0, revenue: 0 };
      current.count += 1;
      current.revenue += Number(command.total);
      serviceRanking.set(service.id, current);
    }
    if (command.customer) {
      const customer = customerRanking.get(command.customer.id) ?? {
        name: command.customer.name,
        visits: 0,
        spend: 0,
      };
      customer.visits += 1;
      customer.spend += Number(command.total);
      customerRanking.set(command.customer.id, customer);
    }
  });

  const serviceCommissionOverrides = (workspace as typeof workspace & { serviceCommissionOverrides?: Record<string, number> }).serviceCommissionOverrides ?? {};
  const commissionByUser = new Map<string, number>();
  for (const command of commissionCommands) {
    const barber = command.appointment?.barber;
    if (!barber) continue;
    const rule = workspace.commissionRules.find((item) => item.userId === barber.id);
    const fallbackPercent = rule?.percent ?? workspace.settings.defaultCommissionPercent;
    const serviceId = command.appointment?.service?.id;
    const percent = serviceId && Object.prototype.hasOwnProperty.call(serviceCommissionOverrides, serviceId)
      ? serviceCommissionOverrides[serviceId] : fallbackPercent;
    commissionByUser.set(barber.id, (commissionByUser.get(barber.id) ?? 0) + Number(command.total) * percent / 100);
  }

  const potStart = new Date(`${comissoesDe}T00:00:00-03:00`);
  const potEndExclusive = new Date(new Date(`${comissoesAte}T00:00:00-03:00`).getTime() + 86400000);
  const subscriptionPot = activeModule === "comissoes" && !invalidCommissionPeriod
    ? await calculateSubscriptionPot(prisma, shop.id, workspace, potStart, potEndExclusive,
        shop.users.filter(user => ["OWNER","MANAGER","BARBER"].includes(user.role)).map(user=>user.id),
        comissoesUnidade || undefined)
    : null;

  const commissionRows = (needsProduction ? await Promise.all(shop.users
    .filter((user) => ["OWNER", "MANAGER", "BARBER"].includes(user.role))
    .map(async (user) => {
      const production = productionByUser.get(user.id) ?? 0;
      const rule = workspace.commissionRules.find((item) => item.userId === user.id);
      const percent = rule?.percent ?? workspace.settings.defaultCommissionPercent;
      const precise = activeModule === "comissoes" && comissoesDe && comissoesAte && !invalidCommissionPeriod
        ? await calculateCommission(prisma, shop.id, user.id, new Date(`${comissoesDe}T00:00:00-03:00`), new Date(new Date(`${comissoesAte}T00:00:00-03:00`).getTime() + 86400000), workspace.settings.defaultCommissionPercent, percent, workspace.serviceCommissionOverrides, workspace.deductions, { workspace, unitId: comissoesUnidade || undefined })
        : null;
      const potCommission = (subscriptionPot?.distributions[user.id]?.amountCents ?? 0) / 100;
      const salesCommission = Number(precise?.categories.SUBSCRIPTION ?? 0);
      const salesBonusEnabled = subscriptionSalesEnabled(
        workspace.professionalProfiles[user.id],
        workspace.professionalExtraRates[user.id]?.subscriptionPercent ?? 0,
        workspace.subscriptionCommissionTiers[user.id] ?? [],
      );
      const grossCommission = precise ? Number(precise.gross) + potCommission
        : (activeModule === "comissoes" ? 0 : (commissionByUser.get(user.id) ?? 0));
      const deductions = precise ? Number(precise.deductions) : workspace.deductions
        .filter((item) => item.userId === user.id)
        .reduce((sum, item) => sum + item.amount, 0);
      return {
        user,
        production: precise ? precise.lines.reduce((total, line) => total + Number(line.base), 0) : (activeModule === "comissoes" ? 0 : production),
        percent,
        grossCommission,
        serviceCommission: Number(precise?.categories.SERVICE ?? 0),
        productCommission: Number(precise?.categories.PRODUCT ?? 0),
        subscriptionCommission: salesCommission + potCommission,
        subscriptionSalesCommission: salesCommission,
        salesBonusEnabled,
        subscriptionPotCommission: potCommission,
        subscriberAttendances: subscriptionPot?.distributions[user.id]?.attendances ?? 0,
        potSharePercent: subscriptionPot?.distributions[user.id]?.sharePercent ?? 0,
        deductions,
        netCommission: Math.max(0, grossCommission - deductions),
      };
    })) : []);

  const commissionPayments = process.env.COMMISSION_PAYMENTS_ENABLED === "true" && (activeModule === "comissoes" || activeModule === "dashboard")
    ? await prisma.commissionPayment.findMany({ where: { barberShopId: shop.id }, include: { professional: { select: { name: true } } }, orderBy: { paidAt: "desc" }, take: 200 })
    : [];
  const canPayCommission = process.env.COMMISSION_PAYMENTS_ENABLED === "true" && isOwner && !comissoesUnidade && Boolean(comissoesDe && comissoesAte && !invalidCommissionPeriod);
  const isPaidForPeriod = (userId: string) => commissionPayments.some(payment => payment.userId === userId && comissoesDe && comissoesAte && payment.periodStart.toISOString().slice(0, 10) <= comissoesAte && payment.periodEnd.toISOString().slice(0, 10) >= comissoesDe);

  const closedRevenue = commissionCommands.reduce((sum, command) => sum + Number(command.total), 0);
  const averageTicket = commissionCommands.length ? closedRevenue / commissionCommands.length : 0;
  const topServices = Array.from(serviceRanking.values()).sort((a, b) => b.revenue - a.revenue).slice(0, 5);
  const topProfessionals = [...commissionRows].sort((a, b) => b.production - a.production).slice(0, 5);
  const topCustomers = Array.from(customerRanking.values()).sort((a, b) => b.spend - a.spend).slice(0, 8);
  // A tela exibe somente avaliações enviadas pelo cliente no portal autenticado.
  // Avaliações manuais anteriores permanecem no histórico interno sem aparecer aqui.
  const customerReviews = workspace.reviews.filter(review=>review.source==="CLIENT_APP")
    .sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
  const reviewAverage = customerReviews.length
    ? customerReviews.reduce((sum, review) => sum + review.score, 0) / customerReviews.length
    : 0;

  const stockByProduct = new Map<string, number>();
  stockAggregates.forEach((row) => {
    const quantity = Number(row._sum.quantity ?? 0);
    const delta = row.type === "OUT" ? -quantity : quantity;
    stockByProduct.set(row.productId, (stockByProduct.get(row.productId) ?? 0) + delta);
  });
  const adjustedProducts = activeModule === "estoque" && products.length ? await prisma.stockMovement.groupBy({by:["productId"],where:{barberShopId:shop.id,type:"ADJUSTMENT",productId:{in:products.map(p=>p.id)}},_count:{_all:true},_max:{createdAt:true}}) : [];
  const lastAdjustment = new Map(adjustedProducts.map(a=>[a.productId,a._max.createdAt]));
  const productStockRows = products.map((product) => ({
    ...product,
    currentStock: stockByProduct.get(product.id) ?? 0,
  }));
  const lowStockProducts = stockHealthProducts.filter(
    (product) => (stockByProduct.get(product.id) ?? 0) <= Number(product.stockMin),
  );

  const normalizeSubscriberName = (name: string) => name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLocaleLowerCase("pt-BR");
  const filteredClubMemberRows = clubMemberRows.filter((member) => {
    const matchesName = !assinaturasQ || normalizeSubscriberName(member.customer?.name ?? "").includes(normalizeSubscriberName(assinaturasQ));
    const matchesPlan = !assinaturasPlano || member.planId === assinaturasPlano;
    const isOverdue = member.status === "ACTIVE" && new Date(member.nextBillingAt).getTime() < now.getTime();
    const matchesStatus = !assinaturasStatus || (assinaturasStatus === "OVERDUE" ? isOverdue : member.status === assinaturasStatus && !isOverdue);
    return matchesName && matchesPlan && matchesStatus;
  });
  const safeAssinaturasPage = Math.min(assinaturasPage, Math.max(1, Math.ceil(filteredClubMemberRows.length / pageSize)));
  const clubMemberPageRows = filteredClubMemberRows.slice(
    (safeAssinaturasPage - 1) * pageSize,
    safeAssinaturasPage * pageSize,
  );
  const selectedCampaign = workspace.campaigns.find(item=>
    item.kind!=="PROMOTION" && item.active && item.id===valueOf("campanha")) ?? null;
  const selectedGroup = selectedCampaign?.groupId ? workspace.customerGroups.find(group=>
    group.id===selectedCampaign.groupId && group.active) : null;
  const audienceForMessages = selectedGroup?.rule ?? selectedCampaign?.audience ?? "ALL";
  const activeClubCustomerIds = new Set(clubMemberRows.filter(member=>member.status==="ACTIVE")
    .map(member=>member.customerId));
  const campaignContacts = selectedCampaign ? customersForRelationship.filter(customer=>
    eligibleForCampaign(customer,audienceForMessages,now,activeClubCustomerIds,workspace.businessTimeZone))
    : customersForRelationship;
  const messageContacts = campaignContacts.slice(
    (mensagensPage - 1) * pageSize,
    mensagensPage * pageSize,
  );
  // O último atendimento concluído por cliente e serviço define o próximo retorno.
  // Esta consulta não envia mensagens: apenas constrói uma fila operacional.
  const repurchaseAppointments=needsRelationship&&canManageCampaigns
    ? await prisma.appointment.findMany({
        where:{barberShopId:shop.id,customerId:{not:null},status:"COMPLETED"},
        select:{id:true,startsAt:true,customerId:true,serviceId:true,
          service:{select:{id:true,name:true}},
          customer:{select:{id:true,name:true,phone:true,whatsapp:true}}},
        orderBy:{startsAt:"desc"},take:4000,
      }):[];
  const bookedServicesByAppointment=new Map(workspace.bookedServices.map(entry=>[entry.appointmentId,entry.services]));
  const repurchaseVisits=repurchaseAppointments.flatMap(item=>{
    if(!item.customer||!item.customerId)return [];
    const booked=bookedServicesByAppointment.get(item.id);
    const serv=booked?.length?booked:(item.service?[{id:item.service.id,name:item.service.name}]:[]);
    return serv.map(service=>({
      customerId:item.customer!.id,serviceId:service.id,serviceName:service.name,
      completedAt:item.startsAt,customerName:item.customer!.name,
      phone:item.customer!.whatsapp||item.customer!.phone||null,
    }));
  });
  const businessToday=new Intl.DateTimeFormat("en-CA",{
    timeZone:workspace.businessTimeZone,year:"numeric",month:"2-digit",day:"2-digit",
  }).format(now);
  const repurchaseReminders=dueServiceRepurchases(
    repurchaseVisits,workspace.serviceCatalogSettings,businessToday,workspace.businessTimeZone);
  const promotionCampaigns = workspace.campaigns.filter((item) => item.kind === "PROMOTION");
  const promotionCampaignPageRows = promotionCampaigns.slice(
    (promocoesPage - 1) * pageSize,
    promocoesPage * pageSize,
  );
  const couponPageRows = workspace.coupons.slice(
    (promocoesPage - 1) * pageSize,
    promocoesPage * pageSize,
  );
  const canViewAllCommissions = viewer.type === "ADMIN" || ["OWNER", "MANAGER"].includes(viewerRole);
  const filteredCommissionRows = commissionRows.filter(row =>
    (canViewAllCommissions || (viewer.type === "TENANT" && row.user.id === viewer.userId)) &&
    (!comissoesUnidade || row.user.unitId === comissoesUnidade || row.subscriberAttendances > 0));
  const documentPageRows = workspace.documents.slice(
    (documentosPage - 1) * pageSize,
    documentosPage * pageSize,
  );
  const safeReviewsPage = Math.min(avaliacoesPage,Math.max(1,Math.ceil(customerReviews.length/pageSize)));
  const reviewPageRows = customerReviews.slice(
    (safeReviewsPage - 1) * pageSize,
    safeReviewsPage * pageSize,
  );
  const treinamentoBusca = valueOf("treinamentosQ").trim().toLocaleLowerCase("pt-BR");
  const treinamentoTipo = ["VIDEO","COURSE","MEDIA"].includes(valueOf("treinamentosTipo"))?valueOf("treinamentosTipo"):"";
  const filteredTraining = workspace.training.filter(item=>
    (!treinamentoTipo||item.kind===treinamentoTipo)&&
    (!treinamentoBusca||[item.title,item.description].some(text=>text.toLocaleLowerCase("pt-BR").includes(treinamentoBusca)))
  );
  const trainingPageRows = filteredTraining.slice(
    (treinamentosPage - 1) * pageSize, treinamentosPage * pageSize,
  );

  const today = new Intl.DateTimeFormat("pt-BR", {
    weekday: "short",
    day: "2-digit",
    month: "short",
    timeZone: workspace.businessTimeZone,
  }).format(new Date());

  if (measureLoading) console.info("[erp-perf]", JSON.stringify({
    module: activeModuleTitle, shellMs: Math.round(shellReady - requestStarted),
    dataMs: Math.round(requestClock() - shellReady),
  }));
  return <>
        {activeModule === "financeiro-gromma-nf" && (
          <section className="demo-section gromma-financial-subpage" aria-label="Gromma NF">
            <div className="section-head"><h2>Central de notas fiscais</h2><span className="badge">WLG · Preparação</span><button type="button" className="btn secondary" title="Disponível após homologação" disabled>Emitir nota fiscal</button></div>
            <WlgFiscalCenter tenantCode={tenantCode} shopId={shop.id} units={shop.units} canEdit={isOwner}
              canView={isOwner||viewerRole==="ACCOUNTANT"} restrictedUnit={reportUnit} query={qs}
              legacyNotes={<SubscriptionFiscalCenter tenantCode={tenantCode} shopId={shop.id} ws={workspace} canAttach={isOwner||viewerRole==="ACCOUNTANT"} query={qs} restrictedUnit={reportUnit}/>}
              legacyXml={<FiscalXmlExports tenantCode={tenantCode} units={shop.units.filter(unit=>!reportUnit||unit.id===reportUnit).map(unit=>({id:unit.id,name:unit.name}))} today={todayDate} restrictedUnit={reportUnit}/>}/>
          </section>
        )}

        {activeModule === "performance" && (
          <PerformancePanel restrictedUnit={reportUnit} owner={viewer.type==="TENANT"?viewer.userId:"admin"} shopId={shop.id} tenantCode={tenantCode} query={qs}
            units={shop.units.filter(u=>!reportUnit||u.id===reportUnit).map(unit => ({ id: unit.id, name: unit.name }))}
            canViewFinance={hasStaffPermission(viewerRole, workspace.rolePermissions, "VIEW_FINANCE")}
            canManageGoals={canManage} workspace={workspace} features={shop.enabledFeatures} />
        )}

        {activeModule === "precificacao" && (
          <PricingPanel shopId={shop.id} tenantCode={tenantCode} query={qs} />
        )}

        {(["agenda-feriados", "clientes-bloqueados", "clientes-ranking"] as const).includes(activeModule as "agenda-feriados" | "clientes-bloqueados" | "clientes-ranking") && (
          <ErpOperationalSubpage
            section={activeModule as "agenda-feriados" | "clientes-bloqueados" | "clientes-ranking"}
            tenantCode={tenantCode}
            shopId={shop.id}
            units={shop.units.map(unit => ({ id: unit.id, name: unit.name, active: unit.active }))}
            blocks={workspace.agendaBlocks}
            canManage={canManage}
            query={qs}
          />
        )}

        {activeModule === "clientes-historico-compras" && <CustomerPurchaseHistory
          shopId={shop.id} tenantCode={tenantCode} query={qs} canManage={canManage} />}

        {activeModule === "dashboard" && <div className="erp-command-center">
          <article className="erp-command-card">
            <CalendarDays size={19} />
            <div><span>Hoje</span><strong>{today}</strong></div>
          </article>
          <article className="erp-command-card">
            <ClipboardList size={19} />
            <div><span>Lista de espera</span><strong>Estrutura pronta</strong></div>
          </article>
          <Link className="erp-command-card" href={`/erp/${encodeURIComponent(tenantCode)}/agenda`}>
            <CalendarDays size={19} />
            <div><span>Horários</span><strong>Consultar agenda</strong></div>
          </Link>
          <Link className="erp-command-card" href={`/erp/${encodeURIComponent(tenantCode)}/servicos`}>
            <Store size={19} />
            <div><span>Produtos / Serviços</span><strong>{shop.services.length} serviços · {productsAllTotal} produtos</strong></div>
          </Link>
          {isOwner && <Link className="erp-command-card" href={`/erp/${encodeURIComponent(tenantCode)}/notificacoes?tipo=compras`}>
            <BellRing size={19} />
            <div><span>Solicitações de compra</span><InventoryPurchaseSummary /></div>
          </Link>}
          {isPro ? (
            <Link className="erp-command-card pro" href={`/erp/${encodeURIComponent(tenantCode)}/totem`}>
              <Store size={19} />
              <div><span>Totem / Tablet</span><strong>Abrir experiência</strong></div>
            </Link>
          ) : (
            <Link className="erp-command-card" href={`/erp/${encodeURIComponent(tenantCode)}/plano`}>
              <Store size={19} />
              <div><span>Totem / Tablet</span><strong>Disponível no Pro</strong></div>
            </Link>
          )}
        </div>}

        {activeModule === "dashboard" && <section id="dashboard" className="demo-section">
          <div className="section-head">
            <div><div className="eyebrow">Dashboard</div><h2>Visão geral da operação</h2></div>
            <StatusPill tone="ready">Atualizado</StatusPill>
          </div>

          <div className="demo-metrics">
            <article className="card demo-metric"><span className="small muted">Clientes</span><strong>{customersAllTotal}</strong><small>clientes ativos</small></article>
            <article className="card demo-metric"><span className="small muted">Equipe ativa</span><strong>{shop.users.length}</strong><small>usuários e profissionais</small></article>
            <article className="card demo-metric"><span className="small muted">Comandas abertas</span><strong>{openCommands}</strong><small>atendimentos em andamento</small></article>
            <article className="card demo-metric"><span className="small muted">Saldo operacional</span><strong>{brl(cashBalance)}</strong><small>a receber menos a pagar</small></article>
          </div>

          <div className="gromma-dashboard-plan-legend" aria-label="Legenda de cores dos planos">
            <strong>Legenda dos planos</strong>
            <div className="gromma-plan-legend">
              {dashboardPlanNames.map(name=><span key={name} className="gromma-plan-legend-item">
                <i style={{background:planColor(name,dashboardPlanNames)}} aria-hidden="true"/>{name}
              </span>)}
              <span className="gromma-plan-legend-item"><i style={{background:planColor(null)}} aria-hidden="true"/>Sem plano</span>
            </div>
          </div>
          <div className="grid grid-3 erp-dashboard-strip">
            <article className="card">
              <span className="small muted">Pendências financeiras</span>
              <strong>{pendingFinance}</strong>
              <small>lançamentos pendentes</small>
            </article>
            <article className="card">
              <span className="small muted">Unidades</span>
              <strong>{shop.units.length}</strong>
              <small>{isPro ? "visão consolidada" : "operação atual"}</small>
            </article>
            <article className="card">
              <span className="small muted">Agenda</span>
              <strong>{appointmentsAllTotal}</strong>
              <small>agendamentos registrados</small>
            </article>
          </div>
        </section>}

        {activeModule === "agenda" && <section id="agenda" className="demo-section">
          {valueOf("checkoutError") && <div role="alert" className="notice error-notice">{valueOf("checkoutError")}</div>}
          {valueOf("checkoutOk") && <div role="status" className="notice success">Comanda atualizada.</div>}
          <div className="section-head">
            <div><div className="eyebrow">Agenda operacional</div><h1 className="agenda-page-title">Agenda, disponibilidade e fila de espera</h1></div>
            <StatusPill tone="ready">Operacional</StatusPill>
          </div>

          <ErpAgendaBoard
            key={`${agendaDate}:${agendaView}:${agendaUnit}:${agendaSelectedUnitIds.join(",")}:${agendaSelectedProfessionalIds.join(",")}:${actionOk}:${actionError}:${agendaQuickOpen}:${agendaDraftStart}:${agendaDraftBarberId}:${valueOf("appointmentId")}:${workspace.agendaBlocks.map(b => b.id).join(",")}:${waitlist.map(w => w.id).join(",")}:${agendaBoardAppointments.map((item) => `${item.id}:${item.status}:${item.updatedAt.getTime()}`).join(",")}`}
            tenantCode={tenantCode}
            planNames={dashboardPlanNames}
            selectedDate={agendaDate}
            view={agendaView}
            appointments={agendaBoardAppointments.map((item) => ({
              id: item.id,
              startsAt: item.startsAt.toISOString(),
              endsAt: item.endsAt?.toISOString() ?? null,
              status: item.status,
              customerId: item.customerId,
              serviceId: item.serviceId,
              customerName: item.customer?.name ?? "Cliente avulso",
              customerPhone: item.customer?.phone ?? item.customer?.whatsapp ?? null,
              source: item.source,
              notes: item.notes,
              lastVisit: item.customerId ? lastVisitByCustomer.get(item.customerId) || null : null,
              customerNotes: item.customer?.notes || null,
              recentProducts: item.customerId ? recentProductsByCustomer.get(item.customerId) ?? [] : [],
              lastThreeAppointments: item.customerId ? (lastThreeByCustomer.get(item.customerId) ?? []).filter(previous => previous.id !== item.id).slice(0, 3) : [],
              price: workspace.bookedServices.find(b => b.appointmentId === item.id)?.services.reduce((sum, service) => sum + service.price, 0) ?? Number(item.service?.price ?? 0),
              hasPlan: Boolean(item.customerId && customerPlan.has(item.customerId)),
              planName: item.customerId ? customerPlan.get(item.customerId) ?? null : null,
              firstVisit: Boolean(item.customerId && (!firstVisitByCustomer.get(item.customerId) || firstVisitByCustomer.get(item.customerId)! >= item.startsAt)),
              birthday: Boolean(item.customer?.birthDate && item.customer.birthDate.toISOString().slice(5, 10) === agendaDateKey(item.startsAt).slice(5)),
              command: item.command ? { id: item.command.id, status: item.command.status, total: Number(item.command.total), items: item.command.items.map((line) => ({ id: line.id, description: line.description, quantity: Number(line.quantity), total: Number(line.total) })) } : null,
              barberId: item.barberId,
              barberName: item.barber?.name ?? "Sem preferência",
              serviceName: workspace.bookedServices.find(b => b.appointmentId === item.id)?.services.map(s => s.name).join(" + ") || item.service?.name || "Atendimento",
              unitId: item.unitId,
              unitName: item.unit.name,
            }))}
            units={shop.units.filter((unit) => unit.active).map((unit) => ({ id: unit.id, name: unit.name, hours:unitHours(workspace,unit.id) }))}
            selectedProfessionalId={agendaSelectedProfessionalIds.length === 1 ? agendaSelectedProfessionalIds[0] : ""}
            selectedProfessionalIds={agendaSelectedProfessionalIds}
            selectedUnitId={agendaSelectedUnitIds.length === 1 ? agendaSelectedUnitIds[0] : ""}
            selectedUnitIds={agendaSelectedUnitIds}
            selectedClientFilter={agendaClient}
            canOperate={canOperate}
            customers={appointmentCustomers.map((item) => ({ id: item.id, name: item.name, phone: item.phone }))}
            services={shop.services.map((item) => ({ id: item.id, name: item.name, price: Number(item.price), durationMinutes: effectiveServiceMinutes(item.durationMinutes,workspace.serviceCatalogSettings[item.id]) }))}
            initialAppointmentId={valueOf("appointmentId") || undefined}
            initialDraft={agendaQuickOpen ? { startsAt: agendaDraftStart || `${agendaDate}T08:00`, barberId: agendaDraftBarberId || agendaProfessional, unitId: agendaUnit } : undefined}
            professionals={shop.users
              .filter((user) => ["OWNER", "MANAGER", "BARBER"].includes(user.role))
              .map((user) => ({ id: user.id, name: user.name, unitId: user.unitId }))}
            settings={workspace.settings}
            blocks={workspace.agendaBlocks}
            waitlist={waitlist}
          />

          {actionOk === "agenda-informacoes" && <div role="status" className="notice erp-inline-notice success">Informações do agendamento atualizadas.</div>}
          {actionOk === "agenda-operacao" && <div role="status" className="notice erp-inline-notice success">Agenda atualizada com sucesso.</div>}
          {actionError === "agenda-operacao" && <div role="alert" className="notice erp-inline-notice error-notice">Não foi possível alterar a agenda. Confira conflitos, bloqueios, horário de funcionamento e se o atendimento ainda pode ser remarcado. Atualize a página antes de tentar novamente.</div>}
          {actionError === "agenda-informacoes" && <div role="alert" className="notice erp-inline-notice error-notice">Não foi possível atualizar as informações do agendamento.</div>}
          {actionError === "banco" && <div role="alert" className="notice erp-inline-notice error-notice">Não foi possível salvar a fila de espera. Tente novamente.</div>}
          {actionOk === "agenda" && <div role="status" className="notice erp-inline-notice success">Agendamento criado com sucesso.</div>}
          {actionOk === "fila-resolvida" && <div role="status" className="notice erp-inline-notice success">Cliente removido da fila de espera.</div>}
          {actionOk === "fila" && <div role="status" className="notice erp-inline-notice success">Cliente adicionado à lista de espera.</div>}
          {actionError === "agenda" && <div role="alert" className="notice erp-inline-notice error-notice">Não foi possível criar o agendamento. Revise os dados informados.</div>}
          {actionError === "agenda-penalidade" && <div role="alert" className="notice erp-inline-notice error-notice">Este cliente está temporariamente bloqueado para novos agendamentos nesta unidade após não comparecimento. Consulte as regras da filial.</div>}
          {actionError === "agenda-conflito" && <div role="alert" className="notice erp-inline-notice error-notice">O profissional já possui um atendimento nesse intervalo.</div>}
          {actionError === "fila" && <div role="alert" className="notice erp-inline-notice error-notice">Revise os dados da lista de espera.</div>}
          {actionOk === "agenda-status" && <div role="status" className="notice erp-inline-notice success">Status do atendimento atualizado.</div>}
          {actionError === "agenda-status" && <div role="alert" className="notice erp-inline-notice error-notice">A transição solicitada não é válida para este atendimento.</div>}
          {actionError === "comanda-pendente" && <div role="alert" className="notice erp-inline-notice error-notice">Este atendimento possui uma comanda aberta. Receba e feche a comanda antes de concluir o atendimento.</div>}
          {actionError === "permissao" && <div className="notice erp-inline-notice">Seu perfil não possui permissão para concluir esta ação.</div>}

        </section>}

        {activeModule === "clientes" && <section id="clientes" className="demo-section">
          <div className="section-head"><div><div className="eyebrow">Cadastros</div></div><StatusPill tone="ready">Operacional</StatusPill></div>
          {actionOk === "cliente" && <div role="status" className="notice erp-inline-notice success">Cliente cadastrado com sucesso.</div>}
          {actionOk === "cliente-atualizado" && <div role="status" className="notice erp-inline-notice success">Cliente e prontuário atualizados.</div>}
          {actionOk === "cliente-desativado" && <div role="status" className="notice erp-inline-notice success">Cliente desativado, com histórico preservado.</div>}
          {actionError === "cliente" && <div role="alert" className="notice erp-inline-notice error-notice">Revise os dados do cliente e tente novamente.</div>}
          {actionError === "permissao" && <div className="notice erp-inline-notice">Seu perfil não possui permissão para concluir esta ação.</div>}
          {canOperate && (
          <details className="erp-quick-create">
            <summary className="btn customer-create-trigger"><Plus size={16} /> Cadastrar novo cliente</summary>
            <form action={createCustomer} className="erp-quick-form">
              <input type="hidden" name="tenantCode" value={tenantCode} />
              <label><span className="label">Nome</span><input className="input" name="name" required maxLength={120} placeholder="Nome completo" /></label>
              <div className="grid grid-2">
                <label><span className="label">Telefone</span><input className="input" name="phone" maxLength={40} placeholder="(00) 00000-0000" /></label>
                <label><span className="label">E-mail</span><input className="input" name="email" type="email" maxLength={180} placeholder="cliente@email.com" /></label>
              </div>
              <div className="grid grid-2">
                <label><span className="label">Nascimento</span><input className="input" name="birthDate" type="date" /></label>
                <label><span className="label">Unidade</span><select className="select" name="unitId"><option value="">Sem unidade específica</option>{shop.units.filter((unit) => unit.active).map((unit) => <option key={unit.id} value={unit.id}>{unit.name}</option>)}</select></label>
              </div>
              <div className="grid grid-2"><label><span className="label">CPF (opcional)</span><input className="input" name="cpf" inputMode="numeric" maxLength={14} placeholder="000.000.000-00" /></label><label><span className="label">Endereço (opcional)</span><input className="input" name="address" maxLength={300} placeholder="Rua, número, bairro, cidade" /></label></div>
              <CustomerCpfLookup tenantCode={tenantCode} enabled={viewer.type==="TENANT"&&isOwner&&serproCpfAvailable(tenantCode)}/>
              <label><span className="label">Como conheceu a barbearia?</span><select className="select" name="discoverySource"><option value="">Não informado</option><option value="INDICACAO">Indicação</option><option value="INSTAGRAM">Instagram</option><option value="FACEBOOK">Facebook</option><option value="FACHADA">Fachada</option><option value="OUTRO">Outro</option></select></label>
              <label><span className="label">Prontuário e observações</span><textarea className="input" name="notes" rows={4} maxLength={4000} placeholder="Preferências e observações sobre o cliente" /></label>
              <button className="btn" type="submit">Salvar cliente</button>
            </form>
          </details>
          )}
          {canManage && <div className="erp-quick-actions"><Link className="btn secondary" href={`/erp/${encodeURIComponent(tenantCode)}/clientes/exportar?formato=xlsx`}>Exportar Excel</Link><Link className="btn secondary" href={`/erp/${encodeURIComponent(tenantCode)}/clientes/exportar?formato=pdf`}>Exportar PDF</Link></div>}
          <div className="erp-kpi-row">
            <Link href={`/erp/${encodeURIComponent(tenantCode)}/clientes#clientes`}><article><span>Todos os clientes</span><strong>{customersAllTotal}</strong><small>Ver todos</small></article></Link>
            <Link href={`/erp/${encodeURIComponent(tenantCode)}/clientes?clientesPlano=com#clientes`}><article><span>Clientes com plano</span><strong>{activePlanCustomerIds.length}</strong><small>Filtrar assinantes ativos</small></article></Link>
            <Link href={`/erp/${encodeURIComponent(tenantCode)}/clientes?clientesPlano=sem#clientes`}><article><span>Clientes sem plano</span><strong>{Math.max(0, customersAllTotal - activePlanCustomerIds.length)}</strong><small>Filtrar sem assinatura</small></article></Link>
          </div>
          <ErpListToolbar
            basePath={`/erp/${encodeURIComponent(tenantCode)}/clientes`}
            searchParams={qs}
            pageParam="clientesPage"
            hash="clientes"
            search={{ param: "clientesQ", value: clientesQ, placeholder: "Buscar por nome, e-mail ou telefone" }}
            autoSubmit
            selects={[{ param: "clientesPlano", value: clientesPlano, label: "Plano", options: [{ value: "com", label: "Com plano" }, { value: "sem", label: "Sem plano" }] }]}
          />
          <div className="erp-customer-directory" role="list" aria-label="Lista de clientes ativos">
            {isOwner&&valueOf("ok")==="link"&&/^[A-Za-z0-9_-]{42,44}$/.test(valueOf("acesso"))&&workspace.loyaltyAccess.some(a=>a.customerId===valueOf("cliente")&&a.tokenHash===tokenHash(valueOf("acesso"))&&Date.parse(a.expiresAt)>Date.now())&&<div className="notice success"><strong>Link privado do cliente:</strong> <a rel="noreferrer" style={{overflowWrap:"anywhere"}} href={"/meu-clube/"+encodeURIComponent(tenantCode)+"/"+encodeURIComponent(valueOf("acesso"))}>{"https://gromma-barber.vercel.app/meu-clube/"+encodeURIComponent(tenantCode)+"/"+encodeURIComponent(valueOf("acesso"))}</a><p>Compartilhe somente com o titular do cadastro.</p></div>}
            {customers.length ? customers.map(customer => (
              <details className="erp-customer-entry" name="erp-customer-prontuario" role="listitem" key={customer.id}>
                <summary className="erp-customer-entry-summary">
                  <span className="erp-customer-entry-avatar" aria-hidden="true">{customer.name.trim().slice(0,1).toLocaleUpperCase("pt-BR")}</span>
                  <span className="erp-customer-entry-identity">
                    <strong>{customer.name}</strong>
                    <span className="erp-customer-entry-mobile-contact">{customer.phone || "Sem telefone"}</span>
                  </span>
                  <span className="erp-customer-entry-phone">{customer.phone || "Sem telefone"}</span>
                  <span className="erp-customer-entry-email">{customer.email || "Sem e-mail"}</span>
                  <span className="erp-customer-entry-tag">Ativo</span>
                  <span className="erp-customer-entry-open"><Pencil size={15} aria-hidden="true"/><span>Prontuário</span><ChevronDown size={15} className="erp-customer-entry-chevron" aria-hidden="true"/></span>
                </summary>
                <div className="erp-customer-entry-detail">
                  {canOperate ? <>
                    <div className="erp-customer-entry-detail-head">
                      <div><h3>Prontuário de {customer.name}</h3><small>Informações, planos, visitas e histórico preservados</small></div>
                    </div>
                    <form action={updateCustomer} className="erp-quick-form">
                      <input type="hidden" name="tenantCode" value={tenantCode} />
                      <input type="hidden" name="customerId" value={customer.id} />
                      <label><span className="label">Nome</span><input className="input" name="name" defaultValue={customer.name} required maxLength={120} /></label>
                      <label><span className="label">Telefone</span><input className="input" name="phone" defaultValue={customer.phone ?? ""} maxLength={40} /></label>
                      <label><span className="label">E-mail</span><input className="input" type="email" name="email" defaultValue={customer.email ?? ""} maxLength={180} /></label>
                      <label><span className="label">Nascimento</span><input className="input" type="date" name="birthDate" defaultValue={customer.birthDate?.toISOString().slice(0, 10) ?? ""} /></label>
                      <label><span className="label">CPF (opcional)</span><input className="input" name="cpf" inputMode="numeric" maxLength={14} defaultValue={customer.cpf ?? ""} /></label>
                      <label><span className="label">Endereço (opcional)</span><input className="input" name="address" maxLength={300} defaultValue={customer.address ?? ""} /></label>
                      <CustomerCpfLookup tenantCode={tenantCode} enabled={viewer.type==="TENANT"&&isOwner&&serproCpfAvailable(tenantCode)}/>
                      <label><span className="label">Prontuário do cliente — preferências, histórico de cortes e observações</span>
                        <textarea className="input" name="notes" rows={5} maxLength={4000} defaultValue={customer.notes ?? ""} placeholder="Corte preferido, observações por atendimento..." />
                      </label>
                      <button className="btn" type="submit">Salvar alterações</button>
                    </form>
                    <div className="erp-profile-sections">
                      <section className="erp-profile-panel">
                        <h3>Plano e assinatura</h3>
                        {workspace.clubMembers.filter(member => member.customerId === customer.id).slice(0, 1).map(member => {
                          const plan = workspace.clubPlans.find(entry => entry.id === member.planId);
                          return <div key={member.id} className="erp-profile-facts">
                            <div><small>Plano</small><strong>{plan?.name ?? "Plano não encontrado"}</strong></div>
                            <div><small>Situação</small><strong>{member.status === "ACTIVE" ? "Ativo" : "Inativo"}</strong></div>
                            <div><small>Início</small><strong>{new Date(member.startedAt).toLocaleDateString("pt-BR")}</strong></div>
                            <div><small>Próxima cobrança</small><strong>{new Date(member.nextBillingAt).toLocaleDateString("pt-BR")}</strong></div>
                            <div><small>Valor mensal</small><strong>{plan ? brl(plan.monthlyAmount) : "—"}</strong></div>
                          </div>;
                        })}
                        {!workspace.clubMembers.some(member => member.customerId === customer.id) && <p className="muted">Cliente sem assinatura cadastrada.</p>}
                        <p className="muted">O método de pagamento e o dia fixo de cobrança precisam ser configurados no módulo de assinaturas.</p>
                        {isOwner&&workspace.clubMembers.some(m=>m.customerId===customer.id)&&<form action={createCustomerPointsLink}><input type="hidden" name="tenantCode" value={tenantCode}/><input type="hidden" name="customerId" value={customer.id}/><input type="hidden" name="returnModule" value="clientes"/><button className="btn secondary">Gerar acesso às faturas do cliente</button><small className="muted"> Link privado de 90 dias; gerar outro invalida o anterior.</small></form>}
                      </section>
                      <section className="erp-profile-panel">
                        <h3>Histórico de visitas</h3>
                        <div className="erp-profile-timeline">
                          {profileVisits.filter(visit => visit.customerId === customer.id).slice(0, 12).map(visit => {
                            const command = profileCommandsByAppointment.get(visit.id);
                            const products = command?.items.filter(item => item.kind === "PRODUCT").map(item => item.description) ?? [];
                            return <article key={visit.id}>
                              <div><strong>{visit.startsAt.toLocaleDateString("pt-BR")}</strong><span className="badge">{STATUS_LABELS[visit.status] ?? visit.status}</span></div>
                              <p><b>Profissional:</b> {visit.barber?.name ?? "Não informado"}</p>
                              <p><b>Serviço:</b> {visit.service?.name ?? command?.items.filter(item => item.kind !== "PRODUCT").map(item => item.description).join(", ") ?? "Não informado"}</p>
                              <p><b>Produtos:</b> {products.length ? products.join(", ") : "Nenhum registrado"}</p>
                            </article>;
                          })}
                          {!profileVisits.some(visit => visit.customerId === customer.id) && <p className="muted">Nenhum agendamento registrado.</p>}
                        </div>
                      </section>
                      <section className="erp-profile-panel">
                        <h3>Histórico de planos</h3>
                        {workspace.clubMembers.filter(member => member.customerId === customer.id).map(member => {
                          const plan = workspace.clubPlans.find(entry => entry.id === member.planId);
                          return <article className="erp-profile-plan" key={member.id}>
                            <strong>{plan?.name ?? "Plano não encontrado"}</strong>
                            <span>{member.status === "ACTIVE" ? "Ativo" : "Inativo"}</span>
                            <span>{plan ? brl(plan.monthlyAmount) : "—"}</span>
                            <small>Contratado em {new Date(member.startedAt).toLocaleDateString("pt-BR")}</small>
                          </article>;
                        })}
                        {!workspace.clubMembers.some(member => member.customerId === customer.id) && <p className="muted">Sem histórico de planos.</p>}
                      </section>
                      <section className="erp-profile-panel">
                        <h3>Cartões de pagamento</h3>
                        <p className="muted">Nenhum cartão armazenado neste prontuário. O cadastro e a exclusão de cartões dependem de um gateway com tokenização segura; números completos e CVV não devem ser salvos no ERP.</p>
                      </section>
                    </div>
                    <CustomerPhotos tenantCode={tenantCode} customerId={customer.id} />
                  </> : <p className="muted">Seu perfil não possui acesso para editar o prontuário.</p>}
                  {canManage && <form action={deactivateCustomer} className="erp-customer-entry-deactivate">
                    <input type="hidden" name="tenantCode" value={tenantCode} />
                    <input type="hidden" name="customerId" value={customer.id} />
                    <CustomerDeactivateButton customerName={customer.name} />
                  </form>}
                </div>
              </details>
            )) : <p className="muted erp-customer-directory-empty">{clientesQ || clientesPlano ? "Nenhum cliente corresponde aos filtros. Revise a busca ou o plano." : "Cadastre o primeiro cliente para iniciar o histórico de atendimentos."}</p>}
          </div>
          <SectionPagination basePath={`/erp/${encodeURIComponent(tenantCode)}/clientes`} searchParams={qs} param="clientesPage" page={clientesPage} total={customersTotal} pageSize={pageSize} hash="clientes" label="clientes" />
        </section>}

        {activeModule === "servicos" && <section id="servicos" className="demo-section gromma-services-registration">
          <div className="section-head"><div><div className="eyebrow">Cadastros</div><h2>Serviços</h2></div><StatusPill tone="ready">Operacional</StatusPill></div>
          {actionOk === "servico" && <div role="status" className="notice erp-inline-notice success">Serviço cadastrado com sucesso.</div>}
          {actionOk === "servico-editado" && <div role="status" className="notice erp-inline-notice success">Serviço atualizado. Agendamentos já registrados foram preservados.</div>}
          {actionOk === "servico-excluido" && <div role="status" className="notice erp-inline-notice success">Serviço excluído do catálogo. Dados históricos preservados.</div>}
          {actionError === "servico-agendado" && <div role="alert" className="notice erp-inline-notice error-notice">Não foi possível excluir. Confira se há agendamentos futuros vinculados ao serviço.</div>}
          {actionError === "servico" && <div role="alert" className="notice erp-inline-notice error-notice">Não foi possível cadastrar o serviço. Revise nome, duração e valor.</div>}
          {actionError === "permissao" && <div className="notice erp-inline-notice">Seu perfil não possui permissão para concluir esta ação.</div>}
          {isOwner && (
          <details className="erp-quick-create">
            <summary><Plus size={15} /> Novo serviço <small>Cadastro operacional</small></summary>
            <form action={createService} className="erp-quick-form gromma-service-create-form">
              <input type="hidden" name="tenantCode" value={tenantCode} />
              <div className="gromma-service-primary-row">
                <label><span className="label">Serviço</span><input className="input" name="name" required maxLength={120} placeholder="Ex.: Corte masculino" /></label>
                <label><span className="label">Duração (min)</span><input className="input" name="durationMinutes" type="number" min="5" max="600" step="5" required /></label>
                <label><span className="label">Valor</span><input className="input" name="price" type="number" min="0" step="0.01" required /></label>
              </div>
              <div className="gromma-service-extra-row">
                <label><span className="label">Tempo em fichas (min)</span><input className="input" name="ticketValue" type="number" min="1" max="600" step="1" placeholder="Usar duração padrão"/></label>
                <label><span className="label">Período para recompra (dias)</span><input className="input" name="repurchaseDays" type="number" min="0" max="3650" step="1" placeholder="Opcional" /></label>
                <label><span className="label">Custo unitário (R$)</span><input className="input" name="costPrice" type="number" min="0" max="99999999" step="0.01" placeholder="Informe o custo direto" required/></label>
                <label><span className="label">Pontos por serviço</span><input className="input" name="pointsEarned" type="number" min="0" max="10000" step="1" defaultValue="0"/><small className="muted">Pontuação do serviço por unidade realizada; 0 não pontua.</small></label>
                <label><span className="label">Categoria</span><input className="input" name="category" list="gromma-service-categories"
                  maxLength={80} placeholder="Selecione ou digite uma categoria"/></label>
                <datalist id="gromma-service-categories">{[...new Set(Object.values(workspace.serviceCatalogSettings).map(config=>config.category).filter(Boolean))].map(category=><option key={category} value={category}/>)}</datalist>
              </div>
              <div className="gromma-service-options">
                <label><input type="checkbox" name="startingFrom"/> A partir de</label>
                <label><input type="checkbox" name="hidden"/> Oculto (exclusivo)</label>
                <label><input type="checkbox" name="walkIn"/> Serviço de encaixe</label>
              </div>
              <p className="small muted">Tempo em fichas substitui a duração na soma da agenda. Um serviço de encaixe soma R$ ao atendimento, mas não acrescenta minutos; deve acompanhar outro serviço.</p>
              <div className="gromma-service-create-footer"><button className="btn" type="submit">Salvar serviço</button></div>
            </form>
          </details>
          )}
          {canManage && <details className="erp-quick-create gromma-service-commission">
            <summary><span className="gromma-service-commission-trigger">Configurar comissão específica por serviço <ChevronDown size={16}/></span></summary>
            <form action={saveServiceCommissionOverride} className="erp-quick-form gromma-service-commission-form">
              <input type="hidden" name="tenantCode" value={tenantCode} />
              <label><span className="label">Serviço</span><select name="serviceId" className="select" required defaultValue=""><option value="" disabled>Selecione um serviço</option>{shop.services.map(service => <option key={service.id} value={service.id}>{service.name}</option>)}</select></label>
              <label><span className="label">Comissão específica (%) — vazio para usar a regra do profissional</span><input className="input" name="percent" type="number" min="0" max="100" step="0.01" placeholder="Ex.: 40" /></label>
              <button className="btn" type="submit">Salvar comissão</button>
            </form>
            <p className="small muted">Altera apenas as regras futuras; pagamentos históricos não são recalculados.</p>
          </details>}
          <ErpListToolbar
            basePath={`/erp/${encodeURIComponent(tenantCode)}/servicos`}
            searchParams={qs}
            pageParam="servicosPage"
            hash="servicos"
            search={{ param: "servicosQ", value: servicosQ, placeholder: "Buscar serviço" }}
          />

          <div className="table-wrap gromma-services-list"><table>
            <thead><tr><th>Serviço</th><th>Tempo de agenda</th><th>Valor</th><th>Custo</th><th>Pontuação do serviço</th><th>Status</th><th>Ações</th></tr></thead>
            <tbody>{servicesTotal ? services.map(service=>{
              const meta=workspace.serviceCatalogSettings[service.id];
              return <tr key={service.id}>
                <td><strong>{service.name}</strong></td>
                <td>{effectiveServiceMinutes(service.durationMinutes,meta)} min{meta?.walkIn?" · Encaixe":""}</td>
                <td>{brl(Number(service.price))}</td>
                <td>{meta?.costPrice==null?"Não informado":brl(meta.costPrice)}</td>
                <td>{meta?.pointsEarned??0} pontos</td>
                <td><span className={"badge "+(meta?.hidden?"pending":"approved")}>{meta?.hidden?"Oculto / exclusivo":"Ativo"}</span></td>
                <td>{isOwner?<div className="gromma-service-row-actions">
                  <ServiceEditDialog tenantCode={tenantCode} service={{
                    id:service.id,name:service.name,durationMinutes:service.durationMinutes,price:Number(service.price),
                  }} meta={meta}/>
                  <ArchiveServiceButton tenantCode={tenantCode} serviceId={service.id} name={service.name}/>
                </div>:<span className="small muted">Somente proprietário</span>}</td>
              </tr>;
            }) : <tr><td colSpan={7} className="muted">Nenhum serviço cadastrado.</td></tr>}</tbody>
          </table></div>
          <SectionPagination basePath={`/erp/${encodeURIComponent(tenantCode)}/servicos`} searchParams={qs} param="servicosPage" page={servicosPage} total={servicesTotal} pageSize={pageSize} hash="servicos" label="serviços" />
        </section>}

        {activeModule === "comandas" && <section id="comandas" className="demo-section">
          {valueOf("checkoutError") && <div role="alert" className="notice error-notice">{valueOf("checkoutError")}</div>}
          {valueOf("checkoutOk") && <div role="status" className="notice success">Operação salva com sucesso.</div>}
          <div className="section-head"><div><div className="eyebrow">Caixa / Comandas</div><h2>Comandas e pagamentos</h2></div><Link className="btn secondary" href={`/erp/${encodeURIComponent(tenantCode)}/caixa`}>Voltar ao caixa</Link></div>
          {actionOk === "comanda" && <div role="status" className="notice erp-inline-notice success">Comanda fechada e financeiro atualizado.</div>}
          {actionError === "comanda" && <div role="alert" className="notice erp-inline-notice error-notice">Não foi possível fechar a comanda.</div>}
          {actionError === "permissao" && <div className="notice erp-inline-notice">Seu perfil não possui permissão para concluir esta ação.</div>}
          {invalidCommandPeriod && <div className="notice error-notice" role="alert">A data inicial não pode ser posterior à data final.</div>}
          <ErpListToolbar
            basePath={`/erp/${encodeURIComponent(tenantCode)}/comandas`}
            searchParams={qs}
            pageParam="comandasPage"
            hash="comandas"
            selects={[{ param: "comandaStatus", value: comandaStatus, label: "Status", options: COMMAND_STATUS_OPTIONS }]}
            dateFields={[{ param: "comandaDe", value: comandaDe, label: "Abertura de" }, { param: "comandaAte", value: comandaAte, label: "Abertura até" }]}
          />
          <div className="table-wrap"><table>
            <thead><tr><th>Abertura</th><th>Cliente</th><th>Unidade</th><th>Itens</th><th>Total</th><th>Status</th><th>Ações</th></tr></thead>
            <tbody>{commands.length ? commands.map((command) => (
              <tr key={command.id}>
                <td>{new Intl.DateTimeFormat("pt-BR",{dateStyle:"short",timeStyle:"short"}).format(command.openedAt)}</td>
                <td><span className="gromma-command-customer" style={{borderLeft:`4px solid ${planColor(command.customerId?customerPlan.get(command.customerId):null,dashboardPlanNames)}`}}>
                {command.customer?.name??"Cliente avulso"}<small>{planLabel(command.customerId?customerPlan.get(command.customerId):null)}</small></span></td><td>{command.unit.name}</td><td>{command.items.length}</td><td>{brl(Number(command.total))}</td><td>{operationalBadge(command.status)}</td>
                <td>
                  {pendingItems.filter(r=>r.id===requestKey(command)).map(r=>{
                    const item=r.details as {code:string;name:string;price:number;unitId:string};
                    if(item.unitId!==command.unitId)return null;
                    return <form action={addCommandItem} key={r.id}>
                      <input type="hidden" name="tenantCode" value={tenantCode}/>
                      <input type="hidden" name="commandId" value={command.id}/>
                      <input type="hidden" name="quantity" value="1"/>
                      <input type="hidden" name="totemRequest" value={r.id}/>
                      <input type="hidden" name="catalogItem" value={item.code}/>
                      {item.code.startsWith("PRODUCT:")&&viewerRole!=="BARBER"&&<select name="sellerId" aria-label="Vendedor" required><option value="">Vendedor</option>{shop.users.filter(u=>u.active&&(!u.unitId||u.unitId===command.unitId)&&["OWNER","MANAGER","BARBER"].includes(u.role)).map(u=><option key={u.id} value={u.id}>{u.name}</option>)}</select>}
                      <button className="btn secondary">Confirmar pedido do totem · {item.name} · {brl(item.price)}</button>
                    </form>
                  })}
                  <CommandCheckout key={`${command.id}:${command.updatedAt.toISOString()}:${valueOf("checkoutOk")}`} tenantCode={tenantCode} canOperate={canOperate} viewerRole={viewerRole} planNames={dashboardPlanNames} sellers={shop.users.filter(user => ["OWNER","MANAGER","BARBER"].includes(user.role)).map(user=>({id:user.id,name:user.name}))} allowReopen={isOwner} error={valueOf("commandId") === command.id ? valueOf("checkoutError") : ""} autoOpen={valueOf("commandId") === command.id} coupons={workspace.coupons.map(c=>({...c,usedTotal:couponPayments(c,workspace.commandPayments).length,usedByCustomer:couponPayments(c,workspace.commandPayments).filter(p=>Boolean(command.customerId)&&p.customerId===command.customerId).length}))} isClubMember={Boolean(command.customerId && workspace.clubMembers.some(member=>member.customerId===command.customerId && member.status==="ACTIVE"))}
                    command={{ id: command.id, customerId:command.customerId,customerName: command.customer?.name ?? "Cliente avulso", customerEmail: command.customer?.email || "", unitName: command.unit.name, status: command.status, total: Number(command.total), subtotal: Number(command.subtotal), discount: Number(command.discount), notes: [command.customer?.notes, command.appointment?.notes].filter(Boolean).join("\n"), plan: command.customerId ? customerPlan.get(command.customerId) || "" : "",
                      items: command.items.map(i => ({ id: i.id, description: i.description, kind: i.kind, quantity: Number(i.quantity), total: Number(i.total) })),
                      history: (commandHistories.get(command.customerId??"")?.history || []).filter(h => h.id !== command.id).slice(0, 10).map(h => ({ id: h.id, date: (h.closedAt || h.openedAt).toISOString(), total: Number(h.total), items: h.items.map(i => ({ id: i.id, description: i.description, kind: i.kind, quantity: Number(i.quantity), total: Number(i.total) })) })),
                      visits: commandHistories.get(command.customerId??"")?.visits?._count || 0,
                      lastVisit: commandHistories.get(command.customerId??"")?.visits?._max.startsAt?.toISOString() || null,
                    }}
                    catalog={[...shop.services.map(i => ({ id: i.id, name: i.name, price: Number(i.price), kind: "SERVICE" })), ...checkoutProducts.map(i => ({ id: i.id, name: i.name, price: Number(i.salePrice), kind: "PRODUCT" }))]}
                    session={workspace.cashSessions.find(session => session.unitId === command.unitId && !session.closedAt)}
                    allowedPaymentMethods={unitPolicy(workspace,command.unitId).paymentMethods}
                    payment={workspace.commandPayments.find(p => p.commandId === command.id)} />
                </td>
              </tr>
            )) : <tr><td colSpan={7} className="muted">Nenhuma comanda encontrada.</td></tr>}</tbody>
          </table></div>
          <SectionPagination basePath={`/erp/${encodeURIComponent(tenantCode)}/comandas`} searchParams={qs} param="comandasPage" page={comandasPage} total={commandsTotal} pageSize={pageSize} hash="comandas" label="comandas" />
        </section>}

        {activeModule==="totem-personalizacao"&&<TotemSettings tenantCode={tenantCode} tradeName={shop.tradeName} units={shop.units} features={shop.enabledFeatures} query={qs} isPro={isPro} canManage={canManage}/>}
        {activeModule==="relatorios"&&hasStaffPermission(viewerRole,workspace.rolePermissions,"VIEW_FINANCE")&&<section className="card" style={{padding:16}}><h2>Relatórios financeiros</h2><div className="actions">{Object.entries(FINANCIAL_MANAGEMENT_REPORTS).map(([id,label])=><Link key={id} className="btn secondary" href={"/erp/"+encodeURIComponent(tenantCode)+"/"+id}>{label}</Link>)}</div></section>}
        {Object.hasOwn(CUSTOMER_REPORTS,activeModule)&&<CustomerReports view={activeModule} shopId={shop.id} tenantCode={tenantCode} workspace={workspace} query={qs} canAudit={auditCanView}/>}
        {activeModule==="assinaturas-resgate-pontos"&&<LoyaltyRedemptionsReport tenantCode={tenantCode} shopId={shop.id} ws={workspace} activeCustomerIds={activePlanCustomerIds} query={qs}/>}
        {activeModule==="marketing-pontos"&&<LoyaltyPointsManager tenantCode={tenantCode}
          shopId={shop.id} ws={workspace} isOwner={isOwner} query={qs}/>}
        {["promocoes","marketing-cupons","marketing-aniversariantes"].includes(activeModule)&&
          <MarketingPromotions tenantCode={tenantCode} shopId={shop.id} ws={workspace}
            view={activeModule as "promocoes"|"marketing-cupons"|"marketing-aniversariantes"}
            isOwner={isOwner} error={actionError} ok={actionOk}
            couponQuery={valueOf("cupomQ")} couponStatusFilter={valueOf("cupomStatus")}
            couponSelectedId={valueOf("cupomId")}/>}
        {activeModule==="marketing-parceiros"&&<ClubPartnerManager tenantCode={tenantCode}
          partners={workspace.clubPartners} isOwner={isOwner} ok={actionOk} error={actionError}/>}

        {CLUB_MANAGEMENT_MODULES.includes(activeModule as ClubManagementModule) &&
          <ClubManagementPanels tenantCode={tenantCode} shopId={shop.id} workspace={workspace}
            view={activeModule as ClubManagementModule} month={valueOf("clubeMes")} query={qs}
            isOwner={isOwner} ok={actionOk} error={actionError}/>}

        {activeModule==="clube-planos"&&<ClubPlansPanel tenantCode={tenantCode} plans={workspace.clubPlans} contractFiles={isOwner ? await prisma.clubPlanContract.findMany({where:{barberShopId:shop.id},select:{planId:true,fileName:true,size:true}}) : []} services={shop.services.map(s=>({id:s.id,name:s.name}))} products={await prisma.product.findMany({where:{barberShopId:shop.id,active:true},select:{id:true,name:true}})} categories={workspace.stockCategories.map(s=>({id:s,name:s}))} professionals={shop.users.filter(u=>["OWNER","MANAGER","BARBER"].includes(u.role)).map(u=>({id:u.id,name:u.name}))} isOwner={isOwner} ok={actionOk} error={actionError}/>}
        {Object.hasOwn(FINANCIAL_MANAGEMENT_REPORTS,activeModule) && <ManagementFinanceReport view={activeModule} shopId={shop.id} tenantCode={tenantCode} workspace={workspace} query={qs}/>}
        {Object.hasOwn(PROFESSIONAL_REPORTS,activeModule) && <ProfessionalReports view={activeModule} shopId={shop.id} tenantCode={tenantCode} workspace={workspace} query={qs}/>}
        {SUBSCRIPTION_REPORTS[activeModule] && <SubscriptionReports report={activeModule} tenantCode={tenantCode} shopId={shop.id} workspace={workspace} canFinance={isOwner} searchParams={qs} />}

        {activeModule === "assinaturas" && <section id="assinaturas" className="demo-section">
          <div className="section-head">
            <div><div className="eyebrow">Clube de assinaturas</div><h2>Planos, assinantes e cobranças</h2></div>
            <div className="erp-section-actions">
              <StatusPill tone="ready">Operacional interno</StatusPill>
              {isOwner && overdueClubMembers.length > 0 && (
                <form action={processClubBilling}>
                  <input type="hidden" name="tenantCode" value={tenantCode} />
                  <button className="btn secondary" type="submit">Processar recorrência ({overdueClubMembers.length})</button>
                </form>
              )}
            </div>
          </div>

          <div className="erp-kpi-row">
            <article><span>Planos ativos</span><strong>{workspace.clubPlans.filter((item) => item.active).length}</strong><small>configurados pela barbearia</small></article>
            <article><span>Assinantes ativos</span><strong>{clubMemberRows.filter((item) => item.status === "ACTIVE").length}</strong><small>clientes vinculados</small></article>
            <article><span>Cobranças vencidas</span><strong>{overdueClubMembers.length}</strong><small>pedem regularização</small></article>
            <article><span>MRR do clube</span><strong>{brl(clubMemberRows.filter((item) => item.status === "ACTIVE").reduce((sum, item) => sum + (item.plan?.monthlyAmount ?? 0), 0))}</strong><small>recorrência configurada</small></article>
          </div>

          {actionOk === "plano-editado" && <div role="status" className="notice erp-inline-notice success">Plano atualizado. Cobranças anteriores preservadas.</div>}
          {actionOk === "plano-alterado" && <div role="status" className="notice erp-inline-notice success">Plano do assinante atualizado para as próximas cobranças.</div>}
          {actionOk === "plano" && <div role="status" className="notice erp-inline-notice success">Plano do clube criado.</div>}
          {actionError === "regularizacao" && <div role="alert" className="notice error-notice">Recontratação após inadimplência exige autorização do administrador e referência de regularização.</div>}
          {actionOk === "assinante" && <div role="status" className="notice erp-inline-notice success">Assinante incluído no clube.</div>}
          {actionOk === "cobranca" && <div role="status" className="notice erp-inline-notice success">Cobrança gerada no Financeiro.</div>}
          {actionOk === "recorrencia" && <div role="status" className="notice erp-inline-notice success">Recorrência vencida processada e enviada ao Financeiro.</div>}
          {actionOk === "assinante-status" && <div role="status" className="notice erp-inline-notice success">Situação do assinante atualizada.</div>}
          {["plano","assinante","assinante-status","cobranca","recorrencia","banco"].includes(actionError) && <div role="alert" className="notice erp-inline-notice error-notice">Não foi possível concluir a operação do clube.</div>}

          <div className="erp-two-column-workspace">
            <article className="card erp-workspace-card">
              <div className="erp-card-title"><div><span>Planos do clube</span><strong>Benefícios e recorrência</strong></div><StatusPill tone="ready">Persistente</StatusPill></div>
              {isOwner && (
                <form action={saveClubPlan} className="erp-compact-form">
                  <input type="hidden" name="tenantCode" value={tenantCode} />
                  <div className="grid grid-2">
                    <label><span className="label">Nome do plano</span><input className="input" name="name" required placeholder="Ex.: Clube Corte Mensal" /></label>
                    <label><span className="label">Mensalidade</span><input className="input" name="monthlyAmount" type="number" min="0" step="0.01" required /></label>
                  </div>
                  <div className="grid grid-2">
                    <label><span className="label">Usos por mês</span><input className="input" name="visitsPerMonth" type="number" min="0" step="1" placeholder="0 = ilimitado" /></label>
                    <label><span className="label">Benefícios</span><input className="input" name="benefits" placeholder="Corte, barba, desconto em produtos..." /></label>
                  </div>
                  <button className="btn" type="submit">Criar plano</button>
                </form>
              )}
              {isOwner && <details className="erp-quick-create"><summary>Editar plano existente</summary><form action={editClubPlan} className="erp-compact-form"><input type="hidden" name="tenantCode" value={tenantCode}/><label><span className="label">Plano para editar</span><select name="planId" className="select" required defaultValue=""><option value="" disabled>Selecione</option>{workspace.clubPlans.map(plan => <option key={plan.id} value={plan.id}>{plan.name}</option>)}</select></label><label><span className="label">Novo nome</span><input className="input" name="name" required minLength={2} placeholder="Nome atualizado"/></label><div className="grid grid-2"><label><span className="label">Nova mensalidade (R$)</span><input className="input" name="monthlyAmount" type="number" min="0" step="0.01" required/></label><label><span className="label">Usos por mês (0 = ilimitado)</span><input className="input" name="visitsPerMonth" type="number" min="0" step="1" defaultValue={0}/></label></div><label><span className="label">Benefícios</span><input className="input" name="benefits"/></label><p className="small muted">Atualiza as condições do plano para futuras cobranças. Recebíveis já gerados não são alterados.</p><button className="btn" type="submit">Salvar alterações do plano</button></form></details>}
              <div className="erp-stacked-list">
                {workspace.clubPlans.length ? workspace.clubPlans.map((clubPlan) => (
                  <div key={clubPlan.id}>
                    <div><strong>{clubPlan.name}</strong><span>{clubPlan.visitsPerMonth ? `${clubPlan.visitsPerMonth} usos/mês` : "Uso ilimitado"}</span></div>
                    <div><strong>{brl(clubPlan.monthlyAmount)}</strong><span>{clubPlan.active ? "Ativo" : "Inativo"}</span></div>
                  </div>
                )) : <small className="muted">Crie o primeiro plano recorrente da barbearia.</small>}
              </div>
            </article>

            <article className="card erp-workspace-card">
              <div className="erp-card-title"><div><span>Assinantes</span><strong>Vínculo e cobrança</strong></div><StatusPill tone="pending">Cobrança interna · sem gateway</StatusPill></div>
              {canOperate && workspace.clubPlans.some((item) => item.active) && (
                <form action={addClubMember} className="erp-compact-form">
                  <input type="hidden" name="tenantCode" value={tenantCode} />
                  <label><span className="label">Cliente</span><select className="select" name="customerId" required defaultValue=""><option value="" disabled>Selecione</option>{appointmentCustomers.map((customer) => <option key={customer.id} value={customer.id}>{customer.name}</option>)}</select></label>
                  <label><span className="label">Plano</span><select className="select" name="planId" required defaultValue=""><option value="" disabled>Selecione</option>{workspace.clubPlans.filter((item) => item.active).map((clubPlan) => <option key={clubPlan.id} value={clubPlan.id}>{clubPlan.name} · {brl(clubPlan.monthlyAmount)}</option>)}</select></label>
                  <label><span className="label">Vendedor da assinatura</span><select className="select" name="sellerId" defaultValue=""><option value="">Sem indicação</option>{shop.users.filter(u=>u.active).map(u=><option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
                  <label className="erp-check-row"><input type="checkbox" name="chargeNow" defaultChecked /><span>Gerar primeira cobrança no Financeiro</span></label>
                  {isOwner && <details><summary>Recontratação após ruptura por inadimplência</summary>
                    <p className="small muted">Para clientes que romperam por dois ciclos não pagos, confirme antes, fora do sistema, a regularização e a eventual multa definida em contrato. A nova assinatura não cancela débitos históricos.</p>
                    <label><span className="label">Referência do comprovante / regularização</span><input className="input" name="regularizationReference" maxLength={200}/></label>
                    <label><span className="label">Motivo / autorização</span><input className="input" name="regularizationReason" maxLength={600}/></label>
                  </details>}
                  <button className="btn" type="submit">Adicionar assinante</button>
                </form>
              )}
              {(canManage || (viewer.type === "TENANT" && viewer.role === "RECEPTIONIST")) && <details className="erp-quick-create"><summary>Link de contratação para o cliente</summary>
                <p>O cliente poderá escolher o plano e informar quem vendeu. Link individual, válido por 7 dias e para uma contratação.</p>
                <form action={createClubInvite} className="erp-compact-form"><input type="hidden" name="tenantCode" value={tenantCode}/><label><span className="label">Cliente</span><select className="select" name="customerId" required defaultValue=""><option value="" disabled>Selecione</option>{appointmentCustomers.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label><button className="btn secondary" type="submit">Gerar link individual</button></form>
              </details>}
              {/^[a-f0-9]{64}$/.test(valueOf("convite")) && canOperate && <div className="notice"><p>Link individual criado. Compartilhe apenas com o cliente correspondente.</p><a target="_blank" rel="noreferrer" href={`/clube/${encodeURIComponent(tenantCode)}/${valueOf("convite")}`}>Abrir contratação do cliente</a><p className="small muted">Copie o endereço do link para enviar ao cliente. Nenhuma mensagem foi enviada automaticamente.</p></div>}
              {actionOk === "vencimento" && <p className="notice">Dia de vencimento atualizado e auditado.</p>}
              {actionError === "vencimento" && <p role="alert">Não foi possível alterar o vencimento. Verifique a assinatura e o motivo.</p>}
              {actionOk === "troca-programada" && <p className="notice">Troca de plano programada para o próximo vencimento.</p>}
              {actionError === "motivo" && <p role="alert">Informe um motivo com pelo menos 5 caracteres.</p>}
              {actionError === "convite" && <p role="alert">Não foi possível criar o link. Confira o cliente selecionado.</p>}
              {isOwner && <details className="erp-quick-create"><summary>Trocar plano de um assinante</summary><form action={changeClubMemberPlan} className="erp-compact-form"><input type="hidden" name="tenantCode" value={tenantCode}/><label><span className="label">Assinante</span><select name="memberId" className="select" required defaultValue=""><option value="" disabled>Selecione</option>{clubMemberRows.filter(member => member.status !== "CANCELED").map(member => <option key={member.id} value={member.id}>{member.customer?.name ?? "Cliente"} — {member.plan?.name ?? "Plano removido"}</option>)}</select></label><label><span className="label">Novo plano</span><select name="planId" className="select" required defaultValue=""><option value="" disabled>Selecione</option>{workspace.clubPlans.filter(plan => plan.active).map(plan => <option key={plan.id} value={plan.id}>{plan.name} — {brl(plan.monthlyAmount)}</option>)}</select></label><label><span className="label">Motivo da troca</span><input className="input" name="reason" required minLength={5} maxLength={600} placeholder="Motivo informado pelo assinante" /></label><p className="small muted">A troca será programada para o próximo vencimento, sem cobrança proporcional. As cobranças já emitidas são preservadas.</p><button className="btn" type="submit">Programar troca</button></form></details>}
              <form method="get" action={`/erp/${encodeURIComponent(tenantCode)}/assinaturas`} className="erp-compact-form" style={{ marginTop: 16, marginBottom: 16 }}>
                <label><span className="label">Buscar assinante pelo nome do cliente</span><input className="input" name="assinaturasQ" type="search" placeholder="Digite o nome do cliente" defaultValue={valueOf("assinaturasQ")} /></label>
                <div className="grid grid-2">
                  <label><span className="label">Tipo de plano</span><select className="select" name="assinaturasPlano" defaultValue={assinaturasPlano}><option value="">Todos os planos</option>{workspace.clubPlans.map((plan) => <option key={plan.id} value={plan.id}>{plan.name}</option>)}</select></label>
                  <label><span className="label">Status do plano</span><select className="select" name="assinaturasStatus" defaultValue={assinaturasStatus}><option value="">Todos os status</option><option value="ACTIVE">Ativo</option><option value="OVERDUE">Vencido</option><option value="PAUSED">Pausado</option><option value="CANCELED">Cancelado</option></select></label>
                </div>
                <button className="btn" type="submit">Buscar e filtrar</button>
              </form>
              <p className="small muted">{filteredClubMemberRows.length} assinante(s) encontrado(s)</p>
              <div className="table-wrap erp-inner-table"><table>
                <thead><tr><th>Cliente</th><th>Plano</th><th>Próxima cobrança</th><th>Status</th><th>Ação</th></tr></thead>
                <tbody>{filteredClubMemberRows.length ? clubMemberPageRows.map((member) => {
                  const overdue = member.status === "ACTIVE" && new Date(member.nextBillingAt).getTime() < now.getTime();
                  return (
                    <tr key={member.id}>
                      <td><strong>{member.customer?.name ?? "Cliente"}</strong>{member.brokenAt && <div className="small muted">Rompida por 2 ciclos inadimplentes · Regularização pela administração</div>}</td>
                      <td>{member.plan?.name ?? "Plano removido"}{member.pendingPlanId && <div className="small muted">Troca programada: {workspace.clubPlans.find(p => p.id === member.pendingPlanId)?.name ?? "Plano indisponível"}</div>}{member.cancelEffectiveAt && member.status !== "CANCELED" && <div className="small muted">Cancelamento programado para {new Intl.DateTimeFormat("pt-BR").format(new Date(member.cancelEffectiveAt))}</div>}</td>
                      <td>{new Intl.DateTimeFormat("pt-BR").format(new Date(member.nextBillingAt))}<div className="small muted">Dia escolhido: {member.billingDay ?? Number(new Intl.DateTimeFormat("en-US",{day:"numeric",timeZone:"America/Sao_Paulo"}).format(new Date(member.startedAt)))}</div></td>
                      <td><span className={`badge ${overdue ? "rejected" : "approved"}`}>{member.brokenAt ? "Rompida" : overdue ? "Vencido" : member.status === "ACTIVE" ? "Ativo" : member.status}</span></td>
                      <td>
                        <div className="erp-row-actions">
                          {isOwner && member.status !== "CANCELED" && !member.cancelEffectiveAt && <details>
                            <summary>Alterar dia de cobrança</summary>
                            <form action={changeClubBillingDay} className="erp-compact-form">
                              <input type="hidden" name="tenantCode" value={tenantCode}/>
                              <input type="hidden" name="memberId" value={member.id}/>
                              <label>Dia mensal (1 a 31)<input className="input" name="billingDay" type="number" min="1" max="31" step="1" required defaultValue={member.billingDay ?? Number(new Intl.DateTimeFormat("en-US",{day:"numeric",timeZone:"America/Sao_Paulo"}).format(new Date(member.startedAt)))}/></label>
                              <label>Motivo<input className="input" name="reason" required minLength={5} maxLength={600} placeholder="Solicitação do cliente"/></label>
                              <p className="small muted">A alteração modifica somente o próximo vencimento, sem editar cobranças emitidas. Dias 29–31 são ajustados ao fim do mês.</p>
                              <button className="btn secondary" type="submit">Salvar vencimento</button>
                            </form>
                          </details>}
                          {isOwner && member.plan && member.status === "ACTIVE" && (
                            <form action={generateClubCharge}>
                              <input type="hidden" name="tenantCode" value={tenantCode} />
                              <input type="hidden" name="memberId" value={member.id} />
                              <button className="btn secondary" type="submit">Cobrar</button>
                            </form>
                          )}
                          {isOwner && member.status !== "CANCELED" && (
                            <form action={updateClubMemberStatus}>
                              <input type="hidden" name="tenantCode" value={tenantCode} />
                              <input type="hidden" name="memberId" value={member.id} />
                              <input className="input" name="reason" required minLength={5} placeholder="Motivo" aria-label="Motivo da pausa ou ativação" />
                              <button className="erp-table-quiet-action" type="submit" name="action" value={member.status === "PAUSED" ? "activate" : "pause"}>
                                {member.status === "PAUSED" ? "Ativar" : "Pausar"}
                              </button>
                            </form>
                          )}
                          {isOwner && member.status !== "CANCELED" && !member.cancelEffectiveAt && (
                            <form action={updateClubMemberStatus}>
                              <input type="hidden" name="tenantCode" value={tenantCode} />
                              <input type="hidden" name="memberId" value={member.id} />
                              <input className="input" name="reason" required minLength={5} placeholder="Motivo do cancelamento" aria-label="Motivo do cancelamento" /><button className="erp-table-quiet-action" type="submit" name="action" value="cancel">Programar cancelamento</button>
                            </form>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                }) : <tr><td colSpan={5} className="muted">Nenhum assinante encontrado para os filtros selecionados.</td></tr>}</tbody>
              </table></div>
              <p className="erp-integration-note">Cobrança recorrente e baixa automática ficam prontas para conectar a um gateway de pagamento; enquanto isso, a geração de recebíveis já funciona dentro do Financeiro.</p>
            </article>
          </div>
          <SectionPagination basePath={`/erp/${encodeURIComponent(tenantCode)}/assinaturas`} searchParams={qs} param="assinaturasPage" page={safeAssinaturasPage} total={filteredClubMemberRows.length} pageSize={pageSize} label="assinantes" />
        </section>}

        {activeModule === "skills" && (
          <section className="demo-section" aria-label="Skills">
            <div className="section-head">
              <div><div className="eyebrow">Inteligência</div><h2>Skills</h2></div>
              <Link className="btn secondary" href={`/erp/${encodeURIComponent(tenantCode)}/gromma-ia?etapa=atendente#gromma-ia-configuracoes`}>Configurar Gromma I.A.</Link>
            </div>
            <article className="card erp-workspace-card">
              <p className="small muted">Consulte as habilidades configuradas para esta barbearia. A habilitação não garante a execução: integrações, consentimentos e permissões continuam sendo verificados.</p>
              <div className="erp-stacked-list">
                {GROMMA_AI_AUTOMATIONS.map(skill => {
                  const enabled = grommaAiSettings.automations[skill.key];
                  return (
                  <div key={skill.key} style={{display:"flex",alignItems:"center",justifyContent:"space-between",flexWrap:"wrap",gap:12,padding:"12px 0"}}>
                    <div><strong style={{display:"block"}}>{skill.label}</strong><small className="muted">{skill.detail}</small></div>
                    <span className={enabled ? "badge ready" : "badge pending"}>
                      {enabled ? "Habilitada na configuração" : "Desabilitada na configuração"}
                    </span>
                  </div>
                  );
                })}
              </div>
            </article>
          </section>
        )}

        {activeModule === "gromma-ia" && <section id="gromma-ia" className="demo-section">
          <GrommaAiStepNavigation tenantCode={tenantCode} step={aiStep} canOperate={canOperateAi} />
          {aiStep === "whatsapp" && <GrommaWhatsappConnectionPanel shopId={shop.id} tenantCode={tenantCode} onboarding={readGrommaWhatsappOnboarding(shop.enabledFeatures)} canEdit={canManage} saved={actionOk==="whatsapp-number"} error={actionError==="whatsapp-number"} />}
          {aiStep === "atendente" && <GrommaAiSettingsPanel tenantCode={tenantCode} settings={grommaAiSettings} canEdit={canManage} saved={actionOk==="gromma-ia-config"} error={actionError==="gromma-ia-config"} />}
          {aiStep === "simulador" && canOperateAi && <GrommaAiSimulator tenantCode={tenantCode} />}
          {canOperateAi && (aiStep === "automacoes" || aiStep === "conversas" || aiStep === "consumo") && <GrommaAiAutomationPanel step={aiStep} shopId={shop.id} tenantCode={tenantCode} features={shop.enabledFeatures} canManage={canManage} canOperate={canOperateAi} ok={actionOk} error={actionError}/>}
          {aiStep === "campanhas" && <>
          {canManageCampaigns&&<ServiceRepurchaseReminders reminders={repurchaseReminders}/>}
          <div className="erp-kpi-row">
            <article><span>Inativos 30+ dias</span><strong>{inactive30.length}</strong><small>oportunidades de retorno</small></article>
            <article><span>Inativos 60+ dias</span><strong>{inactive60.length}</strong><small>recuperação de clientes</small></article>
            <article><span>Inativos 90+ dias</span><strong>{inactive90.length}</strong><small>base crítica</small></article>
            <article><span>Aniversariantes</span><strong>{birthdayCustomers.length}</strong><small>no mês atual</small></article>
          </div>

          {actionOk === "campanha" && <div role="status" className="notice erp-inline-notice success">Mensagem salva na central de relacionamento.</div>}
          {actionError === "campanha" && <div role="alert" className="notice erp-inline-notice error-notice">Revise o título e a mensagem.</div>}

          <div className="erp-two-column-workspace">
            <article className="card erp-workspace-card">
              <div className="erp-card-title"><div><span>Nova mensagem</span><strong>Campanha segmentada</strong></div><StatusPill tone="ready">Salva no tenant</StatusPill></div>
              {canManageCampaigns && (
                <form action={saveCampaign} className="erp-compact-form">
                  <input type="hidden" name="tenantCode" value={tenantCode} />
                  <label><span className="label">Título</span><input className="input" name="title" required placeholder="Ex.: Sentimos sua falta" /></label>
                  <label><span className="label">Público rápido</span><select className="select" name="audience"><option value="ALL">Todos os clientes</option><option value="INACTIVE_30">Inativos há 30 dias</option><option value="INACTIVE_60">Inativos há 60 dias</option><option value="INACTIVE_90">Inativos há 90 dias</option><option value="BIRTHDAY">Aniversariantes do mês</option><option value="CLUB">Assinantes do clube</option></select></label>
                  {workspace.customerGroups.length > 0 && <label><span className="label">Ou usar grupo salvo</span><select className="select" name="groupId"><option value="">Nenhum</option>{workspace.customerGroups.filter((group) => group.active).map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}</select></label>}
                  <label><span className="label">Mensagem</span><textarea className="textarea" name="message" required placeholder="Escreva a mensagem para o cliente." /></label>
                  <button className="btn" type="submit">Salvar campanha</button>
                </form>
              )}
              <div className="erp-stacked-list">
                {workspace.campaigns.filter((item) => item.kind !== "PROMOTION").slice(0, 8).map((campaign) => (
                  <div key={campaign.id}>
                    <div><strong>{campaign.title}</strong><span>{workspace.customerGroups.find((group) => group.id === campaign.groupId)?.name ?? AUDIENCE_LABELS[campaign.audience] ?? campaign.audience}</span></div>
                    <Link href={`/erp/${encodeURIComponent(tenantCode)}/gromma-ia?etapa=campanhas&campanha=${encodeURIComponent(campaign.id)}`} className="btn secondary">Preparar contatos</Link>
                  </div>
                ))}
                {!workspace.campaigns.some((item) => item.kind !== "PROMOTION") && <small className="muted">Nenhuma campanha salva ainda.</small>}
              </div>
            </article>

            <article className="card erp-workspace-card">
              <div className="erp-card-title"><div><span>WhatsApp Business</span><strong>{selectedCampaign ? selectedCampaign.title : "Mensagem individual"}</strong></div><StatusPill tone={workspace.settings.whatsappNumber ? "ready" : "pending"}>{workspace.settings.whatsappNumber ? "Número configurado" : "Configurar número"}</StatusPill></div>
              <p className="small muted">Sem API autorizada, cada mensagem precisa de envio manual. {selectedCampaign ? `Somente clientes elegíveis: ${campaignContacts.length} contato(s).` : "Selecione uma campanha salva para filtrar os destinatários antes de enviar."}</p>
              {selectedCampaign&&<Link href={`/erp/${encodeURIComponent(tenantCode)}/gromma-ia?etapa=campanhas`} className="small">Limpar filtro de campanha</Link>}
              <div className="erp-contact-list">
                {messageContacts.map((customer) => {
                  const phone = (customer.whatsapp || customer.phone || "").replace(/\D/g, "");
                  const message = selectedCampaign?.message ?? `Olá, ${customer.name}! Tudo bem?`;
                  const waPhone = /^55\d{10,11}$/.test(phone)?phone:/^\d{10,11}$/.test(phone)?`55${phone}`:"";
                  return (
                    <div key={customer.id}>
                      <div><strong>{customer.name}</strong><span>{customer.lastAppointmentAt ? `Último atendimento há ${daysSince(customer.lastAppointmentAt)} dias` : "Sem atendimento registrado"}</span></div>
                      {canManageCampaigns&&waPhone ? <a className="btn secondary" href={`https://wa.me/${waPhone}?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener noreferrer">Abrir WhatsApp</a> : <span className="badge pending">{waPhone?"Sem permissão de envio":"Sem telefone válido"}</span>}
                    </div>
                  );
                })}
              </div>
            </article>
          </div>
        <SectionPagination basePath={`/erp/${encodeURIComponent(tenantCode)}/gromma-ia`} searchParams={{...qs, etapa:"campanhas"}} param="mensagensPage" page={mensagensPage} total={campaignContacts.length} pageSize={pageSize} label="clientes" />
          </>}
          <GrommaAiStepNavigation tenantCode={tenantCode} step={aiStep} canOperate={canOperateAi} footer />
        </section>}

        {activeModule === "financeiro" && <section id="financeiro" className="demo-section gromma-financial-workspace">
          <FinanceCurrentDashboard
            tenantCode={tenantCode} units={shop.units.filter(unit=>unit.active).map(unit=>({id:unit.id,name:unit.name}))}
            selectedUnit={financeSelectedUnit} startDate={finInicio} endDate={finFim}
            invalidPeriod={invalidFinancePeriod} entries={overviewEntries} refunds={overviewRefunds}
          />
          <details className="gromma-financial-ledger" style={{marginTop:18}}>
            <summary style={{cursor:"pointer",padding:"13px 16px",fontWeight:750,border:"1px solid var(--gx-stroke)",borderRadius:9}}>Lançamentos financeiros e baixas manuais</summary>
            <div style={{paddingTop:15}}>
              <p className="small muted">Consulta operacional dos lançamentos. Os filtros deste histórico são independentes dos indicadores acima.</p>
          {actionOk === "financeiro" && <div role="status" className="notice erp-inline-notice success">Lançamento financeiro criado com sucesso.</div>}
          {actionError === "financeiro" && <div role="alert" className="notice erp-inline-notice error-notice">Não foi possível criar o lançamento. Revise descrição e valor.</div>}
          {actionOk === "financeiro-pago" && <div role="status" className="notice erp-inline-notice success">Lançamento marcado como pago.</div>}
          {actionError === "financeiro-status" && <div role="alert" className="notice erp-inline-notice error-notice">Não foi possível atualizar o lançamento financeiro.</div>}
          {actionError === "permissao" && <div className="notice erp-inline-notice">Seu perfil não possui permissão para concluir esta ação.</div>}
          {isOwner && (
          <details className="erp-quick-create gromma-finance-new">
            <summary><Plus size={15} /> Novo lançamento <small>Contas a pagar e receber</small></summary>
            <form action={createFinancialEntry} className="erp-quick-form">
              <input type="hidden" name="tenantCode" value={tenantCode} />
              <label><span className="label">Descrição</span><input className="input" name="description" required maxLength={180} placeholder="Descrição do lançamento" /></label>
              <div className="grid grid-3">
                <label><span className="label">Tipo</span><select className="select" name="type"><option value="RECEIVABLE">A receber</option><option value="PAYABLE">A pagar</option></select></label>
                <label><span className="label">Categoria</span><input className="input" name="category" maxLength={80} placeholder="Ex.: Serviços" /></label>
                <label><span className="label">Valor</span><input className="input" name="amount" type="number" min="0.01" step="0.01" required /></label>
              </div>
              <div className="grid grid-2">
                <label><span className="label">Vencimento</span><input className="input" name="dueDate" type="date" /></label>
                <label><span className="label">Unidade</span><select className="select" name="unitId"><option value="">Geral</option>{shop.units.filter((unit) => unit.active).map((unit) => <option key={unit.id} value={unit.id}>{unit.name}</option>)}</select></label>
              </div>
              <button className="btn" type="submit">Salvar lançamento</button>
            </form>
          </details>
          )}
          <ErpListToolbar
            basePath={`/erp/${encodeURIComponent(tenantCode)}/financeiro`}
            searchParams={qs}
            pageParam="financeiroPage"
            hash="financeiro"
            search={{ param: "financeiroQ", value: financeiroQ, placeholder: "Buscar descrição ou categoria" }}
            selects={[
              { param: "financeiroTipo", value: financeiroTipo, label: "Tipo", options: FINANCIAL_TYPE_OPTIONS },
              { param: "financeiroStatus", value: financeiroStatus, label: "Status", options: FINANCIAL_STATUS_OPTIONS },
            ]}
          />
          <div className="table-wrap gromma-finance-table"><table>
            <thead><tr><th>Descrição</th><th>Tipo</th><th>Categoria</th><th>Vencimento</th><th>Unidade</th><th>Valor</th><th>Status</th><th>Ações</th></tr></thead>
            <tbody>{financialEntries.length ? financialEntries.map((entry) => (
              <tr key={entry.id}>
                <td><strong>{entry.description}</strong></td><td>{STATUS_LABELS[entry.type] ?? entry.type}</td><td>{entry.category}</td><td>{entry.dueDate ? new Intl.DateTimeFormat("pt-BR").format(entry.dueDate) : "—"}</td><td>{entry.unit?.name ?? "Geral"}</td><td>{brl(Number(entry.amount))}</td><td>{operationalBadge(entry.status)}</td>
                <td>
                  {entry.status === "PENDING" && isOwner ? (
                    <details className="gromma-finance-confirm">
                      <summary>Dar baixa</summary>
                      <form action={markFinancialPaid}>
                        <input type="hidden" name="tenantCode" value={tenantCode} />
                        <input type="hidden" name="entryId" value={entry.id} />
                        <input className="input" name="reason" minLength={5} maxLength={600} required placeholder="Referência e motivo da confirmação" aria-label="Motivo da baixa manual"/>
                        <button className="btn secondary" type="submit">Confirmar baixa</button>
                      </form>
                    </details>
                  ) : <span className="muted small">—</span>}
                </td>
              </tr>
            )) : <tr><td colSpan={8} className="muted">Nenhum lançamento encontrado.</td></tr>}</tbody>
          </table></div>
          <SectionPagination basePath={`/erp/${encodeURIComponent(tenantCode)}/financeiro`} searchParams={qs} param="financeiroPage" page={financeiroPage} total={financialTotal} pageSize={pageSize} hash="financeiro" label="lançamentos" />
            </div>
          </details>
        </section>}

        {financeSubmodule && <FinancialSubpage tenantCode={tenantCode} shopId={shop.id}
          bankDirectory={bankDirectory}
          bankOwner={viewer.type==="TENANT"&&viewer.barberShopId===shop.id&&viewer.role==="OWNER"}
          canAccountingUpload={isOwner||viewerRole==="ACCOUNTANT"}
          view={activeModule as FinancialSubmodule}
          rows={financialEntries.map(entry=>({
            id:entry.id,description:entry.description,type:entry.type,status:entry.status,
            category:entry.category,amount:Number(entry.amount),
            dueDate:entry.dueDate?.toISOString()??null,unitName:entry.unit?.name??null,
            bankAccountId:workspace.financialEntryMetadata[entry.id]?.bankAccountId??"",
            paymentMethod:workspace.financialEntryMetadata[entry.id]?.paymentMethod??"",
          }))}
          total={financialTotal} page={financeiroPage} pageSize={pageSize}
          query={qs} filterQuery={financeiroQ} filterStatus={financeiroStatus??""}
          isOwner={isOwner} workspace={workspace}
          units={shop.units.filter(unit=>unit.active).map(unit=>({
            id:unit.id,name:unit.name,
            paymentMethods:unitPolicy(workspace,unit.id).paymentMethods,
          }))}
          totals={{
            receivablePending:financeValue("RECEIVABLE","PENDING"),
            payablePending:financeValue("PAYABLE","PENDING"),
            receivablePaid:financeValue("RECEIVABLE","PAID"),
            payablePaid:financeValue("PAYABLE","PAID"),
          }}
          ok={actionOk} error={actionError}/>}
        {activeModule === "caixa" && <section id="caixa" className="demo-section">
          {valueOf("checkoutError") && <div role="alert" className="notice error-notice">{valueOf("checkoutError")}</div>}
          {valueOf("checkoutOk") && <div role="status" className="notice success">Operação salva com sucesso.</div>}
          <div className="cash-command-shortcut">
            <div><strong>Comandas e recebimentos</strong><span>{openCommands} {openCommands === 1 ? "comanda aberta" : "comandas abertas"} · registre os pagamentos e feche com segurança.</span></div>
            <Link className="btn" href={`/erp/${encodeURIComponent(tenantCode)}/comandas?comandaStatus=OPEN`}>Ver comandas para receber →</Link>
          </div>
          <CashRegister tenantCode={tenantCode} units={shop.units.filter(u => u.active).map(u => ({ id: u.id, name: u.name }))} sessions={workspace.cashSessions} payments={workspace.commandPayments} canOperate={canOperate || canFinance} /><h3 className="cash-consolidated">Visão financeira consolidada (todos os períodos)</h3>
          <div className="demo-metrics">
            <article className="card demo-metric" data-finance-tone="in"><span className="small muted">Receitas / recebíveis</span><strong>{brl(receivables)}</strong><small>lançamentos carregados</small></article>
            <article className="card demo-metric" data-finance-tone="out"><span className="small muted">Despesas / pagáveis</span><strong>{brl(payables)}</strong><small>lançamentos carregados</small></article>
            <article className="card demo-metric"><span className="small muted">Saldo</span><strong>{brl(cashBalance)}</strong><small>visão consolidada</small></article>
            <article className="card demo-metric"><span className="small muted">Comandas abertas</span><strong>{openCommands}</strong><small>impacto operacional</small></article>
          </div>
        </section>}

        {activeModule === "caixa-historico" && (
          (canOperate || canFinance) ? (
            <CashHistory shopId={shop.id} tenantCode={tenantCode}
              sessions={workspace.cashSessions} payments={workspace.commandPayments}
              units={shop.units.map(unit => ({ id: unit.id, name: unit.name }))} query={qs} />
          ) : <section className="demo-section"><p className="notice">Seu perfil não possui permissão para visualizar o histórico de caixas.</p></section>
        )}

        {activeModule === "auditoria-estoque" && <StockAudit shopId={shop.id} tenantCode={tenantCode} canManage={auditCanView} query={qs} />}
        {activeModule === "auditoria-agendamentos" && <AppointmentManagementAudit
          shopId={shop.id} tenantCode={tenantCode} query={qs} canManage={auditCanView}/>}
        {activeModule === "auditoria-fechamento-caixa" && <ManagementCashClosing
          shopId={shop.id} tenantCode={tenantCode} query={qs} canManage={auditCanView}
          sessions={workspace.cashSessions} payments={workspace.commandPayments}
          units={shop.units.map(unit=>({id:unit.id,name:unit.name}))}/>}
        {activeModule === "auditoria-produtividade" && <ManagementProductivity
          shopId={shop.id} tenantCode={tenantCode} query={qs} canManage={auditCanView}
          units={shop.units.map(unit=>({id:unit.id,name:unit.name,active:unit.active}))}
          professionals={shop.users.map(user=>({id:user.id,name:user.name,unitId:user.unitId,role:user.role}))}
          blocks={workspace.agendaBlocks} settings={workspace.settings} clubMembers={workspace.clubMembers} professionalProfiles={workspace.professionalProfiles} isOwner={isOwner}/>}

        {activeModule === "notificacoes" && <StockNotifications tenantCode={tenantCode} isOwner={isOwner} query={qs} notices={inventoryNotices} />}
        {activeModule === "estoque-notas" && <StockInvoices shopId={shop.id} tenantCode={tenantCode} canManage={canManage} result={valueOf("resultado")} />}
        {activeModule === "estoque-ajuste" && <StockAdjustments shopId={shop.id} tenantCode={tenantCode} units={shop.units.filter(u=>u.active).map(u=>({id:u.id,name:u.name}))} canManage={canManage} query={qs} categories={workspace.productCategoryAssignments} formats={workspace.productEntryFormats} />}
        {activeModule === "estoque-compras" && <StockPurchases shopId={shop.id} tenantCode={tenantCode}
          units={shop.units.filter(unit => unit.active).map(unit => ({ id: unit.id, name: unit.name }))}
          canManage={canManage} query={qs} />}
        {activeModule === "estoque-balanco" && <StockBalance shopId={shop.id} tenantCode={tenantCode}
          units={shop.units.filter(unit => unit.active).map(unit => ({ id: unit.id, name: unit.name }))}
          canManage={canManage} query={qs} />}

        {/* Ranking por itens de produto em comandas fechadas; somente dados reais deste tenant. */}
        {activeModule === "estoque" && <section id="estoque" className="demo-section">
          <div className="section-head stock-entry-head"><div><div className="eyebrow">Estoque / Entrada e saída</div><h2>Produtos</h2></div><div className="stock-entry-actions">{canManage && <Link className="btn secondary" href={`/erp/${encodeURIComponent(tenantCode)}/estoque-notas`}>Notas fiscais de entrada →</Link>}<Link className="btn secondary" href={`/erp/${encodeURIComponent(tenantCode)}/estoque-balanco`}>Balanço físico →</Link><Link className="btn secondary" href={`/erp/${encodeURIComponent(tenantCode)}/estoque-compras`}>Solicitar compra →</Link>{canManage && <Link className="btn secondary" href={`/erp/${encodeURIComponent(tenantCode)}/estoque-ajuste`}>Ajuste de estoque →</Link>}</div></div>
          {actionOk === "produto" && <div role="status" className="notice erp-inline-notice success">Produto cadastrado com sucesso.</div>}
          {actionOk === "movimento" && <div role="status" className="notice erp-inline-notice success">Movimentação de estoque registrada.</div>}
          {actionError === "produto" && <div role="alert" className="notice erp-inline-notice error-notice">Não foi possível cadastrar o produto. Revise os valores informados.</div>}
          {actionOk==="categoria"&&<p className="notice">Categoria salva.</p>}
          {actionOk==="formato"&&<p className="notice">Formato de entrada salvo.</p>}
          {actionError==="formato"&&<p role="alert" className="notice error-notice">Confira o formato de entrada selecionado.</p>}
          {actionError==="categoria"&&<p role="alert" className="notice error-notice">Confira a categoria selecionada.</p>}
          {actionError === "movimento" && <div role="alert" className="notice erp-inline-notice error-notice">Revise produto, unidade e quantidade da movimentação.</div>}
          {actionError === "permissao" && <div className="notice erp-inline-notice">Seu perfil não possui permissão para concluir esta ação.</div>}
          {isOwner && (
          <details className="erp-quick-create">
            <summary><Plus size={15} /> Novo produto <small>Cadastro de estoque</small></summary>
            <StockProductCategoryForm tenantCode={tenantCode} products={stockProductDirectory.map(product => ({
              id: product.id, name: product.name, sku: product.sku,
              category: workspace.productCategoryAssignments[product.id] ?? "",
              entryFormat: workspace.productEntryFormats[product.id] ?? "",
            }))} />
          </details>
          )}
          <div className="erp-kpi-row" aria-label="Resumo de estoque">
            <article><span>Produtos cadastrados</span><strong>{productsAllTotal}</strong><small>Catálogo ativo</small></article>
            <article><span>Estoque mínimo</span><strong>{lowStockProducts.length}</strong><small>Produtos no limite ou abaixo</small></article>
            <article><span>Mais vendidos</span><strong>{stockSalesRanking[0]?.name ?? "—"}</strong><small>{stockSalesRanking[0] ? stockSalesRanking[0].quantity.toLocaleString("pt-BR") + " un. vendidas" : "Sem vendas registradas"}</small></article>
            <article><span>Menos vendidos</span><strong>{stockSalesLeast[0]?.name ?? "—"}</strong><small>{stockSalesLeast[0] ? stockSalesLeast[0].quantity.toLocaleString("pt-BR") + " un. vendidas" : "Sem vendas registradas"}</small></article>
          </div>
          <div className="grid grid-2">
            <article className="card"><h3>Mais vendidos</h3>{stockSalesRanking.length ? <ol>{stockSalesRanking.slice(0,5).map(item => <li key={item.id}>{item.name} — <strong>{item.quantity.toLocaleString("pt-BR")} un.</strong></li>)}</ol> : <p className="muted">Nenhuma venda de produto encontrada.</p>}</article>
            <article className="card"><h3>Menos vendidos</h3>{stockSalesLeast.length ? <ol>{stockSalesLeast.slice(0,5).map(item => <li key={item.id}>{item.name} — <strong>{item.quantity.toLocaleString("pt-BR")} un.</strong></li>)}</ol> : <p className="muted">Nenhuma venda de produto encontrada.</p>}</article>
          </div>
          <p className="muted small">Ranking baseado nos produtos identificados nas comandas fechadas; itens sem correspondência exata com o cadastro não são contabilizados.</p>
          <ErpListToolbar
            basePath={`/erp/${encodeURIComponent(tenantCode)}/estoque`}
            searchParams={qs}
            pageParam="estoquePage"
            hash="estoque"
            search={{ param: "estoqueQ", value: estoqueQ, placeholder: "Buscar produto, SKU ou código" }}
            selects={[{ param: "estoqueCategoria", value: estoqueCategoria, label: "Categoria", options: PRODUCT_COMMISSION_CATEGORIES.map(category => ({ value: category.id, label: category.label })) }, { param: "estoqueFormato", value: estoqueFormato, label: "Formato de entrada", options: PRODUCT_ENTRY_FORMATS.map(item => ({ value: item.id, label: item.label })) }]}
            autoSubmit
          />
          <div className="table-wrap"><table>
            <thead><tr><th>SKU</th><th>Produto</th><th>Categoria</th><th>Formato de entrada</th><th>Custo</th><th>Venda</th><th>Atual</th><th>Mínimo</th><th>Situação</th><th>Último ajuste</th></tr></thead>
            <tbody>{productStockRows.length ? productStockRows.map((product) => {
              const low = product.currentStock <= Number(product.stockMin);
              return (
                <tr key={product.id}>
                  <td><strong>{product.sku ?? "—"}</strong><div className="small muted">{product.barcode ?? "Sem código de barras"}</div></td>
                  <td><strong>{product.name}</strong></td>
                  <td>{categoryName(workspace.productCategoryAssignments[product.id])}</td>
                  <td>{entryFormatName(workspace.productEntryFormats[product.id])}</td>
                  <td>{brl(Number(product.costPrice))}</td>
                  <td>{brl(Number(product.salePrice))}</td>
                  <td><strong>{product.currentStock.toFixed(3).replace(/\.000$/, "")}</strong></td>
                  <td>{Number(product.stockMin)}</td>
                  <td><span className={`badge ${low ? "rejected" : "approved"}`}>{low ? "Repor" : "Regular"}</span></td>
                  <td>{lastAdjustment.get(product.id)?<><strong>Ajustado</strong><div className="small muted">{lastAdjustment.get(product.id)?.toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo"})}</div>{canManage&&<Link href={`/erp/${encodeURIComponent(tenantCode)}/estoque-ajuste?product=${encodeURIComponent(product.id)}`}>Ver histórico</Link>}</>:"—"}</td>
                </tr>
              );
            }) : <tr><td colSpan={10} className="muted">{estoqueQ || estoqueCategoria || estoqueFormato ? "Nenhum produto corresponde aos filtros. Revise a busca ou a categoria." : "Cadastre o primeiro produto para acompanhar o estoque."}</td></tr>}</tbody>
          </table></div>
          <SectionPagination basePath={`/erp/${encodeURIComponent(tenantCode)}/estoque`} searchParams={qs} param="estoquePage" page={estoquePage} total={productsTotal} pageSize={pageSize} hash="estoque" label="produtos" />
        </section>}

        {activeModule === "comissoes" && <section id="comissoes" className="demo-section">
          <div className="section-head">
            <div><div className="eyebrow">Remuneração</div><h2>Gerar comissões</h2></div>
            <StatusPill tone="pending">Apuração estimada</StatusPill>
          </div>

          <form method="get" action={`/erp/${encodeURIComponent(tenantCode)}/comissoes`}
            className="erp-compact-form" style={{marginBottom:10}}>
            <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(155px,1fr))",
              gap:10,alignItems:"end"}}>
              <label><span className="label">De</span><input className="input" type="date" name="comissoesDe" defaultValue={comissoesDe}/></label>
              <label><span className="label">Até</span><input className="input" type="date" name="comissoesAte" defaultValue={comissoesAte}/></label>
              <label><span className="label">Unidade</span><select name="comissoesUnidade" className="select" defaultValue={comissoesUnidade}>
                <option value="">Todas as unidades</option>
                {shop.units.filter(unit=>unit.active).map(unit=><option key={unit.id} value={unit.id}>{unit.name}</option>)}
              </select></label>
              <button className="btn" type="submit">Atualizar números</button>
            </div>
            {invalidCommissionPeriod&&<p className="notice erp-inline-notice error-notice">
              Corrija as datas: o início não pode ser posterior ao fim.
            </p>}
          </form>

          <div className="erp-kpi-row">
            <article><span>Produção fechada</span><strong>{brl(filteredCommissionRows.reduce((sum, row) => sum + row.production, 0))}</strong><small>comandas concluídas</small></article>
            <article><span>Comissão bruta</span><strong>{brl(filteredCommissionRows.reduce((sum, row) => sum + row.grossCommission, 0))}</strong><small>pelas regras atuais</small></article>
            <article><span>Deduções</span><strong>{brl(filteredCommissionRows.reduce((sum, row) => sum + row.deductions, 0))}</strong><small>ajustes registrados</small></article>
            <article><span>Comissão líquida</span><strong>{brl(filteredCommissionRows.reduce((sum, row) => sum + row.netCommission, 0))}</strong><small>estimativa operacional</small></article>
          </div>

          {valueOf("comissaoPagamentoOk") && <div role="status" className="notice erp-inline-notice success">Baixa de comissão registrada com histórico e lançamento financeiro. Consulte o demonstrativo abaixo.</div>}
          {valueOf("comissaoPagamentoErro") && <div role="alert" className="notice erp-inline-notice error-notice">{valueOf("comissaoPagamentoErro").slice(0,220)}</div>}
          {comissoesUnidade && <p className="small muted">Para registrar quitação, selecione “Todas as unidades” e confira a apuração integral. O filtro por filial serve apenas para consulta.</p>}
          {actionOk === "pagamento" && <div role="status" className="notice erp-inline-notice success">Pagamento registrado e período bloqueado contra duplicidade.</div>}
          {actionError === "pagamento" && <div role="alert" className="notice erp-inline-notice error-notice">Pagamento não registrado. Confira o período, os valores e possíveis pagamentos anteriores.</div>}
          {actionError === "pote-pagamento" && <div role="alert" className="notice erp-inline-notice error-notice">As comissões do pote estão em prévia. A quitação real fica bloqueada até existir um fechamento imutável dos valores e integração de pagamento validada.</div>}
          {actionOk === "comissao" && <div role="status" className="notice erp-inline-notice success">Regra de comissão atualizada.</div>}
          {actionOk === "deducao" && <div role="status" className="notice erp-inline-notice success">Dedução registrada.</div>}
          {["comissao","deducao"].includes(actionError) && <div role="alert" className="notice erp-inline-notice error-notice">Revise os dados de remuneração.</div>}

          <div className="card" style={{padding:"10px 14px",margin:"10px 0 12px",display:"flex",flexWrap:"wrap",gap:"8px 20px",alignItems:"center",justifyContent:"space-between"}}>
            <span className="small muted">Assinaturas recebidas: <strong>{subscriptionPot ? brl(subscriptionPot.netCents/100) : "—"}</strong></span>
            <span className="small muted">Pote ({subscriptionPot?.percent.toFixed(2) ?? "0"}%): <strong>{subscriptionPot ? brl(subscriptionPot.potCents/100) : "—"}</strong></span>
            <span className="small muted">Atendimentos elegíveis: <strong>{subscriptionPot?.totalAttendances ?? 0}</strong></span>
            {subscriptionPot && subscriptionPot.unverifiedAttendances > 0 &&
              <span className="small" style={{fontWeight:600}}>
                Atenção: {subscriptionPot.unverifiedAttendances} atendimento(s) sem ciclo pago para conferir
              </span>}
            {subscriptionPot && subscriptionPot.potCents > 0 && subscriptionPot.totalAttendances === 0 &&
              <span className="small muted">Pote sem distribuição neste período</span>}
          </div>

          <CommissionSelectionTable canManage={isOwner} canPay={canPayCommission}
            tenantCode={tenantCode} start={comissoesDe} end={comissoesAte}
            paidIds={filteredCommissionRows.filter(row => isPaidForPeriod(row.user.id)).map(row => row.user.id)}
            rows={filteredCommissionRows.map(row => ({ id: row.user.id, name: row.user.name, role: ROLE_LABELS[row.user.role] ?? row.user.role, production: brl(row.production), percent: `${row.percent.toFixed(2)}%`, gross: brl(row.grossCommission), deductions: brl(row.deductions), net: brl(row.netCommission), netNumber: row.netCommission, serviceNumber: row.serviceCommission, productNumber: row.productCommission, subscriptionNumber: row.subscriptionCommission, subscriptionSalesNumber: row.subscriptionSalesCommission, subscriptionSalesEnabled: row.salesBonusEnabled, subscriptionPotNumber: row.subscriptionPotCommission, subscriberAttendances: row.subscriberAttendances, potSharePercent: row.potSharePercent, unitName: shop.units.find(unit => unit.id === row.user.unitId)?.name ?? "Sem unidade" }))} />
          <details className="card erp-workspace-card" style={{marginTop:12,marginBottom:14,padding:14}}>
            <summary style={{cursor:"pointer",fontWeight:600}}>
              Conferir recebimentos e cálculo do pote · {subscriptionPot ? brl(subscriptionPot.potCents/100) : "Período inválido"}
            </summary>
            <p className="small muted" style={{marginTop:10}}>Detalhamento auditável · recebimentos confirmados, estornos e produtividade. Valores não editáveis.</p>
            <p className="small muted">O montante vem exclusivamente de cobranças vinculadas ao Clube com baixa PAID no Financeiro, dentro das datas selecionadas. Estornos concluídos são abatidos no dia da devolução. A baixa manual ainda não equivale a conciliação bancária.</p>
            {subscriptionPot ? <>
              <div className="erp-kpi-row">
                <article><span>Assinaturas recebidas</span><strong>{brl(subscriptionPot.paidCents/100)}</strong><small>{subscriptionPot.paymentCount} pagamento(s) · sem campo para editar valor</small></article>
                <article><span>Estornos efetivados</span><strong>{brl(subscriptionPot.refundedCents/100)}</strong><small>{subscriptionPot.refundCount} devolução(ões)</small></article>
                <article><span>Base líquida recebida</span><strong>{brl(subscriptionPot.netCents/100)}</strong><small>Recebido menos devoluções</small></article>
                <article><span>Pote calculado</span><strong>{brl(subscriptionPot.potCents/100)}</strong><small>{subscriptionPot.percent.toFixed(2)}% da base líquida</small></article>
                <article><span>Distribuído por produtividade</span><strong>{brl(subscriptionPot.assignedCents/100)}</strong><small>{subscriptionPot.totalAttendances} atendimentos concluídos de assinantes</small></article>
                <article><span>Saldo sem rateio</span><strong>{brl(subscriptionPot.remainingCents/100)}</strong><small>Não distribuído</small></article>
              </div>
              <p className="small muted">Rateio: atendimentos concluídos de assinantes do profissional ÷ total de atendimentos concluídos de assinantes no período. Cada agendamento coberto por uma mensalidade paga conta uma vez, independentemente do número de serviços. As porcentagens somam 100% quando há atendimentos elegíveis.</p>
              {subscriptionPot.totalAttendances === 0 && subscriptionPot.potCents > 0 &&
                <p role="alert" className="notice erp-inline-notice">Há valor no pote, mas nenhum atendimento elegível de assinante neste período. O montante permanece sem rateio.</p>}
              {subscriptionPot.unassignedAttendances > 0 &&
                <p role="alert" className="notice erp-inline-notice">{subscriptionPot.unassignedAttendances} atendimento(s) de assinantes estão vinculados a acessos profissionais não elegíveis. Confira o cadastro antes de fechar a apuração.</p>}
              {subscriptionPot.unverifiedAttendances > 0 &&
                <p role="alert" className="notice erp-inline-notice">{subscriptionPot.unverifiedAttendances} atendimento(s) de clientes com contrato não possuem ciclo pago confirmado na data do serviço. Eles não foram incluídos no pote e precisam ser conferidos como avulsos ou recebimentos pendentes.</p>}
              <div className="table-wrap erp-inner-table">
                <table><thead><tr><th>Profissional</th><th>Atendimentos de assinantes</th><th>Participação do pote</th><th>Valor calculado</th></tr></thead>
                <tbody>{shop.users.filter(user => subscriptionPot.distributions[user.id]?.attendances).map(user =>
                  <tr key={user.id}><td>{user.name}</td><td>{subscriptionPot.distributions[user.id].attendances}</td>
                    <td>{subscriptionPot.distributions[user.id].sharePercent.toFixed(2)}%</td>
                    <td>{brl(subscriptionPot.distributions[user.id].amountCents / 100)}</td></tr>)}
                  {!subscriptionPot.totalAttendances && <tr><td colSpan={4}>Sem atendimentos elegíveis de assinantes neste período.</td></tr>}
                </tbody></table>
              </div>
              {comissoesUnidade && <p className="small muted">Filtro por unidade: os recebimentos consideram a filial vinculada à cobrança, e a produtividade considera a filial onde o atendimento foi realizado. Cobranças antigas sem filial aparecem somente em “Todas as unidades”.</p>}
              {isOwner && <details className="erp-quick-create">
                <summary>Configurar percentual do pote (administrador)</summary>
                <p className="small muted">Este percentual define quanto da receita líquida confirmada será destinado ao pote. Não altera nem substitui a receita recebida.</p>
                <form action={saveSubscriptionPotRate} className="erp-compact-form">
                  <input type="hidden" name="tenantCode" value={tenantCode}/>
                  <label>Percentual destinado ao pote (%)<input className="input" name="potPercent" type="number" min="0" max="100" step=".01" defaultValue={workspace.subscriptionPot.percent} required/></label>
                  <label>Motivo da alteração<input className="input" name="reason" required minLength={5} maxLength={600} placeholder="Regra aprovada pela administração"/></label>
                  <button className="btn secondary" type="submit">Salvar regra e auditar</button>
                </form>
              </details>}
              {actionOk === "pote" && <p role="status" className="notice">Regra do pote atualizada e registrada na auditoria.</p>}
              {actionError === "pote" && <p role="alert" className="notice error-notice">Não foi possível atualizar o pote. Verifique o percentual e o motivo.</p>}
              <div className="erp-row-actions" style={{margin:"10px 0 16px"}}>
                <Link className="btn secondary" href={`/erp/${encodeURIComponent(tenantCode)}/comissoes/pote/exportar?comissoesDe=${encodeURIComponent(comissoesDe)}&comissoesAte=${encodeURIComponent(comissoesAte)}&comissoesUnidade=${encodeURIComponent(comissoesUnidade)}&formato=xlsx`}>Exportar Excel · recebimentos</Link>
                <Link className="btn secondary" href={`/erp/${encodeURIComponent(tenantCode)}/comissoes/pote/exportar?comissoesDe=${encodeURIComponent(comissoesDe)}&comissoesAte=${encodeURIComponent(comissoesAte)}&comissoesUnidade=${encodeURIComponent(comissoesUnidade)}&formato=pdf`}>Exportar PDF · pote</Link>
              </div>
              <details>
                <summary>Conferir os recebimentos que formam o montante ({subscriptionPot.paymentCount})</summary>
                <p className="small muted">Referência do lançamento, plano, data real da baixa e valor. Consulte Financeiro → Transações de assinaturas para o histórico integral.</p>
                <div className="table-wrap"><table><thead><tr><th>Referência</th><th>Plano</th><th>Recebido em</th><th>Valor</th></tr></thead>
                  <tbody>{subscriptionPot.receipts.slice(0,40).map(receipt=><tr key={receipt.id}>
                    <td><code>{receipt.id.slice(-10)}</code></td><td>{receipt.plan}</td>
                    <td>{new Date(receipt.paidAt).toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo"})}</td><td>{brl(receipt.amountCents/100)}</td>
                  </tr>)}
                  {!subscriptionPot.receipts.length&&<tr><td colSpan={4}>Nenhum pagamento confirmado neste período.</td></tr>}</tbody></table></div>
                {subscriptionPot.paymentCount>40 && <p className="small muted">Exibindo as 40 baixas mais recentes. O montante inclui todos os {subscriptionPot.paymentCount} pagamentos do filtro.</p>}
              </details>
            </> : <p className="small muted">Corrija o período para consultar o pote.</p>}
          </details>


          <p className="small muted">Prévia, sem movimentação de dinheiro. O pote vem das mensalidades recebidas e é distribuído pelos atendimentos elegíveis; o bônus por vender um plano novo só aparece para quem o tiver habilitado no cadastro.</p>

        </section>}

        {activeModule === "equipe" && <section id="equipe" className="demo-section">
          <div className="section-head"><div><div className="eyebrow">Empresa / Cadastro</div><h2>Profissionais</h2></div><div className="gromma-directory-heading-actions"><Link className="btn secondary" href={`/erp/${encodeURIComponent(tenantCode)}/unidades`}>Cadastro de filiais · {shop.units.length}</Link><StatusPill tone="ready">Operacional</StatusPill></div></div>
          {isOwner && <details className="erp-quick-create erp-directory-create">
            <summary><Plus size={15}/> Novo profissional <small>Cadastro e edição na mesma área</small></summary>
            <form action={createProfessional} className="erp-quick-form">
              <input name="tenantCode" type="hidden" value={tenantCode}/>
              <div className="erp-directory-create-fields">
                <label>Nome completo<input name="name" className="input" minLength={2} maxLength={120} required/></label>
                <label>E-mail de identificação<input name="email" className="input" type="email" required/></label>
                <label>Função<select name="role" className="select" defaultValue="BARBER">
                  <option value="BARBER">Barbeiro / Profissional</option>
                  <option value="RECEPTIONIST">Recepção</option>
                  <option value="MANAGER">Gestor</option>
                  <option value="ACCOUNTANT">Contabilidade</option>
                </select></label>
                <label>Unidade<select name="unitId" className="select"><option value="">Definir depois</option>
                  {shop.units.filter(unit=>unit.active).map(unit=><option key={unit.id} value={unit.id}>{unit.name}</option>)}
                </select></label>
              </div>
              <div className="erp-directory-create-actions"><button className="btn" type="submit">Criar e abrir ficha completa</button>
              </div>
              <p className="small muted">O profissional é criado sem senha. Complete contratos, permissões e comissões na ficha individual.</p>
            </form>
          </details>}
          {actionError==="cadastro"&&<p role="alert" className="notice error-notice">Não foi possível cadastrar o profissional. Confira se o e-mail já está em uso nesta empresa.</p>}
          {actionOk==="excluido"&&<p role="status" className="notice success">Profissional excluído da equipe ativa, acesso revogado e histórico preservado.</p>}
          {actionError==="excluir-agenda"&&<p role="alert" className="notice error-notice">Não é possível excluir: existem atendimentos futuros ativos. Reatribua ou cancele os agendamentos antes.</p>}
          {actionError==="excluir-protegido"&&<p role="alert" className="notice error-notice">A conta do proprietário ou a própria conta não pode ser excluída.</p>}
          {(actionError==="excluir-falhou"||actionError==="excluir-invalido")&&<p role="alert" className="notice error-notice">Não foi possível excluir o profissional. Atualize a lista e tente novamente.</p>}
          <ErpListToolbar
            basePath={`/erp/${encodeURIComponent(tenantCode)}/equipe`}
            searchParams={qs}
            pageParam="equipePage"
            hash="equipe"
            search={{ param: "equipeQ", value: equipeQ, placeholder: "Buscar profissional, e-mail ou função" }}
          />
          <div className="table-wrap erp-compact-directory">
            <table>
              <thead><tr><th>Profissional</th><th>Função</th><th>Situação</th><th>Ações</th></tr></thead>
              <tbody>{professionals.map(user=><tr key={user.id}>
                <td><strong>{user.name}</strong><span className="erp-directory-secondary">{user.email}</span></td>
                <td>{ROLE_LABELS[user.role]??user.role}</td>
                <td><span className={"badge "+(user.active?"approved":"")}>{user.active?"Ativo":"Inativo"}</span></td>
                <td><div className="erp-directory-actions">
                  {isOwner&&<Link className="btn secondary" href={`/erp/${encodeURIComponent(tenantCode)}/equipe/${encodeURIComponent(user.id)}`}>Abrir ficha</Link>}
                   {isOwner&&user.role!=="OWNER"&&<ArchiveProfessionalButton tenantCode={tenantCode} userId={user.id} name={user.name}/>}
                  {!isOwner&&<span className="small muted">Somente consulta</span>}
                </div></td>
              </tr>)}
              {!professionals.length&&<tr><td colSpan={4} className="small muted">Nenhum profissional corresponde à pesquisa.</td></tr>}
              </tbody>
            </table>
          </div>
          <SectionPagination basePath={`/erp/${encodeURIComponent(tenantCode)}/equipe`} searchParams={qs} param="equipePage" page={equipePage} total={professionalsTotal} pageSize={pageSize} hash="equipe" label="profissionais" />
        </section>}

        
        {activeModule === "funcionarios-destaque" && <section id="funcionarios-destaque" className="demo-section gromma-featured-staff">
          <div className="section-head">
            <div><div className="eyebrow">Empresa / Cadastro</div><h2>Funcionários em destaque</h2></div>
            <Link className="btn secondary" href={`/erp/${encodeURIComponent(tenantCode)}/equipe`}>Todos os profissionais</Link>
          </div>
          <p className="small muted">Defina quais profissionais aparecem em destaque na apresentação da barbearia. Até 12 perfis ativos podem ser selecionados; isso não muda permissões nem comissões.</p>
          {actionError==="destaque"&&<p className="notice error-notice" role="alert">Não foi possível atualizar o destaque. Confira o limite e a situação do profissional.</p>}
          {actionOk==="destaque"&&<p className="notice success" role="status">Destaques atualizados.</p>}
          <div className="gromma-staff-summary"><strong>{workspace.featuredProfessionalIds.length}</strong><span>de 12 destaques selecionados</span></div>
          <div className="table-wrap gromma-admin-table"><table>
            <thead><tr><th>Profissional</th><th>Função</th><th>Visibilidade</th><th>Ação</th></tr></thead>
            <tbody>{shop.users.filter(user=>["OWNER","MANAGER","BARBER"].includes(user.role)).map(user=>{
              const featured=workspace.featuredProfessionalIds.includes(user.id);
              return <tr key={user.id}>
                <td><strong>{user.name}</strong><span className="erp-directory-secondary">{user.email}</span></td>
                <td>{ROLE_LABELS[user.role]??user.role}</td>
                <td><span className={"badge "+(featured?"approved":"")}>{featured?"Em destaque":"Padrão"}</span></td>
                <td>{isOwner&&<FeaturedProfessionalSwitch tenantCode={tenantCode}
                  userId={user.id} name={user.name} featured={featured}
                  disabled={!featured&&workspace.featuredProfessionalIds.length>=12}/>}</td>
              </tr>;
            })}
            {!shop.users.some(user=>["OWNER","MANAGER","BARBER"].includes(user.role))&&<tr><td colSpan={4}>Nenhum profissional elegível cadastrado.</td></tr>}</tbody>
          </table></div>
        </section>}

        
        {activeModule === "grupos-acesso" && <section id="grupos-acesso" className="demo-section gromma-access-groups">
          <div className="section-head"><div><div className="eyebrow">Empresa / Segurança</div><h2>Grupos de acesso</h2></div></div>
          <p className="small muted">Defina as permissões de consulta e gestão por função. A função de cada funcionário é atribuída na ficha profissional. O proprietário mantém acesso integral.</p>
          {actionOk==="permissoes"&&<p className="notice success" role="status">Permissões do grupo atualizadas.</p>}
          {actionError==="permissao"&&<p className="notice error-notice" role="alert">Não foi possível atualizar as permissões. Verifique seu acesso.</p>}
          <div className="gromma-access-role-list">
            {STAFF_PERMISSION_ROLES.map(role=><form key={role} action={saveRolePermissions} className="gromma-access-role">
              <input type="hidden" name="tenantCode" value={tenantCode}/>
              <input type="hidden" name="role" value={role}/>
              <div className="gromma-access-role-heading">
                <div><strong>{ROLE_LABELS[role]}</strong><span className="small muted">{shop.users.filter(user=>user.role===role).length} funcionário(s) ativo(s)</span></div>
                <button className="btn secondary" type="submit">Salvar permissões</button>
              </div>
              <div className="gromma-access-permissions">{STAFF_PERMISSION_KEYS.map(permission=><label key={permission}>
                <input type="checkbox" name="permissions" value={permission} defaultChecked={permissionsForRole(role,workspace.rolePermissions).includes(permission)}/>
                <span>{STAFF_PERMISSION_LABELS[permission]}</span>
              </label>)}</div>
            </form>)}
          </div>
          <p className="small muted">As permissões são registradas na auditoria. A alteração pode afetar o acesso de todos os funcionários desta função.</p>
        </section>}

        {(!moduleId || moduleId==="dados") && <div hidden={Boolean(moduleId && moduleId!=="dados")}>
          <BusinessDataSection tenantCode={tenantCode} business={shop}
            branding={workspace.branding} isOwner={isOwner}
            hasBranches={workspace.hasBranches || shop.units.length>1}
            registeredBranches={Math.max(0,shop.units.length-1)}
            contactEmail={workspace.businessContactEmail}
            timeZone={workspace.businessTimeZone}
            workspace={workspace}
            ok={valueOf("dadosOk")} error={valueOf("dadosErro")}/>
        </div>}

        {activeModule === "unidades" && <section id="unidades" className="demo-section gromma-company-units">
          <div className="section-head">
            <div><div className="eyebrow">Empresa / Cadastro</div><h2>Cadastro de filiais</h2></div>
            <StatusPill tone="ready">Por unidade</StatusPill>
          </div>
          <p className="small muted">Cada filial tem identificação, endereço, conta de recebimento e formas de pagamento próprios.
            A configuração global de pote e penalidades fica em <Link href={`/erp/${encodeURIComponent(tenantCode)}/dados`}>Dados do negócio</Link>.</p>
          {valueOf("unidadeOk")&&<p role="status" className="notice success">
            {valueOf("unidadeOk")==="cadastrada"?"Filial cadastrada.":
              valueOf("unidadeOk")==="excluida"?"Filial desativada, com histórico preservado.":
              "Dados da filial salvos com sucesso."}
          </p>}
          {valueOf("unidadeErro")&&<p role="alert" className="notice error-notice">
            {valueOf("unidadeErro").slice(0,220)}
          </p>}
          {isOwner&&<details className="gromma-unit-create">
            <summary><Plus size={17} aria-hidden="true"/> Cadastrar filial</summary>
            <form action={saveBarbershopUnit} className="gromma-unit-create-form">
              <input type="hidden" name="tenantCode" value={tenantCode}/>
              <div className="gromma-unit-details-grid">
                <label>Nome da filial<input className="input" name="name" maxLength={120}
                  minLength={2} required placeholder="Ex.: Unidade Centro"/></label>
                <label>Código único<input className="input" name="code" maxLength={16}
                  pattern="[A-Za-z0-9_-]{2,16}" required placeholder="CENTRO"/></label>
                <label>Cidade<input className="input" name="city" maxLength={100}
                  required minLength={2}/></label>
                <label>UF<input className="input" name="state" maxLength={2}
                  required minLength={2} placeholder="SP"/></label>
                <label className="gromma-unit-span-two">Endereço<input className="input"
                  name="address" maxLength={240} placeholder="Rua, número e bairro"/></label>
              </div>
              <label className="gromma-unit-activation"><input type="checkbox" name="active" defaultChecked/> Filial ativa</label>
              <p className="small muted">A quantidade de filiais ativas respeita o plano contratado.
                Cadastre primeiro a filial e depois abra o lápis para adicionar conta de recebimento e Pix.</p>
              <div className="gromma-unit-final-save">
                <span>Cadastro inicial da filial.</span>
                <button className="btn" type="submit">Salvar geral</button>
              </div>
            </form>
          </details>}
          <ErpListToolbar
            basePath={`/erp/${encodeURIComponent(tenantCode)}/unidades`}
            searchParams={qs} pageParam="unidadesPage" hash="unidades"
            search={{param:"unidadesQ",value:unidadesQ,placeholder:"Buscar filial, código ou cidade"}}
          />
          <div className="gromma-units-list gromma-units-new">
            {unitsPageItems.map(unit=><article className="gromma-unit-row gromma-unit-enterprise-row" key={unit.id}>
              <div className="gromma-unit-row-head">
                <div className="gromma-unit-row-title">
                  <strong>{unit.name}</strong>
                  <span className={"badge "+(unit.active?"approved":"")}>{unit.active?"Ativa":"Inativa"}</span>
                </div>
                {isOwner&&<div className="gromma-unit-top-actions">
                  <ArchiveUnitButton tenantCode={tenantCode} unitId={unit.id}
                    unitName={unit.name} active={unit.active}/>
                </div>}
              </div>
              <div className="gromma-unit-summary">
                <div><span>Código</span><strong>{unit.code}</strong></div>
                <div><span>Cidade</span><strong>{unit.city}/{unit.state}</strong></div>
                <div><span>Endereço</span><strong>{unit.address??"—"}</strong></div>
              </div>
              {isOwner&&<UnitOperationsForm tenantCode={tenantCode} unit={unit}
                policy={unitPolicy(workspace,unit.id)} operatingHours={unitHours(workspace,unit.id)}
                verifiedAccounts={workspace.financialBankAccounts}
                customPaymentMethods={workspace.customPaymentMethods}/>}
            </article>)}
          </div>
          <SectionPagination basePath={`/erp/${encodeURIComponent(tenantCode)}/unidades`}
            searchParams={qs} param="unidadesPage" page={unidadesPage} total={unitsTotal}
            pageSize={pageSize} hash="unidades" label="filiais"/>
        </section>}

        {activeModule === "dashboard" && <section id="indicadores-consolidados" className="demo-section">
          <div className="section-head">
            <div><div className="eyebrow">Dashboard operacional</div><h2>Visões de acompanhamento</h2></div>
            <StatusPill tone="ready">Dados reais</StatusPill>
          </div>

          <article className="card erp-workspace-card" style={{ marginBottom: 16 }}>
            <div className="erp-card-title"><div><span>Comissões</span><strong>Relatório de pagamentos registrados</strong></div></div>
            <div className="table-wrap"><table><thead><tr><th>Profissional</th><th>Período</th><th>Bruto</th><th>Deduções</th><th>Líquido</th><th>Forma</th><th>Data</th><th>Folha</th></tr></thead><tbody>{commissionPayments.length ? commissionPayments.map(payment => <tr key={payment.id}><td>{payment.professional.name}</td><td>{payment.periodStart.toISOString().slice(0,10)} a {payment.periodEnd.toISOString().slice(0,10)}</td><td>{brl(Number(payment.gross))}</td><td>{brl(Number(payment.deductions))}</td><td>{brl(Number(payment.net))}</td><td>{payment.paymentMethod}</td><td>{new Intl.DateTimeFormat("pt-BR").format(payment.paidAt)}</td><td><a className="btn secondary" target="_blank" rel="noopener noreferrer" href={`/erp/${encodeURIComponent(tenantCode)}/comissoes/folha/${payment.id}`}>Emitir PDF</a></td></tr>) : <tr><td colSpan={8} className="muted">Nenhum pagamento registrado.</td></tr>}</tbody></table></div>
          </article>
          <div className="erp-kpi-row">
            <article><span>Clientes ativos</span><strong>{customersAllTotal}</strong><small>base de relacionamento</small></article>
            <article><span>Atendimentos</span><strong>{appointmentsAllTotal}</strong><small>agenda registrada</small></article>
            <article><span>Receita fechada</span><strong>{brl(closedRevenue)}</strong><small>comandas concluídas</small></article>
            <article><span>Ticket médio</span><strong>{brl(averageTicket)}</strong><small>por comanda fechada</small></article>
          </div>

          <div className="erp-two-column-workspace">
            <article className="card erp-workspace-card">
              <div className="erp-card-title"><div><span>Serviços</span><strong>Ranking por receita</strong></div><StatusPill tone="ready">Atual</StatusPill></div>
              <div className="erp-ranking-list">
                {topServices.length ? topServices.map((item, index) => (
                  <div key={item.name}><span>{index + 1}</span><div><strong>{item.name}</strong><small>{item.count} atendimento(s)</small></div><strong>{brl(item.revenue)}</strong></div>
                )) : <small className="muted">Feche comandas vinculadas a serviços para formar o ranking.</small>}
              </div>
            </article>
            <article className="card erp-workspace-card">
              <div className="erp-card-title"><div><span>Profissionais</span><strong>Produção por receita</strong></div><StatusPill tone="ready">Atual</StatusPill></div>
              <div className="erp-ranking-list">
                {topProfessionals.length ? topProfessionals.map((item, index) => (
                  <div key={item.user.id}><span>{index + 1}</span><div><strong>{item.user.name}</strong><small>{item.percent.toFixed(1)}% comissão</small></div><strong>{brl(item.production)}</strong></div>
                )) : <small className="muted">Ainda não há produção fechada vinculada aos profissionais.</small>}
              </div>
            </article>
          </div>

          <div className="erp-report-grid">
            <article className="card"><span>Financeiro</span><strong>{brl(cashBalance)}</strong><small>{financialAllTotal} lançamentos · saldo entre recebíveis e pagáveis</small><Link href={`/erp/${encodeURIComponent(tenantCode)}/financeiro`}>Abrir financeiro →</Link></article>
            <article className="card"><span>Clube</span><strong>{clubMemberRows.filter((item) => item.status === "ACTIVE").length}</strong><small>{overdueClubMembers.length} vencido(s) · {brl(clubMemberRows.filter((item) => item.status === "ACTIVE").reduce((sum, item) => sum + (item.plan?.monthlyAmount ?? 0), 0))} MRR</small><Link href={`/erp/${encodeURIComponent(tenantCode)}/assinaturas`}>Abrir clube →</Link></article>
            <article className="card"><span>Avaliação média</span><strong>{reviewAverage ? reviewAverage.toFixed(1) : "—"}</strong><small>{workspace.reviews.length} avaliação(ões)</small><Link href={`/erp/${encodeURIComponent(tenantCode)}/avaliacoes`}>Abrir avaliações →</Link></article>
          </div>

          <article className="card erp-workspace-card" style={{ marginTop: 12 }}>
            <div className="erp-card-title"><div><span>Clientes</span><strong>Relacionamento e valor</strong></div><StatusPill tone="ready">Perfil consolidado</StatusPill></div>
            <div className="erp-ranking-list">
              {topCustomers.length ? topCustomers.map((customer, index) => (
                <div key={customer.name}><span>{index + 1}</span><div><strong>{customer.name}</strong><small>{customer.visits} comanda(s) fechada(s)</small></div><strong>{brl(customer.spend)}</strong></div>
              )) : <small className="muted">Feche comandas vinculadas aos clientes para consolidar valor e frequência.</small>}
            </div>
          </article>
        </section>}

        {activeModule === "gerencial" && <section id="gerencial" className="demo-section">
          <div className="section-head">
            <div><div className="eyebrow">Gerencial</div><h2>Indicadores para decisão</h2></div>
            <StatusPill tone="ready">Consolidado</StatusPill>
          </div>

          <div className="erp-executive-grid">
            <article className="card erp-executive-main">
              <span>Resultado operacional</span>
              <strong>{brl(cashBalance)}</strong>
              <small>Recebíveis menos pagáveis registrados</small>
              <div className="erp-executive-breakdown"><span>Receber <strong>{brl(receivables)}</strong></span><span>Pagar <strong>{brl(payables)}</strong></span></div>
            </article>
            <article className="card"><span>Receita fechada</span><strong>{brl(closedRevenue)}</strong><small>comandas concluídas</small></article>
            <article className="card"><span>Ticket médio</span><strong>{brl(averageTicket)}</strong><small>comandas fechadas</small></article>
            <article className="card"><span>Conversão operacional</span><strong>{appointmentsAllTotal ? `${Math.round((commissionCommands.length / appointmentsAllTotal) * 100)}%` : "—"}</strong><small>comandas fechadas / agenda</small></article>
          </div>

          <div className="erp-two-column-workspace">
            <article className="card erp-workspace-card">
              <div className="erp-card-title"><div><span>Ranking da equipe</span><strong>Produção fechada</strong></div><StatusPill tone="ready">Atual</StatusPill></div>
              <div className="erp-ranking-list">
                {topProfessionals.map((item, index) => <div key={item.user.id}><span>{index + 1}</span><div><strong>{item.user.name}</strong><small>{ROLE_LABELS[item.user.role] ?? item.user.role}</small></div><strong>{brl(item.production)}</strong></div>)}
                {!topProfessionals.length && <small className="muted">Sem dados suficientes para ranking.</small>}
              </div>
            </article>
            <article className="card erp-workspace-card">
              <div className="erp-card-title"><div><span>Saúde da operação</span><strong>Pontos de atenção</strong></div><StatusPill tone={pendingFinance + openCommands + overdueClubMembers.length ? "pending" : "ready"}>{pendingFinance + openCommands + overdueClubMembers.length ? "Atenção" : "Saudável"}</StatusPill></div>
              <div className="erp-health-list">
                <div><span>Pendências financeiras</span><strong>{pendingFinance}</strong></div>
                <div><span>Comandas abertas</span><strong>{openCommands}</strong></div>
                <div><span>Assinaturas vencidas</span><strong>{overdueClubMembers.length}</strong></div>
                <div><span>Lista de espera</span><strong>{waitlist.length}</strong></div>
              </div>
            </article>
            <article className="card erp-workspace-card wide">
              <div className="erp-card-title"><div><span>Perfil do cliente</span><strong>Frequência e consumo</strong></div><StatusPill tone="ready">Consolidado</StatusPill></div>
              <div className="erp-ranking-list">
                {topCustomers.length ? topCustomers.map((customer, index) => (
                  <div key={customer.name}><span>{index + 1}</span><div><strong>{customer.name}</strong><small>{customer.visits} visita(s) convertida(s)</small></div><strong>{brl(customer.spend)}</strong></div>
                )) : <small className="muted">O perfil evolui automaticamente conforme atendimentos e comandas são concluídos.</small>}
              </div>
            </article>
          </div>
        </section>}

        {activeModule === "documentos" && <section id="documentos" className="demo-section gromma-company-documents">
          <div className="section-head">
            <div><div className="eyebrow">Documentos</div><h2>Central documental</h2></div>
            <StatusPill tone="ready">Catálogo ativo</StatusPill>
          </div>

          {actionOk === "documento" && <div role="status" className="notice erp-inline-notice success">Documento adicionado à central.</div>}
          {actionError === "documento" && <div role="alert" className="notice erp-inline-notice error-notice">Informe um título e um link válido.</div>}

          <div className="erp-two-column-workspace gromma-documents-layout">
            <article className="card erp-workspace-card">
              <div className="erp-card-title"><div><span>Cadastrar documento</span><strong>Vincular documento externo</strong></div><StatusPill tone="ready">Persistente</StatusPill></div>
              {canManage && (
                <form action={saveDocument} className="erp-compact-form">
                  <input type="hidden" name="tenantCode" value={tenantCode} />
                  <label><span className="label">Título</span><input className="input" name="title" required placeholder="Ex.: Termo de uso de imagem" /></label>
                  <div className="grid grid-2">
                    <label><span className="label">Categoria</span><select className="select" name="category"><option value="CUSTOMER">Cliente</option><option value="PROFESSIONAL">Profissional</option><option value="UNIT">Unidade / comodidade</option><option value="GENERAL">Geral</option></select></label>
                    <label><span className="label">Referência</span><input className="input" name="reference" placeholder="Nome do cliente, profissional ou unidade" /></label>
                  </div>
                  <label><span className="label">Link</span><input className="input" name="url" type="url" required placeholder="https://..." /></label>
                  <button className="btn" type="submit">Adicionar documento</button>
                </form>
              )}
              <p className="erp-integration-note">Os arquivos permanecem no serviço de origem. Cadastre apenas endereços confiáveis e com acesso autorizado.</p>

            </article>

            <article className="card erp-workspace-card">
              <div className="erp-card-title"><div><span>Biblioteca</span><strong>{workspace.documents.length} documento(s) cadastrado(s)</strong></div><StatusPill tone="ready">Organizada</StatusPill></div>
              <div className="erp-document-list">
                {documentPageRows.map((document) => (
                  <a href={document.url} target="_blank" rel="noreferrer" key={document.id}>
                    <FileText size={17} />
                    <div><strong>{document.title}</strong><span>{({CUSTOMER:"Cliente",PROFESSIONAL:"Profissional",UNIT:"Filial",GENERAL:"Geral"} as Record<string,string>)[document.category]??document.category} · {document.reference ?? "Sem referência"}</span></div>
                    <span>↗</span>
                  </a>
                ))}
                {!workspace.documents.length && <small className="muted">Nenhum documento cadastrado.</small>}
              </div>
            </article>
          </div>
        <SectionPagination basePath={`/erp/${encodeURIComponent(tenantCode)}/documentos`} searchParams={qs} param="documentosPage" page={documentosPage} total={workspace.documents.length} pageSize={pageSize} label="documentos" />
        </section>}

        {activeModule === "avaliacoes" && <section id="avaliacoes" className="demo-section">
          <div className="section-head">
            <div><div className="eyebrow">Experiência</div><h2>Avaliações e satisfação</h2></div>
            <StatusPill tone="ready">Recebidas dos clientes</StatusPill>
          </div>
          <div className="erp-kpi-row">
            <article><span>Nota média</span><strong>{reviewAverage ? reviewAverage.toFixed(1) : "—"}</strong><small>escala de 1 a 5</small></article>
            <article><span>Avaliações</span><strong>{customerReviews.length}</strong><small>recebidas pelo portal do cliente</small></article>
          </div>
          <article className="card erp-workspace-card">
            <div className="erp-card-title">
              <div><span>Avaliações recebidas</span><strong>Opiniões dos clientes sobre o atendimento e o espaço</strong></div>
              <StatusPill tone="ready">Somente leitura</StatusPill>
            </div>
            <div className="table-wrap erp-inner-table">
              <table>
                <thead><tr><th>Cliente</th><th>Mensagem da avaliação</th><th>Nota</th><th>Barbeiro que atendeu</th></tr></thead>
                <tbody>
                  {reviewPageRows.map(review=><tr key={review.id}>
                    <td><strong>{review.customerName}</strong></td>
                    <td style={{whiteSpace:"normal",overflowWrap:"anywhere"}}>{review.comment||"Sem mensagem"}</td>
                    <td><span className="erp-review-score">{review.score.toFixed(0)} ★</span></td>
                    <td>{review.professionalName||"Profissional não informado"}</td>
                  </tr>)}
                  {!reviewPageRows.length&&<tr><td colSpan={4} className="muted">
                    Nenhuma avaliação de cliente recebida pelo portal até o momento.
                  </td></tr>}
                </tbody>
              </table>
            </div>
          </article>
          <SectionPagination basePath={`/erp/${encodeURIComponent(tenantCode)}/avaliacoes`}
            searchParams={qs} param="avaliacoesPage" page={safeReviewsPage}
            total={customerReviews.length} pageSize={pageSize} label="avaliações"/>
        </section>}

        {activeModule === "alertas" && <section id="alertas" className="demo-section">
          <div className="section-head">
            <div><div className="eyebrow">Alertas</div><h2>Central de atenção</h2></div>
            <StatusPill tone="ready">Atualização automática</StatusPill>
          </div>
          <div className="erp-alert-grid">
            <article className="card"><BellRing size={18} /><div><strong>{pendingFinance} pendência(s) financeira(s)</strong><span>Revisar contas com status pendente.</span><Link href={`/erp/${encodeURIComponent(tenantCode)}/financeiro?financeiroStatus=PENDING`}>Abrir financeiro →</Link></div></article>
            <article className="card"><ReceiptText size={18} /><div><strong>{openCommands} comanda(s) aberta(s)</strong><span>Acompanhar atendimentos em andamento.</span><Link href={`/erp/${encodeURIComponent(tenantCode)}/comandas?comandaStatus=OPEN`}>Abrir comandas →</Link></div></article>
            <article className="card"><PackageSearch size={18} /><div><strong>{lowStockProducts.length} produto(s) em reposição</strong><span>{lowStockProducts.length ? "Estoque atual está no mínimo ou abaixo do mínimo cadastrado." : "Nenhum produto abaixo do estoque mínimo."}</span><Link href={`/erp/${encodeURIComponent(tenantCode)}/estoque`}>Abrir estoque →</Link></div></article>
            <article className="card"><WalletCards size={18} /><div><strong>{overdueClubMembers.length} assinatura(s) vencida(s)</strong><span>Gerar cobrança ou regularizar clientes do clube.</span><Link href={`/erp/${encodeURIComponent(tenantCode)}/assinaturas`}>Abrir clube →</Link></div></article>
            <article className="card"><CalendarDays size={18} /><div><strong>{waitlist.length} cliente(s) na espera</strong><span>Buscar encaixes na agenda e horários livres.</span><Link href={`/erp/${encodeURIComponent(tenantCode)}/agenda`}>Abrir agenda →</Link></div></article>
            <article className="card"><Star size={18} /><div><strong>{workspace.reviews.filter((review) => review.score <= 2).length} avaliação(ões) crítica(s)</strong><span>Priorizar retorno ao cliente e plano de recuperação.</span><Link href={`/erp/${encodeURIComponent(tenantCode)}/avaliacoes`}>Abrir avaliações →</Link></div></article>
          </div>
        </section>}

        {activeModule === "treinamentos" && <section id="treinamentos" className="demo-section gromma-training-library">
          <div className="section-head">
            <div><div className="eyebrow">Empresa / Capacitação</div><h2>Tutoriais e cursos</h2></div>
            <span className="small muted">{workspace.training.length} conteúdo(s) cadastrado(s)</span>
          </div>
          <p className="small muted gromma-module-description">Biblioteca interna de treinamento e materiais de apoio da equipe, com acesso aos links cadastrados.</p>
          {actionOk==="conteudo"&&<p className="notice success" role="status">Conteúdo adicionado à biblioteca.</p>}
          {actionError==="conteudo"&&<p className="notice error-notice" role="alert">Confira o título e o endereço do conteúdo.</p>}
          {canManage&&<details className="erp-quick-create gromma-training-new">
            <summary><Plus size={15}/> Adicionar conteúdo <small>Vídeo, curso ou material</small></summary>
            <form action={saveTrainingItem} className="erp-quick-form gromma-training-editor">
              <input type="hidden" name="tenantCode" value={tenantCode}/>
              <label><span className="label">Título do conteúdo</span><input className="input" name="title" required maxLength={180} placeholder="Ex.: Padrão de atendimento"/></label>
              <div className="grid grid-2">
                <label><span className="label">Categoria</span><select name="kind" className="select"><option value="VIDEO">Vídeo tutorial</option><option value="COURSE">Curso / trilha</option><option value="MEDIA">Material de apoio</option></select></label>
                <label><span className="label">Link do conteúdo</span><input name="url" type="url" className="input" required placeholder="https://..."/></label>
              </div>
              <label><span className="label">Orientações para a equipe</span><textarea className="textarea" name="description" maxLength={1000} rows={2} placeholder="Objetivo, público e instruções"/></label>
              <button className="btn" type="submit">Salvar conteúdo</button>
            </form>
          </details>}
          <form method="get" action={`/erp/${encodeURIComponent(tenantCode)}/treinamentos`} className="gromma-training-toolbar">
            <label><span className="label">Pesquisar</span><input name="treinamentosQ" className="input" type="search" defaultValue={valueOf("treinamentosQ")} placeholder="Título ou descrição"/></label>
            <label><span className="label">Tipo</span><select name="treinamentosTipo" className="select" defaultValue={treinamentoTipo}><option value="">Todos</option><option value="VIDEO">Vídeos</option><option value="COURSE">Cursos</option><option value="MEDIA">Materiais</option></select></label>
            <button type="submit" className="btn secondary">Filtrar</button>
          </form>
          <div className="gromma-training-list">
            {trainingPageRows.map(item=><a href={item.url} target="_blank" rel="noopener noreferrer" className="gromma-training-item" key={item.id}>
              <span className="gromma-training-kind">{item.kind==="VIDEO"?"Vídeo":item.kind==="COURSE"?"Curso":"Material"}</span>
              <span className="gromma-training-content"><strong>{item.title}</strong><small>{item.description||"Material para consulta da equipe"}</small></span>
              <span className="gromma-training-open">Abrir material ↗</span>
            </a>)}
            {!trainingPageRows.length&&<div className="gromma-training-empty"><strong>Nenhum conteúdo encontrado</strong><span>{workspace.training.length?"Ajuste a pesquisa ou os filtros.":"Adicione o primeiro vídeo, curso ou material da equipe."}</span></div>}
          </div>
          <SectionPagination basePath={`/erp/${encodeURIComponent(tenantCode)}/treinamentos`} searchParams={qs} param="treinamentosPage" page={treinamentosPage} total={filteredTraining.length} pageSize={pageSize} label="conteúdos"/>
        </section>}

        {activeModule === "auditoria" && <section id="auditoria" className="demo-section">
          <div className="section-head">
            <div><h2>Histórico de movimentações da agenda</h2></div>
            <StatusPill tone="ready">Registro persistente</StatusPill>
          </div>
          {!auditCanView ? <p className="notice error-notice">A auditoria depende de permissão de consulta.</p> : <>
            <article className="card erp-workspace-card" style={{marginBottom:20}}>
              <div className="erp-card-title"><div><span>Auditoria financeira</span><strong>Alterações sensíveis e histórico de gestão</strong></div>
                <span className="badge">{financeAuditCount} evento(s)</span></div>
              <form method="get" action={`/erp/${encodeURIComponent(tenantCode)}/auditoria`} className="erp-compact-form">
                <div className="grid grid-3">
                  <label>De<input className="input" name="auditFinanceDe" type="date" defaultValue={auditFinanceFrom}/></label>
                  <label>Até<input className="input" name="auditFinanceAte" type="date" defaultValue={auditFinanceTo}/></label>
                  <label>Responsável<input className="input" name="auditFinanceActor" type="search" maxLength={100} defaultValue={auditFinanceActor} placeholder="E-mail ou acesso"/></label>
                </div>
                <button type="submit" className="btn secondary">Pesquisar alterações</button>
              </form>
              {financeAuditInvalid&&<p role="alert" className="notice error-notice">A data inicial não pode superar a data final.</p>}
              <div className="table-wrap"><table>
                <thead><tr><th>Data e horário</th><th>Operação</th><th>Responsável</th><th>Antes</th><th>Depois</th><th>Motivo</th></tr></thead>
                <tbody>{financeAuditRows.map(record=>{
                  const info=record.details && typeof record.details==="object" && !Array.isArray(record.details)
                    ? record.details as Record<string,unknown> : {};
                  const old=info.previousAmount??info.previousStatus??info.previousDay??info.previousPercent??"—";
                  const current=info.newAmount??info.newStatus??info.day??info.newPercent??"—";
                  const display=(v:unknown)=>typeof v==="string" || typeof v==="number"?String(v):"—";
                  const labels:Record<string,string>={
                    FINANCIAL_PAYMENT_CONFIRMED:"Pagamento confirmado",FINANCIAL_ENTRY_CREATED:"Lançamento criado",
                    COMMAND_DISCOUNT_APPLIED:"Desconto na comanda",COMMAND_ITEM_REMOVED:"Item excluído",
                    COMMAND_REOPENED:"Comanda reaberta",CLUB_PLAN_CHANGE_SCHEDULED:"Troca de plano programada",
                    CLUB_STATUS_CHANGE_REQUESTED:"Situação da assinatura",CLUB_BILLING_DAY_CHANGED:"Dia de cobrança",
                    SUBSCRIPTION_COMMISSION_TIERS_UPDATED:"Faixas de comissão",SUBSCRIPTION_POT_RATE_UPDATED:"Percentual do pote",SUBSCRIPTION_POT_SHARE_UPDATED:"Participação no pote",ROLE_PERMISSIONS_UPDATED:"Permissões",
                    CLUB_REFUND_REQUESTED:"Estorno solicitado",CLUB_REFUND_CONFIRMED:"Devolução registrada",
                    CLUB_BROKEN_NONPAYMENT:"Ruptura por inadimplência",CLUB_RECONTRACT_AFTER_BREAK:"Recontratação regularizada",
                    UNIT_HOLIDAY_CREATED:"Feriado cadastrado",
                  };
                  return <tr key={record.id}><td>{new Date(record.createdAt).toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo"})}</td>
                    <td>{labels[record.action]??record.action}</td><td>{record.adminEmail}</td>
                    <td>{display(old)}</td><td>{display(current)}</td>
                    <td>{display(info.reason??info.note??info.description).slice(0,160)}</td></tr>;
                })}
                {!financeAuditRows.length&&<tr><td colSpan={6}>Nenhuma alteração financeira registrada neste filtro.</td></tr>}</tbody>
              </table></div>
              <SectionPagination basePath={`/erp/${encodeURIComponent(tenantCode)}/auditoria`} searchParams={qs}
                param="auditFinancePage" page={financeAuditPage} total={financeAuditCount} pageSize={25} label="alterações financeiras" />
            </article>
            <p className="muted small">Os cancelamentos saem do calendário, mas permanecem registrados. A origem da solicitação e o usuário que executou a ação são informações diferentes.</p>
            <div className="card erp-workspace-card">
              <div className="erp-card-title"><div><span>Histórico de ações</span><strong>{auditCount} movimentação(ões) registrada(s)</strong></div><StatusPill tone="ready">Por barbearia</StatusPill></div>
              <div className="agenda-audit-list">
                {auditEvents.map(record => {
                  const data = record.details && typeof record.details === "object" && !Array.isArray(record.details)
                    ? record.details as Record<string, unknown> : {};
                  const from = String(data.previousStatus || "—");
                  const to = String(data.newStatus || "—");
                  const canceled = record.action === "APPOINTMENT_CANCELED";
                  return <article key={record.id} className="agenda-audit-entry">
                    <div><strong>{canceled ? "Agendamento cancelado" : record.action === "APPOINTMENT_NO_SHOW" ? "Cliente faltou" : "Status alterado"}</strong>
                      <small>{new Date(record.createdAt).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}</small></div>
                    <div><strong>{from} → {to}</strong><small>Agendamento: {String(data.appointmentId || "Não informado")}</small></div>
                    <div><strong>{record.adminEmail}</strong><small>Operado pelo acesso: {String(data.actorRole || "Não registrado")}</small></div>
                    <div><strong>Solicitação: {canceled ? (data.requestedBy === "CLIENTE" ? "Cliente" : data.requestedBy === "BARBEARIA" ? "Barbearia" : "Não informado") : "Ação da barbearia"}</strong>
                      <small>Executado via: {String(data.performedVia || "Não registrado")}</small></div>
                  </article>;
                })}
                {!auditEvents.length && <p className="muted small">Nenhuma movimentação auditada nesta página.</p>}
              </div>
            </div>
            {legacyCancellations.length > 0 && <details className="agenda-audit-legacy"><summary>Cancelamentos anteriores — histórico preservado</summary>
              <p className="muted small">Registros antigos podem não ter autor ou origem identificáveis. Não atribuímos informações que não foram gravadas na época.</p>
              {legacyCancellations.filter(entry => !auditEvents.some(row => {
                const info = row.details && typeof row.details === "object" && !Array.isArray(row.details)
                  ? row.details as Record<string, unknown> : {};
                return info.appointmentId === entry.id && row.action === "APPOINTMENT_CANCELED";
              })).slice(0, 40).map(entry => <div key={entry.id} className="agenda-audit-legacy-entry">
                <strong>{entry.customer?.name || "Cliente sem cadastro"}</strong>
                <span>{new Date(entry.startsAt).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}</span>
                <small>Cancelado · autoria não registrada</small>
              </div>)}
            </details>}
            <SectionPagination basePath={`/erp/${encodeURIComponent(tenantCode)}/auditoria`} searchParams={qs}
              param="auditoriaPage" page={auditPage} total={auditCount} pageSize={25} label="movimentações" />
          </>}
        </section>}

        {activeModule === "configuracoes" && <section id="configuracoes" className="demo-section gromma-settings-enterprise">
          <div className="section-head"><div><div className="eyebrow">Empresa / Administração</div><h2>Configurações operacionais</h2></div><StatusPill tone="ready">Configurações salvas no ERP</StatusPill></div>
          <p className="small muted gromma-module-description">Defina horários, critérios de atendimento e preferências gerais. Integrações externas somente operam quando estiverem conectadas.</p>
          {actionOk==="configuracoes"&&<p className="notice success" role="status">Configurações atualizadas.</p>}
          {actionError==="banco"&&<p className="notice error-notice" role="alert">Não foi possível salvar as configurações.</p>}
          <article className="card gromma-settings-main gromma-settings-expanded">
            <div className="erp-card-title"><div><span>Preferências da barbearia</span><strong>Horários, agendamentos e comodidades</strong></div></div>
            {canManage?<form action={saveOperationalSettings} className="gromma-settings-editor gromma-settings-clean-form">
              <input type="hidden" name="tenantCode" value={tenantCode}/>
              <fieldset><legend>Horários e agenda</legend>
                <div className="gromma-settings-fields gromma-settings-hours">
                  <label><span className="label">Abertura (hora)</span><input className="input" name="openHour" type="number" min="0" max="23" required defaultValue={workspace.settings.openHour}/></label>
                  <label><span className="label">Fechamento (hora)</span><input className="input" name="closeHour" type="number" min="1" max="24" required defaultValue={workspace.settings.closeHour}/></label>
                  <label><span className="label">Intervalo entre agendamentos (minutos)</span>
                    <input className="input" name="slotMinutes" type="number" min="5" max="120" step="5" required defaultValue={workspace.settings.slotMinutes}/>
                    <small>Personalize de 5 a 120 minutos, em múltiplos de 5. Controla a grade de horários da agenda.</small>
                  </label>
                </div>
              </fieldset>
              <fieldset><legend>Comodidades da unidade</legend>
                <p className="small muted">Ligue ou desligue as comodidades oferecidas. Aplicadas à descrição operacional; configurações de cada filial continuam preservadas.</p>
                <div className="gromma-amenities-toggles">
                  {["Wi-Fi","Café","Estacionamento","Acessibilidade PCD"].map(item=>{
                    const checked=workspace.settings.amenities.split(",").map(v=>v.trim()).includes(item);
                    return <label className="gromma-amenity-toggle" key={item}>
                      <input type="checkbox" name="amenity" value={item} defaultChecked={checked}/>
                      <span className="gromma-toggle-track" aria-hidden="true"><span/></span><strong>{item}</strong>
                    </label>;
                  })}
                </div>
              </fieldset>
              <fieldset><legend>Preferências operacionais</legend>
                <div className="gromma-settings-options">
                  <label><input type="checkbox" name="rotationEnabled" defaultChecked={workspace.settings.rotationEnabled}/><span><strong>Rodízio de profissionais</strong><small>Aplicar preferência de distribuição</small></span></label>
                  <label><input type="checkbox" name="autoConfirm" defaultChecked={workspace.settings.autoConfirm}/><span><strong>Confirmação de agendamento</strong><small>Define o estado inicial do agendamento; não envia mensagens por conta própria</small></span></label>
                </div>
              </fieldset>
              <div className="gromma-settings-submit"><button className="btn" type="submit">Salvar configurações</button></div>
            </form>:<p className="small muted">Somente proprietário ou gerente pode alterar estas preferências.</p>}
          </article>
          {["intervalo","comodidades"].includes(actionError)&&<p role="alert" className="notice error-notice">Revise as opções: o intervalo deve ser de 5 a 120 minutos, em múltiplos de 5, e as comodidades precisam ser válidas.</p>}
        </section>}

        {(["identidade", "clube-config"] as const).map(mode =>
          (!moduleId || moduleId === mode) && (
            <BrandingSettingsSection key={mode} mode={mode}
              tenantCode={tenantCode} branding={workspace.branding}
              tradeName={shop.tradeName} isOwner={isOwner}
              ok={valueOf("brandingOk")} error={valueOf("brandingErro")} />
          )
        )}


        {activeModule === "plano" && pendingContract && <section id="plano" className="demo-section gromma-company-plan">
          <div className="section-head"><div><h2>Planos Gromma</h2><p>Sua conta está criada, mas ainda não há plano contratado.</p></div><StatusPill tone="ready">Configuração liberada</StatusPill></div>
          <p className="notice">A contratação e o pagamento online serão disponibilizados quando a integração financeira estiver ativa.</p>
          <GrommaPlanCatalog />
        </section>}
        {activeModule === "plano" && !pendingContract && <section id="plano" className="demo-section gromma-company-plan">
          <div className="section-head"><div><div className="eyebrow">Empresa / Contrato</div><h2>Meu plano</h2></div><StatusPill tone="ready">{plan.name}</StatusPill></div>
          <p className="small muted">Informações do plano contratado e recursos previstos. A disponibilidade de algumas funções depende de integrações e configurações externas.</p>
          <div className="gromma-plan-summary">
            <div><span>Plano atual</span><strong>{plan.name}</strong></div>
            <div><span>Mensalidade</span><strong>{brl(plan.monthlyFee)}</strong></div>
            <div><span>{plan.setupLabel}</span><strong>{brl(plan.setupFee)}</strong></div>
            <div><span>Limite de filiais</span><strong>{plan.maxUnits ?? "Sem limite"}</strong></div>
          </div>
          <div className="gromma-plan-actions"><Link className="btn secondary" href={`/erp/${encodeURIComponent(tenantCode)}/fatura`}>Consultar fatura</Link></div>
          <details className="gromma-plan-features">
            <summary><strong>Recursos do plano ({features.length})</strong><span className="small muted">Clique para consultar a relação completa</span></summary>
            <div className="gromma-plan-features-grid">{features.map(feature=><div key={feature} className="gromma-plan-feature"><span aria-hidden="true">✓</span><span>{feature}</span></div>)}</div>
          </details>
        </section>}

        {activeModule === "fatura" && pendingContract && <section id="fatura" className="demo-section gromma-company-billing">
          <div className="section-head"><div><h2>Faturas</h2><p>Nenhum plano contratado.</p></div><Link className="btn secondary" href={`/erp/${encodeURIComponent(tenantCode)}/plano`}>Conhecer planos</Link></div>
          <div className="card"><p>Não há mensalidade, vencimento ou fatura emitida para esta conta. A contratação estará disponível quando o gateway de pagamento estiver ativo.</p></div>
        </section>}
        {activeModule === "fatura" && !pendingContract && <section id="fatura" className="demo-section gromma-company-billing">
          <div className="section-head"><div><div className="eyebrow">Empresa / Financeiro do contrato</div><h2>Fatura</h2></div><Link className="btn secondary" href={`/erp/${encodeURIComponent(tenantCode)}/plano`}>Voltar ao plano</Link></div>
          <div className="gromma-billing-summary"><div><span>Plano vinculado</span><strong>{plan.name}</strong></div><div><span>Mensalidade contratada de referência</span><strong>{brl(plan.monthlyFee)}</strong></div></div>
          {actionOk==="solicitacao"&&<p role="status" className="notice success">Solicitação registrada. A mensalidade não foi marcada como paga; o suporte precisa conferir a cobrança.</p>}
          {["solicitacao","competencia","permissao"].includes(actionError)&&<p role="alert" className="notice error-notice">Não foi possível solicitar a regularização desta competência. Confira seu acesso e tente novamente.</p>}
          <article className="card gromma-billing-monthly">
            <div className="gromma-billing-monthly-heading">
              <div><h3>Competências mês a mês</h3><p>Referência contratual — não é uma fatura emitida nem confirma dívida, pagamento ou vencimento.</p></div>
              <a className="btn secondary" href={supportHref}>Falar com suporte</a>
            </div>
            <div className="table-wrap"><table>
              <thead><tr><th>Competência</th><th>Valor de referência</th><th>Situação no ERP</th><th>Ação</th></tr></thead>
              <tbody>{Array.from({length:12},(_,index)=>{
                const monthDate=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth()-index,1));
                const month=monthDate.toISOString().slice(0,7);
                const requested=workspace.billingRegularizationRequests.find(item=>item.month===month);
                return <tr key={month}>
                  <td><strong>{new Intl.DateTimeFormat("pt-BR",{month:"long",year:"numeric",timeZone:"UTC"}).format(monthDate)}</strong></td>
                  <td>{brl(subscription?Number(subscription.monthlyAmount):plan.monthlyFee)}</td>
                  <td><span className="gromma-billing-status">{requested?"Revisão solicitada":"A conferir com o financeiro"}</span></td>
                  <td>{isOwner&&!requested?<form action={requestBillingRegularization}>
                    <input type="hidden" name="tenantCode" value={tenantCode}/>
                    <input type="hidden" name="month" value={month}/>
                    <button className="btn secondary" type="submit">Solicitar regularização</button>
                  </form>:requested?<span className="small muted">Solicitado em {new Date(requested.requestedAt).toLocaleDateString("pt-BR")}</span>:<span className="small muted">Proprietário</span>}</td>
                </tr>;
              })}</tbody>
            </table></div>
            <p className="small muted">A regularização financeira exige uma cobrança real e confirmação do provedor ou da administração. Nenhuma mensalidade é baixada automaticamente nesta tela.</p>
          </article>
        </section>}


  </>;
  }

  return (
    <InventoryNotificationProvider key={tenantCode + ":" + (viewer.type === "TENANT" ? viewer.userId : "admin")} tenantCode={tenantCode} enabled={isOwner}>
    <ErpMobileNavigationProvider>
    <main className="demo-shell tenant-erp">
      <ErpSidebar
        business={shop.tradeName}
        tenantCode={shop.tenantCode ?? tenantCode}
        city={shop.city}
        state={shop.state}
        units={shop.units.length}
        users={shop.users.length}
        planKey={planKey}
        planName={pendingContract ? "Sem plano contratado" : plan.name}
        planPrice={pendingContract ? "" : brl(plan.monthlyFee)}
        email={viewer.email}
        viewerType={viewer.type}
        canManage={auditCanView}
        canViewPerformance={hasStaffPermission(viewerRole, workspace.rolePermissions, "VIEW_REPORTS")}
        isOwner={isOwner}
        notificationCount={0}
        supportHref={supportHref}
        logoutAction={viewer.type === "TENANT" ? logoutTenant : undefined}
      />

      <section className="demo-main erp-main">
        <div className="erp-topbar erp-account-topbar">
          <div className="erp-breadcrumbs" aria-label="Breadcrumb">
            <Link href="/">GROMMA</Link>
            <span>/</span>
            <span>{shop.tradeName}</span>
            <span>/</span>
            <strong>{activeModuleTitle}</strong>
          </div>
          <div className="erp-top-center">
            <ErpCommandPalette tenantCode={tenantCode} planKey={planKey} supportHref={supportHref} isOwner={isOwner} canManage={canManage} canViewPerformance={hasStaffPermission(viewerRole, workspace.rolePermissions, "VIEW_REPORTS")} />
          </div>
          <div className="erp-top-actions">
            <ErpMobileMenuButton />
            <Link className="erp-header-cash" href={`/erp/${encodeURIComponent(tenantCode)}/caixa`} aria-label="Abrir caixa">
              <WalletCards size={17} aria-hidden="true" />
              <span>Caixa</span>
            </Link>
            {isOwner && <Suspense fallback={null}><WlgFiscalRejectionAlert tenantCode={tenantCode} shopId={shop.id} unitIds={shop.units.filter(unit=>unit.active&&(!reportUnit||unit.id===reportUnit)).map(unit=>unit.id)}/></Suspense>}
            {isOwner && <InventoryNotificationBell tenantCode={tenantCode} />}
            <ErpAccountMenu
              name={viewer.type === "TENANT" ? shop.users.find(user => user.id === viewer.userId)?.name || viewer.email : "Administrador"}
              email={viewer.email}
              role={viewerRole}
              supportHref={supportHref}
              account={ownAccount}
              logoutAction={viewer.type === "TENANT" ? logoutTenant : undefined}
            />
          </div>
        </div>

        <div className="erp-enterprise-context gromma-context-strip">
          <div className="gromma-context-business">
            <strong>{shop.tradeName}</strong>
            <small>{shop.city}/{shop.state} · {shop.units.length} {shop.units.length===1?"filial":"filiais"}</small>
          </div>
          <div className="gromma-context-environment"><span className="erp-context-dot"/><span>{process.env.VERCEL_ENV === "production" ? "Produção" : "Prévia"}</span></div>
          <div className="gromma-context-plan">{pendingContract ? "Sem plano contratado" : `Plano ${plan.name}`}</div>
        </div>

        {activeModule !== "agenda" && activeModule !== "auditoria" && <header className={`demo-header erp-hero-header gromma-module-header ${activeModule==="dashboard"?"":"compact"}`}>
          <div>
            {activeModule==="dashboard"&&<div className="eyebrow">Painel principal</div>}
            <h1>{moduleId === "dashboard" ? shop.tradeName : activeModuleTitle}</h1>
            {activeModule === "dashboard" && <p>Acompanhe a operação, os atendimentos e as pendências em um único lugar.</p>}
          </div>
          {activeModule==="dashboard" && <div className="demo-header-actions">
            <span className="badge approved">Operação ativa</span>
            <span className="badge">{pendingContract ? "Configuração liberada" : `Plano ${plan.name}`}</span>
          </div>}
        </header>}

        <Suspense key={activeModule} fallback={<div className="card erp-workspace-card" role="status" aria-live="polite" style={{minHeight: 160, padding: 20}}>
          <p className="small muted">Carregando {activeModuleTitle}…</p>
          <div className="loading-shimmer" style={{height: 18, margin: "12px 0"}}/>
          <div className="loading-shimmer" style={{height: 18, width: "70%"}}/>
        </div>}><WorkspaceContent render={renderWorkspace} /></Suspense>
      </section>
    </main>
    </ErpMobileNavigationProvider>
    </InventoryNotificationProvider>
  );
}


export default async function TenantERPPage(props: {
  params: Promise<{ tenant: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return <TenantERPView {...props} moduleId="dashboard" />;
}
