"use server";

import { isPendingGrommaContract } from "@/lib/contract-status";
import { appendClubCharge, registerClubMember } from "@/lib/club-operations";
import { movementKind } from "@/lib/subscription-reports";
import { applyClubLifecycle } from "@/lib/club-lifecycle";
import { reconcileClubRuptures } from "@/lib/club-delinquency";
import { billingDayFromDate, nextMonthlyBillingAt, nextBillingDayAfter } from "@/lib/club-billing-date";
import { STAFF_PERMISSION_KEYS, isPermissionRole, hasStaffPermission, type StaffPermission } from "@/lib/role-permissions";
import { calculateCommission } from "@/lib/commission-calculation";
import { agendaReturnHref, isAgendaDate } from "@/lib/agenda";

import type { Prisma } from "@prisma/client";
import { readClubContractFile } from "@/lib/club-plan-contract-file";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireTenantAccess } from "@/lib/tenant-auth";
import {
  readWorkspace,
  workspaceId,
  writeWorkspace,
  type AudienceRule,
  type ErpWorkspace,
} from "@/lib/erp-workspace";

const MANAGEMENT_ROLES = ["OWNER", "MANAGER"];
const OPERATION_ROLES = ["OWNER", "MANAGER", "RECEPTIONIST", "BARBER"];
const FINANCE_ROLES = ["OWNER", "MANAGER", "ACCOUNTANT"];

function value(formData: FormData, key: string, max = 300) {
  return String(formData.get(key) ?? "").trim().slice(0, max);
}

function numberValue(formData: FormData, key: string, fallback = 0) {
  const parsed = Number(value(formData, key, 40).replace(",", "."));
  return Number.isFinite(parsed) ? parsed : fallback;
}

function boolValue(formData: FormData, key: string) {
  const raw = value(formData, key, 20);
  return raw === "on" || raw === "true" || raw === "1";
}

async function moduleContext(formData: FormData) {
  const tenantCode = value(formData, "tenantCode", 80).toUpperCase();
  if (!tenantCode) redirect("/cliente/login");

  const viewer = await requireTenantAccess(tenantCode);
  const shop = await prisma.barberShop.findUnique({ where: { tenantCode } });

  if (!shop || shop.status !== "APPROVED" || !shop.accessReleased) {
    redirect("/cliente/login");
  }

  if (viewer.type === "TENANT" && viewer.barberShopId !== shop.id) {
    redirect("/cliente/login");
  }

  return { tenantCode, viewer, shop };
}

function allowed(
  viewer: Awaited<ReturnType<typeof requireTenantAccess>>,
  roles: string[],
) {
  return viewer.type === "ADMIN" || roles.includes(viewer.role);
}

function cloneWorkspace(workspace: ErpWorkspace): ErpWorkspace {
  return JSON.parse(JSON.stringify(workspace)) as ErpWorkspace;
}

type WorkspaceShop = {
  id: string;
  enabledFeatures: Prisma.JsonValue | null;
};

async function persistWorkspace(
  shop: WorkspaceShop,
  mutate: (workspace: ErpWorkspace) => void,
  audit?: { action: string; actor: string; details: Record<string, unknown> },
  after?: (tx: Prisma.TransactionClient) => Promise<void>,
) {
  await prisma.$transaction(async tx => {
    const fresh = await tx.barberShop.findUnique({ where: { id: shop.id } });
    if (!fresh) throw new Error("Shop not found");
    const workspace = cloneWorkspace(readWorkspace(fresh.enabledFeatures));
    mutate(workspace);
    await tx.barberShop.update({ where: { id: shop.id }, data: { enabledFeatures: writeWorkspace(fresh.enabledFeatures, workspace) } });
    if (after) await after(tx);
    if (audit) await tx.adminAuditLog.create({ data: { barberShopId: shop.id,
      action: audit.action, adminEmail: audit.actor, details: audit.details as Prisma.InputJsonValue } });
  }, { isolationLevel: "Serializable" });
}

function modulePath(tenantCode: string, module: string) {
  return `/erp/${encodeURIComponent(tenantCode)}/${module}`;
}

/** Feriado cadastrado como bloqueio de unidade: a capacidade histórica fica deduzida. */
export async function addUnitHoliday(formData: FormData) {
  const {tenantCode,viewer,shop} = await moduleContext(formData);
  const path=modulePath(tenantCode,"auditoria-produtividade");
  if (!allowed(viewer, ["OWNER"])) redirect(`${path}?erro=permissao`);
  const date=value(formData,"date",10), unitId=value(formData,"unitId",80);
  const reason=value(formData,"reason",100);
  if (!isAgendaDate(date) || reason.length<3) redirect(`${path}?erro=feriado`);
  try {
    await prisma.$transaction(async tx=>{
      if(unitId) {
        const valid=await tx.barberShopUnit.findFirst({where:{id:unitId,barberShopId:shop.id,active:true},select:{id:true}});
        if(!valid) throw new Error("Unidade inválida");
      }
      const fresh=await tx.barberShop.findUniqueOrThrow({where:{id:shop.id}});
      const workspace=readWorkspace(fresh.enabledFeatures);
      const from=new Date(date+"T00:00:00-03:00");
      const until=new Date(from.getTime()+86400000);
      if(workspace.agendaBlocks.some(b=>b.barberId==="*" && b.unitId===unitId && b.startsAt===from.toISOString() && b.reason.startsWith("Feriado:")))
        throw new Error("Feriado duplicado");
      const block={id:workspaceId("holiday"),barberId:"*",unitId,startsAt:from.toISOString(),
        endsAt:until.toISOString(),reason:"Feriado: "+reason,status:"CLOSED" as const};
      workspace.agendaBlocks.push(block);
      await tx.barberShop.update({where:{id:shop.id},data:{enabledFeatures:writeWorkspace(fresh.enabledFeatures,workspace)}});
      await tx.adminAuditLog.create({data:{barberShopId:shop.id,action:"UNIT_HOLIDAY_CREATED",adminEmail:viewer.email,
        details:{unitId,date,reason,blockId:block.id}}});
    },{isolationLevel:"Serializable"});
  } catch(error){console.error("Holiday registration failed",error);redirect(`${path}?erro=feriado`);}
  revalidatePath(`/erp/${encodeURIComponent(tenantCode)}`,"layout");
  redirect(`${path}?ok=feriado`);
}

export async function saveRolePermissions(formData: FormData) {
  const { tenantCode, viewer, shop } = await moduleContext(formData);
  const path = modulePath(tenantCode, "grupos-acesso");
  if (!allowed(viewer, ["OWNER"])) redirect(`${path}?erro=permissao`);
  const role = value(formData, "role", 30);
  if (!isPermissionRole(role)) redirect(`${path}?erro=permissao`);
  const selected = [...new Set(formData.getAll("permissions").map(p => String(p)))].filter(
    (p): p is StaffPermission => (STAFF_PERMISSION_KEYS as readonly string[]).includes(p));
  try {
    await prisma.$transaction(async tx => {
      const fresh = await tx.barberShop.findUniqueOrThrow({ where: { id: shop.id } });
      const workspace = readWorkspace(fresh.enabledFeatures);
      workspace.rolePermissions[role] = selected;
      await tx.barberShop.update({ where: { id: shop.id }, data: { enabledFeatures: writeWorkspace(fresh.enabledFeatures, workspace) } });
      await tx.adminAuditLog.create({ data: { barberShopId: shop.id, action: "ROLE_PERMISSIONS_UPDATED",
        adminEmail: viewer.email, details: { role, permissions: selected } } });
    }, { isolationLevel: "Serializable" });
  } catch (error) { console.error("Failed to save permissions", error); redirect(`${path}?erro=permissao`); }
  revalidatePath(`/erp/${encodeURIComponent(tenantCode)}`, "layout");
  redirect(`${path}?ok=permissoes`);
}

const AUDIENCE_RULES = ["ALL", "INACTIVE_30", "INACTIVE_60", "INACTIVE_90", "BIRTHDAY", "CLUB"] as const;

function audienceRule(raw: string): AudienceRule {
  return AUDIENCE_RULES.includes(raw as AudienceRule) ? raw as AudienceRule : "ALL";
}

function planExtras(form:FormData) {
  const integer=(key:string,min:number,max:number)=>{const raw=Number(form.get(key)||0);if(!Number.isInteger(raw)||raw<min||raw>max)throw new Error("Campo inválido: "+key);return raw;};
  const color=value(form,"color",7);if(!/^#[0-9a-f]{6}$/i.test(color))throw new Error("Cor inválida");
  const ids=(key:string)=>[...new Set(form.getAll(key).map(String))].slice(0,500);
  const discounts=(key:string)=>{const rows=JSON.parse(String(form.get(key)||"[]"));if(!Array.isArray(rows)||rows.length>500)throw new Error("Benefícios inválidos");return rows.map((r:{id:string;discount:number;freeQuantity?:number})=>{if(typeof r.id!=="string"||!Number.isFinite(r.discount)||r.discount<0||r.discount>100||!Number.isInteger(r.freeQuantity??0)||(r.freeQuantity??0)<0)throw new Error("Benefício inválido");return {id:r.id,discount:r.discount,freeQuantity:r.freeQuantity??0};});};
  return {color,availableQuantity:integer("availableQuantity",0,100000)||null,blockingDays:integer("blockingDays",0,3650),simultaneousServices:integer("simultaneousServices",1,100),attendanceIntervalDays:integer("attendanceIntervalDays",0,365),hidden:form.has("hidden"),contractText:value(form,"contractText",20000),professionalIds:ids("professionalIds"),freeWeekdays:ids("freeWeekdays").map(Number).filter(n=>Number.isInteger(n)&&n>=0&&n<=6),serviceBenefits:discounts("serviceBenefits"),productBenefits:discounts("productBenefits"),productCategoryBenefits:discounts("productCategoryBenefits"),updatedAt:new Date().toISOString()};
}
export async function archiveClubPlan(formData:FormData){
  const {tenantCode,viewer,shop}=await moduleContext(formData);
  const path=modulePath(tenantCode,"clube-planos");
  if(!allowed(viewer,["OWNER"]))redirect(path+"?erro=permissao");
  const id=value(formData,"planId",80);
  try{await persistWorkspace(shop,workspace=>{const plan=workspace.clubPlans.find(p=>p.id===id);if(!plan)throw new Error("Plano inexistente");if(workspace.clubMembers.some(m=>(m.planId===id||m.pendingPlanId===id)&&m.status!=="CANCELED"))throw new Error("Plano possui contratos vigentes");plan.active=false;plan.updatedAt=new Date().toISOString();},{action:"CLUB_PLAN_ARCHIVED",actor:viewer.email,details:{id}});}catch{redirect(path+"?erro=plano");}
  revalidatePath("/erp/"+encodeURIComponent(tenantCode),"layout");redirect(path+"?ok=excluido");
}
export async function saveClubPlan(formData: FormData) {
  const { tenantCode, viewer, shop } = await moduleContext(formData);
  const path = modulePath(tenantCode, formData.has("advancedPlan") ? "clube-planos" : "assinaturas");
  if (!allowed(viewer, ["OWNER"])) redirect(`${path}?erro=permissao`);

  const name = value(formData, "name", 100);
  const monthlyAmount = numberValue(formData, "monthlyAmount");
  const visitsRaw = numberValue(formData, "visitsPerMonth", 0);
  const benefits = value(formData, "benefits", 600);

  if (name.length < 2 || monthlyAmount < 0) redirect(`${path}?erro=plano`);

  try {
    const contract = formData.has("advancedPlan") ? await readClubContractFile(formData.get("contractFile")) : null;
    const planId = workspaceId("club");
    await persistWorkspace(shop, (workspace) => {
      workspace.clubPlans.unshift({
        id: planId,
        name,
        monthlyAmount,
        visitsPerMonth: visitsRaw > 0 ? Math.round(visitsRaw) : null,
        benefits,
        ...(formData.has("advancedPlan")?planExtras(formData):{}),
        active: true,
        createdAt: new Date().toISOString(),
      });
    }, undefined, contract ? async tx => { await tx.clubPlanContract.create({data:{barberShopId:shop.id,planId,...contract}}); } : undefined);
  } catch (error) {
    console.error("Failed to save club plan", error);
    redirect(`${path}?erro=banco`);
  }

  revalidatePath(`/erp/${encodeURIComponent(tenantCode)}`, "layout");
  redirect(`${path}?ok=plano`);
}

export async function editClubPlan(formData: FormData) {
  const { tenantCode, viewer, shop } = await moduleContext(formData);
  const path = modulePath(tenantCode, formData.has("advancedPlan") ? "clube-planos" : "assinaturas");
  if (!allowed(viewer, ["OWNER"])) redirect(`${path}?erro=permissao`);
  const planId = value(formData, "planId", 80);
  const name = value(formData, "name", 100);
  const monthlyAmount = numberValue(formData, "monthlyAmount");
  const visits = numberValue(formData, "visitsPerMonth", 0);
  const benefits = value(formData, "benefits", 600);
  if (name.length < 2 || !Number.isFinite(monthlyAmount) || monthlyAmount < 0 || !Number.isFinite(visits) || visits < 0) redirect(`${path}?erro=plano`);
  try {
    const contract = formData.has("advancedPlan") ? await readClubContractFile(formData.get("contractFile")) : null;
    await persistWorkspace(shop, workspace => {
      const plan = workspace.clubPlans.find(item => item.id === planId);
      if (!plan || plan.pricingSupersededBy) throw new Error("Plano histórico preservado");
      plan.name = name;
      plan.monthlyAmount = monthlyAmount;
      plan.visitsPerMonth = visits > 0 ? Math.round(visits) : null;
      plan.benefits = benefits;
      if(formData.has("advancedPlan"))Object.assign(plan,planExtras(formData));
    }, undefined, contract ? async tx => { await tx.clubPlanContract.upsert({where:{barberShopId_planId:{barberShopId:shop.id,planId}},create:{barberShopId:shop.id,planId,...contract},update:contract}); } : undefined);
  } catch (error) { console.error("Failed to edit club plan", error); redirect(`${path}?erro=plano`); }
  revalidatePath(`/erp/${encodeURIComponent(tenantCode)}`, "layout");
  redirect(`${path}?ok=plano-editado`);
}

export async function changeClubMemberPlan(formData: FormData) {
  const { tenantCode, viewer, shop } = await moduleContext(formData);
  const path = modulePath(tenantCode, "assinaturas");
  if (!allowed(viewer, ["OWNER"])) redirect(`${path}?erro=permissao`);
  const memberId = value(formData, "memberId", 80);
  const planId = value(formData, "planId", 80);
  const reason = value(formData, "reason", 600);
  if (reason.length < 5) redirect(`${path}?erro=motivo`);
  const auditDetails: Record<string, unknown> = { memberId, planId, reason };
  try {
    await persistWorkspace(shop, workspace => {
      const member = workspace.clubMembers.find(item => item.id === memberId);
      const plan = workspace.clubPlans.find(item => item.id === planId && item.active && !item.pricingSupersededBy);
      if (!member || !plan || !["ACTIVE","PAUSED"].includes(member.status) || member.cancelEffectiveAt)
        throw new Error("Assinatura indisponível para troca");
      if (member.planId === plan.id) throw new Error("Selecione um plano diferente");
      const effectiveAt = new Date(member.nextBillingAt);
      if (!Number.isFinite(effectiveAt.getTime()) || effectiveAt.getTime() <= Date.now())
        throw new Error("Regularize a cobrança vencida antes de solicitar a troca");
      const old = workspace.clubPlans.find(p => p.id === member.planId);
      Object.assign(auditDetails, { previousPlanId: member.planId, previousAmount: old?.monthlyAmount ?? null, newAmount: plan.monthlyAmount, effectiveAt: effectiveAt.toISOString() });
      workspace.clubEvents.filter(e => e.memberId === member.id && e.kind === "CHANGE" && e.status === "SCHEDULED")
        .forEach(e => { e.status = "SUPERSEDED"; e.reason = "Solicitação substituída antes da vigência"; });
      workspace.clubEvents.push({ id: workspaceId("change"), memberId: member.id, customerId: member.customerId,
        at: new Date().toISOString(), effectiveAt: effectiveAt.toISOString(), status: "SCHEDULED",
        actor: viewer.type === "ADMIN" ? viewer.email : viewer.email, reason,
        kind: "CHANGE", previousPlanId: member.planId,
        previousPlanName: old?.name ?? "Plano indisponível", previousAmount: old?.monthlyAmount ?? null,
        newPlanId: plan.id, newPlanName: plan.name, newAmount: plan.monthlyAmount,
        movement: movementKind(old?.monthlyAmount ?? null, plan.monthlyAmount) });
      member.pendingPlanId = plan.id;
      member.pendingPlanRequestedAt = new Date().toISOString();
    }, {action:"CLUB_PLAN_CHANGE_SCHEDULED", actor:viewer.email, details:auditDetails});
  } catch (error) { console.error("Failed to schedule member plan", error); redirect(`${path}?erro=assinante`); }
  revalidatePath(`/erp/${encodeURIComponent(tenantCode)}`, "layout");
  redirect(`${path}?ok=troca-programada`);
}

/** Altera exclusivamente o próximo vencimento; preserva cobranças emitidas e histórico. */
export async function changeClubBillingDay(formData: FormData) {
  const { tenantCode, viewer, shop } = await moduleContext(formData);
  const path = modulePath(tenantCode, "assinaturas");
  if (!allowed(viewer, ["OWNER"])) redirect(`${path}?erro=permissao`);
  const memberId = value(formData, "memberId", 80);
  const day = Number(value(formData, "billingDay", 2));
  const reason = value(formData, "reason", 600);
  if (!Number.isInteger(day) || day < 1 || day > 31 || reason.length < 5) redirect(`${path}?erro=vencimento`);
  try {
    await prisma.$transaction(async tx => {
      const fresh = await tx.barberShop.findUniqueOrThrow({ where: { id: shop.id } });
      const workspace = readWorkspace(fresh.enabledFeatures);
      const member = workspace.clubMembers.find(m => m.id === memberId && m.status !== "CANCELED");
      if (!member || member.cancelEffectiveAt) throw new Error("Assinatura indisponível");
      const previousDay = member.billingDay ?? billingDayFromDate(new Date(member.startedAt));
      const previousDue = member.nextBillingAt;
      const current = new Date();
      const next = nextBillingDayAfter(current, day);
      if (member.pendingPlanId && new Date(member.nextBillingAt) <= current) throw new Error("Primeiro regularize a troca de plano");
      member.billingDay = day;
      member.nextBillingAt = next.toISOString();
      workspace.clubEvents.push({ id: workspaceId("billing"), memberId: member.id, customerId: member.customerId,
        at: current.toISOString(), effectiveAt: next.toISOString(), status: "APPLIED",
        actor: viewer.email, reason, kind: "BILLING_DAY", previousPlanId: member.planId,
        previousPlanName: "Vencimento " + previousDay, previousAmount: null,
        newPlanId: member.planId, newPlanName: "Vencimento " + day });
      await tx.barberShop.update({ where: { id: shop.id }, data: { enabledFeatures: writeWorkspace(fresh.enabledFeatures, workspace) } });
      await tx.adminAuditLog.create({ data: { barberShopId: shop.id, adminEmail: viewer.email,
        action: "CLUB_BILLING_DAY_CHANGED", details: { memberId, previousDay, day, previousDue, nextDue: next.toISOString(), reason } } });
    }, { isolationLevel: "Serializable" });
  } catch(error) { console.error("Billing day update failed",error); redirect(`${path}?erro=vencimento`); }
  revalidatePath(`/erp/${encodeURIComponent(tenantCode)}`, "layout");
  redirect(`${path}?ok=vencimento`);
}

export async function addClubMember(formData: FormData) {
  const { tenantCode, viewer, shop } = await moduleContext(formData);
  const path = modulePath(tenantCode, "assinaturas");
  if (!allowed(viewer, OPERATION_ROLES)) redirect(`${path}?erro=permissao`);
  const customerId=value(formData,"customerId",80);
  const workspace=readWorkspace(shop.enabledFeatures);
  const brokenBefore=workspace.clubMembers.some(m=>m.customerId===customerId && !!m.brokenAt);
  const receiptReference=value(formData,"regularizationReference",200);
  const reason=value(formData,"regularizationReason",600);
  if (brokenBefore && (!allowed(viewer,["OWNER"]) || receiptReference.length<5 || reason.length<5))
    redirect(`${path}?erro=regularizacao`);
  const regularization=brokenBefore ? {receiptReference,reason,approvedBy:viewer.email}:undefined;
  try {
    await prisma.$transaction(tx => registerClubMember(tx, shop.id, customerId,
      value(formData, "planId", 80), value(formData, "sellerId", 80), boolValue(formData, "chargeNow"), "STAFF",
      undefined, regularization),
      { isolationLevel: "Serializable" });
  } catch (error) { console.error("Failed to add subscriber", error); redirect(`${path}?erro=assinante`); }
  revalidatePath(`/erp/${encodeURIComponent(tenantCode)}`, "layout");
  redirect(`${path}?ok=assinante`);
}

export async function processClubBilling(formData: FormData) {
  const { tenantCode, viewer, shop } = await moduleContext(formData);
  const path = modulePath(tenantCode, "assinaturas");
  if (!allowed(viewer, ["OWNER"])) redirect(`${path}?erro=permissao`);

  try {
    await prisma.$transaction(async (tx) => {
      const fresh = await tx.barberShop.findUnique({ where: { id: shop.id } });
      if (!fresh) throw new Error("Tenant not found");

      const workspace = cloneWorkspace(readWorkspace(fresh.enabledFeatures));
      const now = new Date();
      const lifecycleChanges = applyClubLifecycle(workspace, now);
      const dueMembers = workspace.clubMembers.filter(
        (member) =>
          member.status === "ACTIVE" &&
          new Date(member.nextBillingAt).getTime() <= now.getTime(),
      );

      if (!dueMembers.length) {
        if (lifecycleChanges) await tx.barberShop.update({ where: { id: shop.id }, data: { enabledFeatures: writeWorkspace(fresh.enabledFeatures, workspace) } });
        return;
      }

      const customerIds = Array.from(new Set(dueMembers.map((member) => member.customerId)));
      const customers = await tx.customer.findMany({
        where: { barberShopId: shop.id, id: { in: customerIds } },
        select: { id: true, name: true },
      });
      const customerById = new Map(customers.map((customer) => [customer.id, customer.name]));

      for (const member of dueMembers) {
        let processed=0;
        while(member.status==="ACTIVE" && new Date(member.nextBillingAt)<=now && processed<12) {
          const currentDue=new Date(member.nextBillingAt);
          const nextDue=nextMonthlyBillingAt(currentDue,member.billingDay??billingDayFromDate(new Date(member.startedAt)));
          if(nextDue.getTime()<=currentDue.getTime()) throw new Error("Vencimento inconsistente");
          const plan=workspace.clubPlans.find(p=>p.id===member.planId && p.active);
          if(!plan || plan.monthlyAmount<=0) break;
          const existing=workspace.clubCharges.find(c=>c.memberId===member.id && c.periodStart===currentDue.toISOString());
          if(!existing) await appendClubCharge(tx,shop.id,workspace,member,plan,
            customerById.get(member.customerId)??"Cliente",currentDue,nextDue);
          member.nextBillingAt=nextDue.toISOString();
          await reconcileClubRuptures(tx,shop.id,workspace,now);
          processed++;
        }
      }

      await tx.barberShop.update({
        where: { id: shop.id },
        data: { enabledFeatures: writeWorkspace(fresh.enabledFeatures, workspace) },
      });
    }, { isolationLevel: "Serializable" });
  } catch (error) {
    console.error("Failed to process club billing", error);
    redirect(`${path}?erro=recorrencia`);
  }

  revalidatePath(`/erp/${encodeURIComponent(tenantCode)}`, "layout");
  revalidatePath(modulePath(tenantCode, "financeiro"));
  redirect(`${path}?ok=recorrencia`);
}

export async function generateClubCharge(formData: FormData) {
  const { tenantCode, viewer, shop } = await moduleContext(formData);
  const path = modulePath(tenantCode, "assinaturas");
  if (!allowed(viewer, ["OWNER"])) redirect(`${path}?erro=permissao`);
  try {
    await prisma.$transaction(async tx => {
      const fresh = await tx.barberShop.findUnique({ where: { id: shop.id } });
      if (!fresh) throw new Error("Barbearia indisponível");
      const workspace = readWorkspace(fresh.enabledFeatures);
      const now = new Date();
      applyClubLifecycle(workspace, now);
      const member = workspace.clubMembers.find(m => m.id === value(formData, "memberId", 80));
      const plan = workspace.clubPlans.find(p => p.id === member?.planId && p.active);
      if (!member || !plan || member.status !== "ACTIVE") throw new Error("Assinatura inválida");
      const customer = await tx.customer.findFirst({ where: { id: member.customerId, barberShopId: shop.id }, select: { name: true } });
      if (!customer) throw new Error("Cliente indisponível");
      if (new Date(member.nextBillingAt).getTime() > now.getTime()) throw new Error("Ciclo ainda não venceu");
      const current = workspace.clubCharges.filter(c => c.memberId === member.id && new Date(c.periodEnd) > now);
      if (current.length) {
        const existing = await tx.financialEntry.findFirst({ where: { barberShopId: shop.id, id: { in: current.map(c => c.entryId) }, status: { in: ["PENDING", "PAID"] } } });
        if (existing) throw new Error("Já existe cobrança para o ciclo atual");
      }
      const next = nextMonthlyBillingAt(new Date(member.nextBillingAt), member.billingDay ?? billingDayFromDate(new Date(member.startedAt)));
      await appendClubCharge(tx, shop.id, workspace, member, plan, customer.name, now, next);
      member.nextBillingAt = next.toISOString();
      await reconcileClubRuptures(tx, shop.id, workspace, now);
      await tx.barberShop.update({ where: { id: shop.id }, data: { enabledFeatures: writeWorkspace(fresh.enabledFeatures, workspace) } });
    }, { isolationLevel: "Serializable" });
  } catch (error) { console.error("Failed to generate club charge", error); redirect(`${path}?erro=cobranca`); }
  revalidatePath(`/erp/${encodeURIComponent(tenantCode)}`, "layout");
  redirect(`${path}?ok=cobranca`);
}

export async function saveCampaign(formData: FormData) {
  const { tenantCode, viewer, shop } = await moduleContext(formData);
  const path = modulePath(tenantCode, "gromma-ia");
  if (viewer.type !== "ADMIN" && !hasStaffPermission(viewer.role, readWorkspace(shop.enabledFeatures).rolePermissions, "MANAGE_CAMPAIGNS")) redirect(`${path}?erro=permissao`);

  const title = value(formData, "title", 100);
  const message = value(formData, "message", 1200);
  const requestedAudience = audienceRule(value(formData, "audience", 30));
  const groupId = value(formData, "groupId", 100);

  if (title.length < 2 || message.length < 2) redirect(`${path}?erro=campanha`);

  try {
    await persistWorkspace(shop, (workspace) => {
      const group = groupId
        ? workspace.customerGroups.find((item) => item.id === groupId && item.active)
        : null;
      workspace.campaigns.unshift({
        id: workspaceId("campaign"),
        kind: "MESSAGE",
        title,
        audience: group?.rule ?? requestedAudience,
        groupId: group?.id,
        message,
        active: true,
        createdAt: new Date().toISOString(),
      });
    });
  } catch (error) {
    console.error("Failed to save campaign", error);
    redirect(`${path}?erro=banco`);
  }

  revalidatePath(path);
  redirect(`${path}?ok=campanha`);
}

export async function saveCustomerGroup(formData: FormData) {
  const { tenantCode, viewer, shop } = await moduleContext(formData);
  const path = modulePath(tenantCode, "promocoes");
  if (!allowed(viewer, MANAGEMENT_ROLES)) redirect(`${path}?erro=permissao`);

  const name = value(formData, "name", 100);
  const rule = audienceRule(value(formData, "rule", 30));
  if (name.length < 2) redirect(`${path}?erro=grupo`);

  try {
    await persistWorkspace(shop, (workspace) => {
      workspace.customerGroups.unshift({
        id: workspaceId("group"),
        name,
        rule,
        active: true,
        createdAt: new Date().toISOString(),
      });
    });
  } catch (error) {
    console.error("Failed to save customer group", error);
    redirect(`${path}?erro=banco`);
  }

  revalidatePath(path);
  redirect(`${path}?ok=grupo`);
}

type CouponFormFields={
 kind:"FIXED"|"PERCENT";amount:number;audience:"ALL"|"CLUB"|"NON_CLUB";
 expiresAt:string;maxUses?:number;maxUsesPerCustomer?:number;
 minOrderCents:number;appliesTo:"SERVICES"|"PRODUCTS"|"BOTH";
};
function couponFormFields(form:FormData):CouponFormFields|null{
 const kind=value(form,"kind",20)==="FIXED"?"FIXED":"PERCENT";
 const amount=numberValue(form,"value",NaN);
 const audience=value(form,"audience",20);
 const expiresAt=value(form,"expiresAt",20);
 const scope=value(form,"appliesTo",16)||"BOTH";
 const date=/^\d{4}-\d{2}-\d{2}$/.test(expiresAt)?new Date(expiresAt+"T12:00:00.000Z"):null;
 const today=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
 const rawMax=value(form,"maxUses",10),rawMaxPer=value(form,"maxUsesPerCustomer",10);
 const maxUses=rawMax?Number(rawMax):undefined,maxUsesPerCustomer=rawMaxPer?Number(rawMaxPer):undefined;
 const minimum=value(form,"minOrder",20);
 const minAmount=minimum?Number(minimum.replace(",",".")):0;
 if(!["ALL","CLUB","NON_CLUB"].includes(audience)||!["SERVICES","PRODUCTS","BOTH"].includes(scope)||
  !Number.isFinite(amount)||amount<=0||amount>(kind==="PERCENT"?100:1000000)||
  !date||!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==expiresAt||expiresAt<today||
  (maxUses!==undefined&&(!Number.isSafeInteger(maxUses)||maxUses<1||maxUses>1000000))||
  (maxUsesPerCustomer!==undefined&&(!Number.isSafeInteger(maxUsesPerCustomer)||maxUsesPerCustomer<1||maxUsesPerCustomer>100000))||
  !Number.isFinite(minAmount)||minAmount<0||minAmount>1000000||
  !/^\d{0,7}([.,]\d{1,2})?$/.test(minimum||"0"))return null;
 return {
  kind,amount,audience:audience as CouponFormFields["audience"],expiresAt,
  appliesTo:scope as CouponFormFields["appliesTo"],maxUses,maxUsesPerCustomer,
  minOrderCents:Math.round(minAmount*100),
 };
}

export async function saveCoupon(formData: FormData) {
  const { tenantCode, viewer, shop } = await moduleContext(formData);
  const path = modulePath(tenantCode, "marketing-cupons");
  if (!allowed(viewer, ["OWNER"])) redirect(path + "?erro=permissao");
  const code=value(formData,"code",40).toUpperCase();
  const fields=couponFormFields(formData);
  if(!fields||! /^[A-Z0-9_-]{3,40}$/.test(code))redirect(path+"?erro=cupom");
  try{
   await persistWorkspace(shop,workspace=>{
    // Não reutilizar códigos: preserva atribuição dos históricos de pagamento antigos.
    if(workspace.coupons.some(c=>c.code===code)||workspace.coupons.length>=500)
      throw new Error("Código existente ou limite de cupons atingido");
    workspace.coupons.unshift({
     id:workspaceId("coupon"),code,kind:fields.kind,value:fields.amount,
     audience:fields.audience,expiresAt:fields.expiresAt,active:true,paused:false,
     maxUses:fields.maxUses,maxUsesPerCustomer:fields.maxUsesPerCustomer,
     minOrderCents:fields.minOrderCents,appliesTo:fields.appliesTo,
     createdAt:new Date().toISOString(),
    });
   },{action:"FINANCIAL_COUPON_CREATED",actor:viewer.email,details:{code,audience:fields.audience}});
  }catch(error){
   console.error("Failed to save coupon",error);redirect(path+"?erro=cupom");
  }
  revalidatePath(path);
  redirect(path+"?ok=cupom");
}
export async function updateCoupon(formData:FormData){
 const {tenantCode,viewer,shop}=await moduleContext(formData);
 const path=modulePath(tenantCode,"marketing-cupons");
 if(!allowed(viewer,["OWNER"]))redirect(path+"?erro=permissao");
 const couponId=value(formData,"couponId",100),fields=couponFormFields(formData);
 if(!couponId||!fields)redirect(path+"?erro=cupom");
 try{
  await persistWorkspace(shop,workspace=>{
   const coupon=workspace.coupons.find(c=>c.id===couponId&&c.active);
   if(!coupon)throw new Error("Cupom não encontrado");
   Object.assign(coupon,{
    kind:fields.kind,value:fields.amount,audience:fields.audience,
    expiresAt:fields.expiresAt,maxUses:fields.maxUses,
    maxUsesPerCustomer:fields.maxUsesPerCustomer,minOrderCents:fields.minOrderCents,
    appliesTo:fields.appliesTo,
   });
  },{action:"FINANCIAL_COUPON_UPDATED",actor:viewer.email,details:{couponId}});
 }catch(error){console.error("Failed to edit coupon",error);redirect(path+"?erro=cupom");}
 revalidatePath(path);redirect(path+"?ok=cupom-atualizado");
}
export async function toggleCouponPause(formData:FormData){
 const {tenantCode,viewer,shop}=await moduleContext(formData);
 const path=modulePath(tenantCode,"marketing-cupons");
 if(!allowed(viewer,["OWNER"]))redirect(path+"?erro=permissao");
 const id=value(formData,"couponId",100);
 if(!id)redirect(path+"?erro=cupom");
 try{
  await persistWorkspace(shop,workspace=>{
   const coupon=workspace.coupons.find(c=>c.id===id&&c.active);
   if(!coupon)throw new Error("Cupom não encontrado");
   coupon.paused=!coupon.paused;
  },{action:"FINANCIAL_COUPON_PAUSE_TOGGLED",actor:viewer.email,details:{couponId:id}});
 }catch(error){console.error("Failed to change coupon status",error);redirect(path+"?erro=cupom");}
 revalidatePath(path);redirect(path+"?ok=cupom-status");
}

/** Revoga o cupom para novas comandas preservando histórico de pagamentos. */
export async function deleteCoupon(formData: FormData) {
  const { tenantCode, viewer, shop } = await moduleContext(formData);
  const path = modulePath(tenantCode, "marketing-cupons");
  if (!allowed(viewer, ["OWNER"])) redirect(path + "?erro=permissao");
  const couponId = value(formData, "couponId", 100);
  if (!couponId) redirect(path + "?erro=cupom");
  try {
    await persistWorkspace(shop, workspace => {
      const coupon = workspace.coupons.find(item => item.id === couponId && item.active);
      if (!coupon) throw new Error("Cupom inexistente ou já removido");
      coupon.active = false;
    }, {action:"FINANCIAL_COUPON_DEACTIVATED",actor:viewer.email,details:{couponId}});
  } catch (error) {
    console.error("Failed to deactivate coupon",error);
    redirect(path + "?erro=cupom");
  }
  revalidatePath(path);
  redirect(path + "?ok=cupom-excluido");
}

export async function savePromotion(formData: FormData) {
  const { tenantCode, viewer, shop } = await moduleContext(formData);
  const path = modulePath(tenantCode, "promocoes");
  if (viewer.type !== "ADMIN" && !hasStaffPermission(viewer.role, readWorkspace(shop.enabledFeatures).rolePermissions, "MANAGE_CAMPAIGNS")) redirect(`${path}?erro=permissao`);

  const title = value(formData, "title", 100);
  const message = value(formData, "message", 1200);
  const requestedAudience = audienceRule(value(formData, "audience", 30));
  const groupId = value(formData, "groupId", 100);

  if (title.length < 2 || message.length < 2) redirect(`${path}?erro=promocao`);

  try {
    await persistWorkspace(shop, (workspace) => {
      const group = groupId
        ? workspace.customerGroups.find((item) => item.id === groupId && item.active)
        : null;
      workspace.campaigns.unshift({
        id: workspaceId("promotion"),
        kind: "PROMOTION",
        title,
        audience: group?.rule ?? requestedAudience,
        groupId: group?.id,
        message,
        active: true,
        createdAt: new Date().toISOString(),
      });
    });
  } catch (error) {
    console.error("Failed to save promotion", error);
    redirect(`${path}?erro=banco`);
  }

  revalidatePath(path);
  redirect(`${path}?ok=promocao`);
}

export async function saveDocument(formData: FormData) {
  const { tenantCode, viewer, shop } = await moduleContext(formData);
  const path = modulePath(tenantCode, "documentos");
  if (!allowed(viewer, MANAGEMENT_ROLES)) redirect(`${path}?erro=permissao`);

  const title = value(formData, "title", 140);
  const url = value(formData, "url", 800);
  const reference = value(formData, "reference", 140) || null;
  const rawCategory = value(formData, "category", 30);
  const category = ["CUSTOMER", "PROFESSIONAL", "UNIT", "GENERAL"].includes(rawCategory)
    ? rawCategory as "CUSTOMER" | "PROFESSIONAL" | "UNIT" | "GENERAL"
    : "GENERAL";

  if (title.length < 2 || !/^https?:\/\//i.test(url)) redirect(`${path}?erro=documento`);

  try {
    await persistWorkspace(shop, (workspace) => {
      workspace.documents.unshift({
        id: workspaceId("doc"),
        category,
        title,
        url,
        reference,
        createdAt: new Date().toISOString(),
      });
    });
  } catch (error) {
    console.error("Failed to save document", error);
    redirect(`${path}?erro=banco`);
  }

  revalidatePath(path);
  redirect(`${path}?ok=documento`);
}

export async function saveReview(formData: FormData) {
  const { tenantCode, viewer, shop } = await moduleContext(formData);
  const path = modulePath(tenantCode, "avaliacoes");
  if (!allowed(viewer, OPERATION_ROLES)) redirect(`${path}?erro=permissao`);

  const customerName = value(formData, "customerName", 120);
  const professionalName = value(formData, "professionalName", 120);
  const score = Math.round(numberValue(formData, "score"));
  const comment = value(formData, "comment", 700);

  if (score < 1 || score > 5) redirect(`${path}?erro=avaliacao`);

  try {
    await persistWorkspace(shop, (workspace) => {
      workspace.reviews.unshift({
        id: workspaceId("review"),
        customerName: customerName || "Cliente",
        professionalName,
        score,
        comment,
        createdAt: new Date().toISOString(),
      });
    });
  } catch (error) {
    console.error("Failed to save review", error);
    redirect(`${path}?erro=banco`);
  }

  revalidatePath(path);
  redirect(`${path}?ok=avaliacao`);
}

export async function saveTrainingItem(formData: FormData) {
  const { tenantCode, viewer, shop } = await moduleContext(formData);
  const path = modulePath(tenantCode, "treinamentos");
  if (!allowed(viewer, MANAGEMENT_ROLES)) redirect(`${path}?erro=permissao`);

  const title = value(formData, "title", 140);
  const url = value(formData, "url", 800);
  const description = value(formData, "description", 500);
  const rawKind = value(formData, "kind", 20);
  const kind = ["VIDEO", "COURSE", "MEDIA"].includes(rawKind)
    ? rawKind as "VIDEO" | "COURSE" | "MEDIA"
    : "VIDEO";

  if (title.length < 2 || !/^https?:\/\//i.test(url)) redirect(`${path}?erro=conteudo`);

  try {
    await persistWorkspace(shop, (workspace) => {
      workspace.training.unshift({
        id: workspaceId("training"),
        kind,
        title,
        url,
        description,
        active: true,
        createdAt: new Date().toISOString(),
      });
    });
  } catch (error) {
    console.error("Failed to save training item", error);
    redirect(`${path}?erro=banco`);
  }

  revalidatePath(path);
  redirect(`${path}?ok=conteudo`);
}

export async function saveSubscriptionCommissionTiers(formData: FormData) {
  const { tenantCode, viewer, shop } = await moduleContext(formData);
  const path = modulePath(tenantCode, "equipe");
  if (!allowed(viewer, ["OWNER"])) redirect(`${path}?erro=permissao`);
  const userId = value(formData,"userId",80);
  const actor = await prisma.shopUser.findFirst({where:{id:userId,barberShopId:shop.id,active:true},
    select:{id:true}});
  if (!actor) redirect(`${path}?erro=metas`);
  const mins = formData.getAll("tierMin"), maxs = formData.getAll("tierMax"), percents = formData.getAll("tierPercent");
  const tiers: {min:number;max:number|null;percent:number}[] = [];
  if (mins.length !== maxs.length || mins.length !== percents.length || mins.length > 8)
    redirect(`${path}?erro=metas`);
  for (let i=0; i<mins.length; i++) {
    const minText=String(mins[i]).trim(), maxText=String(maxs[i]).trim(), percentText=String(percents[i]).trim();
    if (!minText && !maxText && !percentText) continue;
    const min=Number(minText.replace(",",".")), max=maxText?Number(maxText.replace(",",".")):null;
    const percent=Number(percentText.replace(",","."));
    if (!minText || !percentText || !Number.isFinite(min)||min<0||min>1e8 ||
        (max!==null&&(!Number.isFinite(max)||max<=min||max>1e8))||
        !Number.isFinite(percent)||percent<0||percent>100) redirect(`${path}?erro=metas`);
    tiers.push({min,max,percent});
  }
  tiers.sort((a,b)=>a.min-b.min);
  if (tiers.some((tier,i)=>i>0 && (tiers[i-1].max===null || tier.min<tiers[i-1].max!)))
    redirect(`${path}?erro=metas`);
  const reason=value(formData,"reason",600);
  if (reason.length<5) redirect(`${path}?erro=metas`);
  try {
    await prisma.$transaction(async tx => {
      const fresh=await tx.barberShop.findUniqueOrThrow({where:{id:shop.id}});
      const workspace=readWorkspace(fresh.enabledFeatures);
      const previous=workspace.subscriptionCommissionTiers[userId]??[];
      workspace.subscriptionCommissionTiers[userId]=tiers;
      await tx.barberShop.update({where:{id:shop.id},data:{enabledFeatures:writeWorkspace(fresh.enabledFeatures,workspace)}});
      await tx.adminAuditLog.create({data:{barberShopId:shop.id,action:"SUBSCRIPTION_COMMISSION_TIERS_UPDATED",
        adminEmail:viewer.email,details:{userId,previous,tiers,reason}}});
    },{isolationLevel:"Serializable"});
  } catch(error){console.error("Could not save commission tiers",error);redirect(`${path}?erro=metas`);}
  revalidatePath(path);
  redirect(`${path}?ok=metas`);
}

/** Não existe campo editável de total recebido. Apenas percentuais de uma regra auditada. */
export async function saveSubscriptionPotRate(formData: FormData) {
  const { tenantCode, viewer, shop } = await moduleContext(formData);
  const path = modulePath(tenantCode,"comissoes");
  if (!allowed(viewer, ["OWNER"])) redirect(`${path}?erro=permissao`);
  const percent = Number(value(formData,"potPercent",15).replace(",","."));
  const reason = value(formData,"reason",600);
  if (!Number.isFinite(percent) || percent<0 || percent>100 || reason.length<5)
    redirect(`${path}?erro=pote`);
  const details: Record<string,unknown> = {newPercent:percent,reason};
  try {
    await persistWorkspace(shop, workspace => {
      details.previousPercent=workspace.subscriptionPot.percent;
      workspace.subscriptionPot.percent=percent;
    },{action:"SUBSCRIPTION_POT_RATE_UPDATED",actor:viewer.email,details});
  } catch(error) { console.error("Subscription pot rate update failed",error);redirect(`${path}?erro=pote`); }
  revalidatePath(`/erp/${encodeURIComponent(tenantCode)}`,"layout");
  redirect(`${path}?ok=pote`);
}

// A distribuição do pote não tem mais endpoint para informar percentuais individuais.
// Os valores antigos permanecem apenas no histórico do workspace.
export async function saveProfessionalCommissionRates(formData: FormData) {
  const { tenantCode, viewer, shop } = await moduleContext(formData);
  const path = modulePath(tenantCode, "equipe");
  if (!allowed(viewer, ["OWNER"])) redirect(`${path}?erro=permissao`);
  const userId = value(formData, "userId", 80);
  const subscriptionPercent = numberValue(formData, "subscriptionPercent");
  const productPercent = numberValue(formData, "productPercent", 30);
  const professional = await prisma.shopUser.findFirst({ where: { id: userId, barberShopId: shop.id, active: true }, select: { id: true } });
  if (!professional || [subscriptionPercent, productPercent].some(n => !Number.isFinite(n) || n < 0 || n > 100)) redirect(`${path}?erro=comissao`);
  try {
    await persistWorkspace(shop, workspace => { workspace.professionalExtraRates[userId] = { subscriptionPercent, productPercent }; });
  } catch (error) { console.error("Failed to save professional commission rates", error); redirect(`${path}?erro=banco`); }
  revalidatePath(path);
  redirect(`${path}?ok=comissao`);
}

export async function payCommission(formData: FormData) {
  if (process.env.COMMISSION_PAYMENTS_ENABLED !== "true") throw new Error("Commission payments disabled until database migration is verified");
  const { tenantCode, viewer, shop } = await moduleContext(formData);
  const path = modulePath(tenantCode, "comissoes");
  if (!allowed(viewer, ["OWNER"])) redirect(`${path}?erro=permissao`);
  if (readWorkspace(shop.enabledFeatures).subscriptionPot.percent > 0) redirect(`${path}?erro=pote-pagamento`);
  const userId = value(formData, "userId", 80);
  const from = value(formData, "periodStart", 10);
  const to = value(formData, "periodEnd", 10);
  const paymentMethod = value(formData, "paymentMethod", 40);
  if (!isAgendaDate(from) || !isAgendaDate(to) || from > to || !["PIX", "DINHEIRO", "TRANSFERENCIA", "CREDITO", "DEBITO", "OUTRO"].includes(paymentMethod)) redirect(`${path}?erro=periodo`);
  const start = new Date(`${from}T00:00:00-03:00`);
  const endExclusive = new Date(new Date(`${to}T00:00:00-03:00`).getTime() + 86400000);
  const periodStart = new Date(`${from}T00:00:00.000Z`);
  const periodEnd = new Date(`${to}T00:00:00.000Z`);
  const professional = await prisma.shopUser.findFirst({ where: { id: userId, barberShopId: shop.id, active: true, role: { in: ["OWNER", "MANAGER", "BARBER"] } }, select: { id: true } });
  if (!professional) redirect(`${path}?erro=profissional`);
  try {
    await prisma.$transaction(async tx => {
      const previous = await tx.commissionPayment.findFirst({ where: { barberShopId: shop.id, userId, periodStart: { lte: periodEnd }, periodEnd: { gte: periodStart } } });
      if (previous) throw new Error("PERIOD_ALREADY_PAID");
      const fresh = await tx.barberShop.findUniqueOrThrow({ where: { id: shop.id }, select: { enabledFeatures: true } });
      const workspace = readWorkspace(fresh.enabledFeatures);
      const percent = workspace.commissionRules.find(rule => rule.userId === userId)?.percent ?? workspace.settings.defaultCommissionPercent;
      const result = await calculateCommission(tx, shop.id, userId, start, endExclusive, workspace.settings.defaultCommissionPercent, percent, workspace.serviceCommissionOverrides, workspace.deductions, { workspace });
      if (result.net.lte(0) || !result.lines.length) throw new Error("NO_PAYABLE_COMMISSION");
      await tx.commissionPayment.create({ data: {
        barberShopId: shop.id, userId, periodStart, periodEnd, gross: result.gross, deductions: result.deductions, net: result.net,
        breakdown: JSON.parse(JSON.stringify({ lines: result.lines, calculatedAt: new Date().toISOString() })),
        paymentMethod, paidAt: new Date(), paidBy: viewer.type === "ADMIN" ? "ADMIN" : viewer.email,
      } });
    }, { isolationLevel: "Serializable", maxWait: 10000, timeout: 30000 });
  } catch (error) {
    console.error("Commission payment rejected", error);
    redirect(`${path}?erro=pagamento`);
  }
  revalidatePath(path);
  revalidatePath(modulePath(tenantCode, "relatorios"));
  redirect(`${path}?ok=pagamento`);
}

export async function saveServiceCommissionOverride(formData: FormData) {
  const { tenantCode, viewer, shop } = await moduleContext(formData);
  const path = modulePath(tenantCode, "servicos");
  if (!allowed(viewer, ["OWNER"])) redirect(`${path}?erro=permissao`);
  const serviceId = value(formData, "serviceId", 80);
  const raw = value(formData, "percent", 40);
  const percent = raw === "" ? null : Number(raw.replace(",", "."));
  const service = await prisma.service.findFirst({ where: { id: serviceId, barberShopId: shop.id }, select: { id: true } });
  if (!service || (percent !== null && (!Number.isFinite(percent) || percent < 0 || percent > 100))) redirect(`${path}?erro=comissao`);
  try {
    await persistWorkspace(shop, workspace => {
      const configured = workspace as typeof workspace & { serviceCommissionOverrides?: Record<string, number> };
      const overrides = { ...(configured.serviceCommissionOverrides ?? {}) };
      if (percent === null) delete overrides[service.id];
      else overrides[service.id] = percent;
      configured.serviceCommissionOverrides = overrides;
    });
  } catch (error) {
    console.error("Failed to update service commission", error);
    redirect(`${path}?erro=banco`);
  }
  revalidatePath(path);
  revalidatePath(modulePath(tenantCode, "comissoes"));
  redirect(`${path}?ok=comissao`);
}

export async function saveCommissionRule(formData: FormData) {
  const { tenantCode, viewer, shop } = await moduleContext(formData);
  const path = modulePath(tenantCode, "comissoes");
  if (!allowed(viewer, ["OWNER"])) redirect(`${path}?erro=permissao`);

  const userId = value(formData, "userId", 80);
  const percent = numberValue(formData, "percent");

  const user = await prisma.shopUser.findFirst({
    where: { id: userId, barberShopId: shop.id, active: true },
    select: { id: true },
  });
  if (!user || percent < 0 || percent > 100) redirect(`${path}?erro=comissao`);

  try {
    await persistWorkspace(shop, (workspace) => {
      const existing = workspace.commissionRules.find((item) => item.userId === user.id);
      if (existing) existing.percent = percent;
      else workspace.commissionRules.push({ userId: user.id, percent });
    });
  } catch (error) {
    console.error("Failed to save commission", error);
    redirect(`${path}?erro=banco`);
  }

  revalidatePath(path);
  redirect(`${path}?ok=comissao`);
}

export async function addDeduction(formData: FormData) {
  const { tenantCode, viewer, shop } = await moduleContext(formData);
  const path = modulePath(tenantCode, "comissoes");
  if (!allowed(viewer, ["OWNER"])) redirect(`${path}?erro=permissao`);

  const userId = value(formData, "userId", 80);
  const description = value(formData, "description", 180);
  const amount = numberValue(formData, "amount");

  const user = await prisma.shopUser.findFirst({
    where: { id: userId, barberShopId: shop.id, active: true },
    select: { id: true },
  });
  if (!user || description.length < 2 || amount <= 0) redirect(`${path}?erro=deducao`);

  try {
    await persistWorkspace(shop, (workspace) => {
      workspace.deductions.unshift({
        id: workspaceId("deduction"),
        userId: user.id,
        description,
        amount,
        createdAt: new Date().toISOString(),
      });
    });
  } catch (error) {
    console.error("Failed to save deduction", error);
    redirect(`${path}?erro=banco`);
  }

  revalidatePath(path);
  redirect(`${path}?ok=deducao`);
}

export async function saveOperationalSettings(formData: FormData) {
  const { tenantCode, viewer, shop } = await moduleContext(formData);
  const path = modulePath(tenantCode, "configuracoes");
  if (!allowed(viewer, MANAGEMENT_ROLES)) redirect(`${path}?erro=permissao`);

  const openHour = Math.max(0, Math.min(23, Math.round(numberValue(formData, "openHour", 8))));
  const closeHour = Math.max(openHour + 1, Math.min(24, Math.round(numberValue(formData, "closeHour", 20))));
  const slotMinutesRaw = numberValue(formData, "slotMinutes", 30);
  if (!Number.isSafeInteger(slotMinutesRaw) || slotMinutesRaw < 5 ||
      slotMinutesRaw > 120 || slotMinutesRaw % 5 !== 0) {
    redirect(`${path}?erro=intervalo`);
  }
  const amenitiesSelected = formData.getAll("amenity").map(String);
  const allowedAmenities = ["Wi-Fi","Café","Estacionamento","Acessibilidade PCD"];
  if(amenitiesSelected.some(item=>!allowedAmenities.includes(item)))
    redirect(`${path}?erro=comodidades`);

  try {
    await persistWorkspace(shop, (workspace) => {
      // Campos retirados da interface permanecem intactos, sem zerar comissão,
      // WhatsApp ou referência fiscal de outras operações existentes.
      const extras=workspace.settings.amenities.split(",").map(value=>value.trim())
        .filter(value=>value&&!allowedAmenities.includes(value));
      workspace.settings = {
        ...workspace.settings,
        openHour,
        closeHour,
        slotMinutes:slotMinutesRaw,
        rotationEnabled: boolValue(formData, "rotationEnabled"),
        autoConfirm: boolValue(formData, "autoConfirm"),
        amenities:[...new Set([...amenitiesSelected,...extras])].join(", "),
      };
    },{action:"OPERATIONAL_SETTINGS_UPDATED",actor:viewer.email,
      details:{openHour,closeHour,slotMinutes:slotMinutesRaw,amenities:amenitiesSelected}});
  } catch (error) {
    console.error("Failed to save operational settings", error);
    redirect(`${path}?erro=banco`);
  }

  revalidatePath(path);
  revalidatePath(modulePath(tenantCode, "agenda"));
  redirect(`${path}?ok=configuracoes`);
}

/** Pedido autenticado de regularização: não equivale a pagamento nem gera fatura fictícia. */
export async function requestBillingRegularization(formData:FormData){
  const {tenantCode,viewer,shop}=await moduleContext(formData);
  const path=modulePath(tenantCode,"fatura");
  if(isPendingGrommaContract(shop.enabledFeatures)) redirect(path);
  if(!allowed(viewer,["OWNER"]))redirect(`${path}?erro=permissao`);
  const month=value(formData,"month",7);
  if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))
    redirect(`${path}?erro=competencia`);
  const first=new Date(month+"-01T12:00:00Z");
  const now=new Date();
  const monthsBehind=(now.getUTCFullYear()-first.getUTCFullYear())*12+
    (now.getUTCMonth()-first.getUTCMonth());
  if(Number.isNaN(first.getTime())||monthsBehind<0||monthsBehind>24)
    redirect(`${path}?erro=competencia`);
  try{
    await persistWorkspace(shop,workspace=>{
      if(workspace.billingRegularizationRequests.some(item=>item.month===month))
        throw new Error("Já solicitado");
      workspace.billingRegularizationRequests.push({
        month,requestedAt:now.toISOString(),requesterEmail:viewer.email,
      });
    },{action:"BILLING_REGULARIZATION_REQUESTED",actor:viewer.email,
      details:{month,requestType:"SUPPORT_REVIEW_NOT_PAYMENT"}});
  }catch(error){
    console.error("Billing regularization request failed",error);
    redirect(`${path}?erro=solicitacao`);
  }
  revalidatePath(path);
  redirect(`${path}?ok=solicitacao`);
}

export async function updateClubMemberStatus(formData: FormData) {
  const { tenantCode, viewer, shop } = await moduleContext(formData);
  const path = modulePath(tenantCode, "assinaturas");
  if (!allowed(viewer, ["OWNER"])) redirect(`${path}?erro=permissao`);
  const memberId = value(formData, "memberId", 80);
  const action = value(formData, "action", 20);
  const reason = value(formData, "reason", 600);
  const status = action === "pause" ? "PAUSED" : action === "activate" ? "ACTIVE" : null;
  if (!memberId || !["pause", "activate", "cancel"].includes(action) || reason.length < 5)
    redirect(`${path}?erro=motivo`);
  const auditDetails: Record<string, unknown> = { memberId, requestedAction: action, reason };
  try {
    await persistWorkspace(shop, workspace => {
      const member = workspace.clubMembers.find(item => item.id === memberId);
      if (!member || member.status === "CANCELED") throw new Error("Assinatura inválida");
      auditDetails.previousStatus = member.status;
      auditDetails.planId = member.planId;
      if (action === "cancel") {
        if (member.cancelEffectiveAt) throw new Error("Cancelamento já programado");
        const now = new Date();
        const due = new Date(member.nextBillingAt);
        const effectiveAt = Number.isFinite(due.getTime()) && due > now ? due : now;
        const plan = workspace.clubPlans.find(p => p.id === member.planId);
        member.cancelRequestedAt = now.toISOString();
        member.cancelEffectiveAt = effectiveAt.toISOString();
        auditDetails.effectiveAt = effectiveAt.toISOString();
        workspace.clubEvents.push({ id: workspaceId("cancel"), memberId: member.id, customerId: member.customerId,
          at: now.toISOString(), effectiveAt: effectiveAt.toISOString(),
          status: effectiveAt <= now ? "APPLIED" : "SCHEDULED",
          actor: viewer.email, reason, kind: "CANCEL", previousPlanId: member.planId,
          previousPlanName: plan?.name ?? "Plano indisponível", previousAmount: plan?.monthlyAmount ?? null });
        if (effectiveAt <= now) { member.status = "CANCELED"; member.canceledAt = effectiveAt.toISOString(); }
      } else if (status && member.status !== status) {
        member.status = status;
      }
      auditDetails.newStatus = member.status;
    }, {action:"CLUB_STATUS_CHANGE_REQUESTED", actor:viewer.email, details:auditDetails});
  } catch (error) { console.error("Failed to update club member status", error); redirect(`${path}?erro=assinante-status`); }
  revalidatePath(`/erp/${encodeURIComponent(tenantCode)}`, "layout");
  redirect(`${path}?ok=assinante-status`);
}

export async function resolveWaitlist(formData: FormData) {
  const { tenantCode, viewer, shop } = await moduleContext(formData);
  const path = modulePath(tenantCode, "agenda");
  if (!allowed(viewer, OPERATION_ROLES)) redirect(agendaReturnHref(tenantCode, formData, { erro: "permissao" }));

  const waitlistId = value(formData, "waitlistId", 100);
  if (!waitlistId) redirect(agendaReturnHref(tenantCode, formData, { erro: "fila" }));

  try {
    await persistWorkspace(shop, (workspace) => {
      workspace.waitlist = workspace.waitlist.filter((item) => item.id !== waitlistId);
    });
  } catch (error) {
    console.error("Failed to resolve waitlist item", error);
    redirect(agendaReturnHref(tenantCode, formData, { erro: "fila" }));
  }

  revalidatePath(path);
  redirect(agendaReturnHref(tenantCode, formData, { ok: "fila-resolvida" }));
}

export async function addWaitlist(formData: FormData) {
  const { tenantCode, viewer, shop } = await moduleContext(formData);
  const path = modulePath(tenantCode, "agenda");
  if (!allowed(viewer, OPERATION_ROLES)) redirect(agendaReturnHref(tenantCode, formData, { erro: "permissao" }));

  const customerName = value(formData, "customerName", 120);
  const phone = value(formData, "phone", 40);
  const serviceId = value(formData, "serviceId", 80) || null;
  const requestedDate = value(formData, "requestedDate", 20);
  const barberId = value(formData, "barberId", 80) || null;
  const unitId = value(formData, "unitId", 80) || null;
  const notes = value(formData, "notes", 300);

  if (customerName.length < 2 || !isAgendaDate(requestedDate) || !unitId) redirect(agendaReturnHref(tenantCode, formData, { erro: "fila" }));

  const [unit, barber] = await Promise.all([
    prisma.barberShopUnit.findFirst({ where: { id: unitId!, barberShopId: shop.id, active: true }, select: { id: true } }),
    barberId ? prisma.shopUser.findFirst({ where: { id: barberId, barberShopId: shop.id, active: true, role: { in: ["OWNER", "MANAGER", "BARBER"] }, OR: [{ unitId: null }, { unitId }] }, select: { id: true } }) : Promise.resolve(null),
  ]);
  if (!unit || (barberId && !barber)) redirect(agendaReturnHref(tenantCode, formData, { erro: "fila" }));

  if (serviceId) {
    const service = await prisma.service.findFirst({
      where: { id: serviceId, barberShopId: shop.id, active: true },
      select: { id: true },
    });
    if (!service) redirect(agendaReturnHref(tenantCode, formData, { erro: "fila" }));
  }

  try {
    await persistWorkspace(shop, (workspace) => {
      workspace.waitlist.unshift({
        id: workspaceId("wait"),
        customerName,
        phone,
        serviceId,
        requestedDate,
        barberId,
        unitId,
        notes,
        createdAt: new Date().toISOString(),
      });
    });
  } catch (error) {
    console.error("Failed to add waitlist", error);
    redirect(agendaReturnHref(tenantCode, formData, { erro: "banco" }));
  }

  revalidatePath(path);
  redirect(agendaReturnHref(tenantCode, formData, { ok: "fila" }));
}
