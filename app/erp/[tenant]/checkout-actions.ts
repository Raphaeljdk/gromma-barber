"use server";
import { requestKey } from "@/lib/totem-items";
import { prisma } from "@/lib/prisma";
import { requireTenantAccess } from "@/lib/tenant-auth";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { readWorkspace, writeWorkspace, workspaceId, type ErpWorkspace } from "@/lib/erp-workspace";
import { cents, paymentAmounts, PAYMENT_METHODS, PAYMENT_LABELS, validatePayments, sessionTotals, calculateCheckoutPricing, parseAppliedItemDiscounts, servicesFromCommandLines, canReopenCommand, type CheckoutDiscountInput } from "@/lib/checkout";
import {receivingAccount} from "@/lib/internal-bank-ledger";
import { unitPolicy } from "@/lib/unit-operations-policy";
import { estimatePaymentFees } from "@/lib/management-finance-model";
import { hasAgendaBlock, withinUnitHours } from "@/lib/agenda-availability";
import { hasProfessionalPermission } from "@/lib/professional-profile";
import {awardPaidServices,rewardReferral,undoCheckoutRewards} from "@/lib/loyalty";
import {couponPayments} from "@/lib/coupon-analytics";
import type { Prisma } from "@prisma/client";

const value = (f: FormData, key: string) => String(f.get(key) ?? "").trim().slice(0, 200);
class OperationError extends Error {}
async function run(form: FormData, module: "caixa" | "comandas", operation: (tx: Prisma.TransactionClient, shopId: string, actor: string) => Promise<void>) {
  const tenant = value(form, "tenantCode").toUpperCase();
  const viewer = await requireTenantAccess(tenant);
  const path = `/erp/${encodeURIComponent(tenant)}/${module}`;
  if (viewer.type !== "ADMIN" && !["OWNER", "MANAGER", "RECEPTIONIST", "BARBER", ...(module === "caixa" ? ["ACCOUNTANT"] : [])].includes(viewer.role)) redirect(`${path}?erro=permissao`);
  let error = "";
  try {
    await prisma.$transaction(async tx => {
      const shop = await tx.barberShop.findUnique({ where: { tenantCode: tenant } });
      if (!shop || shop.status !== "APPROVED" || !shop.accessReleased || (viewer.type === "TENANT" && viewer.barberShopId !== shop.id)) throw new OperationError("Acesso indisponível.");
      await operation(tx, shop.id, viewer.type === "ADMIN" ? "Administrador" : viewer.userId);
    }, { isolationLevel: "Serializable" });
  } catch (e) {
    error = e instanceof OperationError ? e.message : "Não foi possível salvar. Atualize a página e confira os valores, o estoque e se a comanda e o caixa continuam abertos.";
    if (!(e instanceof OperationError)) console.error("Checkout operation failed", e);
  }
  revalidatePath(`/erp/${encodeURIComponent(tenant)}`, "layout");
  if (module === "comandas" && value(form, "professionalReturn") === "1") {
    redirect(`/erp/${encodeURIComponent(tenant)}/profissional?${error ? "checkoutError="+encodeURIComponent(error) : "checkoutOk=1"}`);
  }
  const command = module === "comandas" ? `&commandId=${encodeURIComponent(value(form, "commandId"))}` : "";
  if (module === "comandas" && value(form, "agendaReturn") === "1") {
    const appointment = encodeURIComponent(value(form, "appointmentId"));
    const agendaDate = encodeURIComponent(value(form, "agendaDate"));
    const filters = new URLSearchParams();
    for (const key of ["agendaView", "agendaUnit", "agendaProfessional", "agendaClient"]) {
      if (value(form, key)) filters.set(key, value(form, key));
    }
    redirect(`/erp/${encodeURIComponent(tenant)}/agenda?${error ? `checkoutError=${encodeURIComponent(error)}` : "checkoutOk=1"}&appointmentId=${appointment}&agendaDate=${agendaDate}&${filters.toString()}`);
  }
  redirect(`${path}?${error ? `checkoutError=${encodeURIComponent(error)}` : "checkoutOk=1"}${command}`);
}
async function configuration(tx: Prisma.TransactionClient, shopId: string) {
  const shop = await tx.barberShop.findUniqueOrThrow({ where: { id: shopId } });
  return { shop, workspace: readWorkspace(shop.enabledFeatures) };
}
export async function openCash(form: FormData) {
  return run(form, "caixa", async (tx, shopId, actor) => {
    const unit = await tx.barberShopUnit.findFirst({ where: { id: value(form, "unitId"), barberShopId: shopId, active: true } });
    if (!unit) throw new OperationError("Selecione uma unidade ativa.");
    const { shop, workspace } = await configuration(tx, shopId);
    if (workspace.cashSessions.some(s => s.unitId === unit.id && !s.closedAt)) throw new OperationError("Esta unidade já possui um caixa aberto.");
    workspace.cashSessions.push({ id: workspaceId("cash"), unitId: unit.id, unitName: unit.name, openedAt: new Date().toISOString(), openedBy: actor, openingCents: cents(form.get("opening")) });
    await tx.barberShop.update({ where: { id: shopId }, data: { enabledFeatures: writeWorkspace(shop.enabledFeatures, workspace) } });
  });
}
export async function closeCash(form: FormData) {
  return run(form, "caixa", async (tx, shopId, actor) => {
    const { shop, workspace } = await configuration(tx, shopId);
    const session = workspace.cashSessions.find(s => s.id === value(form, "sessionId") && !s.closedAt);
    if (!session) throw new OperationError("Este caixa já foi fechado ou não existe.");
    const inFlight=await tx.centralItem.findMany({where:{shop:shopId,kind:"counter"},select:{data:true}});
    if(inFlight.some(r=>{const order=JSON.parse(r.data);return order.session===session.id&&!order.paid}))throw new OperationError("Consulte as cobranças do totem em Central › Financeiro antes de fechar o caixa.");
    const payments = workspace.commandPayments.filter(p => p.sessionId === session.id);
    if (String(payments.length) !== value(form, "paymentCount")) throw new OperationError("Entraram novos pagamentos. Atualize e confira o caixa novamente.");
    const counted = paymentAmounts(form), expected = sessionTotals(session, payments);
    if (PAYMENT_METHODS.some(m => expected[m] !== counted[m]) && !value(form, "note")) throw new OperationError("Descreva o motivo da diferença antes de fechar o caixa.");
    Object.assign(session, { closedAt: new Date().toISOString(), closedBy: actor, counted, note: value(form, "note") });
    await tx.barberShop.update({ where: { id: shopId }, data: { enabledFeatures: writeWorkspace(shop.enabledFeatures, workspace) } });
  });
}
async function synchronizeCommandDuration(
  tx: Prisma.TransactionClient, shopId: string, appointmentId: string,
  items: { id: string; kind: string; description: string; unitPrice: unknown; quantity: unknown }[],
  workspace: ErpWorkspace,
) {
  const appointment = await tx.appointment.findFirst({
    where: { id: appointmentId, barberShopId: shopId },
    select: { id: true, unitId:true, startsAt: true, endsAt: true, barberId: true, serviceId: true, status: true },
  });
  if (!appointment || ["CANCELED", "NO_SHOW", "COMPLETED"].includes(appointment.status))
    throw new OperationError("Este agendamento não pode mais ter a duração alterada.");
  const catalog = await tx.service.findMany({
    where: { barberShopId: shopId },
    select: { id: true, name: true, price: true, durationMinutes: true },
  });
  const previous = workspace.bookedServices.find(entry => entry.appointmentId === appointmentId)?.services ?? [];
  let services;
  try {
    services = servicesFromCommandLines(
      items.map(item => ({ id: item.id, kind: item.kind, description: item.description, unitPrice: Number(item.unitPrice), quantity: Number(item.quantity) })),
      catalog.map(item => ({ id: item.id, name: item.name, price: Number(item.price), durationMinutes: item.durationMinutes })),
      workspace.serviceLines, previous,
    );
  } catch (error) { throw new OperationError(error instanceof Error ? error.message : "Serviço inválido."); }
  if (!services.length) throw new OperationError("Mantenha pelo menos um serviço no agendamento.");
  const minutes = services.reduce((sum, item) => sum + item.durationMinutes, 0);
  if (!Number.isSafeInteger(minutes) || minutes > 24 * 60) throw new OperationError("A duração do atendimento é muito longa.");
  const endsAt = new Date(appointment.startsAt.getTime() + minutes * 60_000);
  if (endsAt.getTime() > (appointment.endsAt?.getTime() ?? appointment.startsAt.getTime())) {
    if (!withinUnitHours(workspace,appointment.unitId,appointment.startsAt,endsAt))
      throw new OperationError("O serviço ultrapassa o horário da barbearia. Reagende o atendimento.");
    if (appointment.barberId && hasAgendaBlock(workspace.agendaBlocks, appointment.barberId, appointment.startsAt, endsAt,appointment.unitId))
      throw new OperationError("Há um horário bloqueado para o profissional. Reagende antes de incluir o serviço.");
    if (appointment.barberId) {
      const conflict = await tx.appointment.findFirst({
        where: {
          barberShopId: shopId, barberId: appointment.barberId,
          id: { not: appointment.id },
          status: { in: ["SCHEDULED", "CONFIRMED", "CHECKED_IN", "IN_SERVICE"] },
          startsAt: { lt: endsAt },
          OR: [{ endsAt: { gt: appointment.startsAt } }, { endsAt: null }],
        },
        select: { id: true },
      });
      if (conflict) throw new OperationError("O tempo adicional conflita com outro agendamento. Reagende antes de incluir o serviço.");
    }
  }
  const updated = await tx.appointment.updateMany({
    where: { id: appointment.id, barberShopId: shopId, status: appointment.status },
    data: { endsAt, serviceId: services[0].id },
  });
  if (updated.count !== 1) throw new OperationError("O agendamento mudou. Atualize a página.");
  workspace.bookedServices = workspace.bookedServices.filter(entry => entry.appointmentId !== appointmentId);
  workspace.bookedServices.push({ appointmentId, services });
}

export async function addCommandItem(form: FormData) {
  return run(form, "comandas", async (tx, shopId, actor) => {
    const command = await tx.serviceCommand.findFirst({
      where: { id: value(form, "commandId"), barberShopId: shopId, status: "OPEN" }, include: { items: true },
    });
    if (!command) throw new OperationError("A comanda não está aberta.");
    await (await import("@/lib/counter")).assertMutable(tx,shopId,command.id);
    const staff = actor === "Administrador" ? null : await tx.shopUser.findFirst({
      where: { id: actor, barberShopId: shopId, active: true },
      select: { id: true, role: true, unitId: true },
    });
    if (actor !== "Administrador" && !staff) throw new OperationError("Colaborador indisponível.");
    if (staff?.role === "BARBER") {
      const assigned = command.appointmentId ? await tx.appointment.findFirst({
        where: { id: command.appointmentId, barberShopId: shopId, barberId: staff.id, status: { notIn: ["CANCELED","NO_SHOW"] } },
        select: { id: true },
      }) : null;
      if (!assigned) throw new OperationError("O profissional só pode incluir itens na comanda do próprio atendimento.");
    }
    const quantity = Number(value(form, "quantity"));
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100) throw new OperationError("Informe uma quantidade entre 1 e 100.");
    const [kind, id] = value(form, "catalogItem").split(":");
    if (!["SERVICE", "PRODUCT"].includes(kind) || !id) throw new OperationError("Selecione uma categoria e um item válido.");
    const service = kind === "SERVICE" ? await tx.service.findFirst({ where: { id, barberShopId: shopId, active: true } }) : null;
    const product = kind === "PRODUCT" ? await tx.product.findFirst({ where: { id, barberShopId: shopId, active: true } }) : null;
    const catalog = service || product;
    if (!catalog) throw new OperationError("Selecione um serviço ou produto ativo.");
    const price = cents(service ? service.price : product!.salePrice);
    const requestId=value(form,"totemRequest");
    if(requestId){
      if(requestId!==requestKey(command)||quantity!==1||(staff?.unitId&&staff.role!=="OWNER"&&staff.unitId!==command.unitId))throw new OperationError("Solicitação indisponível para esta unidade.");
      const pending=await tx.adminAuditLog.findFirst({where:{id:requestId,barberShopId:shopId,action:"TOTEM_ITEM_REQUEST"}});
      const details=pending?.details as {code:string;price:number;unitId:string}|undefined;
      if(!details||details.unitId!==command.unitId||details.code!==kind+":"+id||Math.round(details.price*100)!==price)throw new OperationError("Solicitação ou preço alterado.");
      if(product){
        const movements=await tx.stockMovement.groupBy({by:["type"],where:{barberShopId:shopId,unitId:command.unitId,productId:id},_sum:{quantity:true}});
        const available=movements.reduce((n,m)=>n+(m.type==="OUT"?-1:1)*Number(m._sum.quantity),0);
        const {workspace}=await configuration(tx,shopId);
        const lines=new Set(workspace.productLines.filter(l=>l.productId===id).map(l=>l.itemId));
        if(available<1+command.items.reduce((n,x)=>n+(lines.has(x.id)?Number(x.quantity):0),0))throw new OperationError("Estoque insuficiente.");
      }
      await tx.adminAuditLog.create({data:{id:"approved:"+requestId,barberShopId:shopId,action:"TOTEM_ITEM_APPROVED",adminEmail:actor,details:{commandId:command.id}}});
    }
    const item = await tx.commandItem.create({ data: {
      commandId: command.id, kind, description: catalog.name, quantity, unitPrice: price / 100, total: price * quantity / 100,
    } });
    const { shop, workspace } = await configuration(tx, shopId);
    if(staff && staff.role!=="OWNER"){
      const profile=workspace.professionalProfiles[staff.id];
      const permission=kind==="PRODUCT"?"ADD_PRODUCT":"ADD_SERVICE";
      if(!hasProfessionalPermission(profile,permission))
        throw new OperationError("O administrador não liberou esta operação para seu acesso.");
      if(staff.role==="BARBER" && service && profile?.enabledServices &&
          !profile.enabledServices.includes(service.id))
        throw new OperationError("Serviço não habilitado para este profissional.");
    }

    if (product) {
      workspace.productLines.push({ itemId: item.id, productId: product.id });
      let sellerId = staff?.role === "BARBER" ? staff.id : value(form, "sellerId");
      if (staff && ["MANAGER","RECEPTIONIST"].includes(staff.role) && !sellerId)
        throw new OperationError("Selecione o profissional responsável pela venda.");
      if (sellerId) {
        const seller = await tx.shopUser.findFirst({ where: { id: sellerId, barberShopId: shopId,
          active: true, role: { in: ["OWNER","MANAGER","BARBER"] } }, select: { id: true } });
        if (!seller) throw new OperationError("Profissional vendedor não encontrado nesta barbearia.");
        workspace.productSellerAssignments.push({ itemId: item.id, userId: seller.id, recordedAt: new Date().toISOString() });
      }
    }
    if (service && command.appointmentId) workspace.serviceLines.push({ itemId: item.id, serviceId: service.id });
    if (command.appointmentId && service) {
      await synchronizeCommandDuration(tx, shopId, command.appointmentId, command.items.some(line => line.id === item.id) ? command.items : [...command.items, item], workspace);
    }
    await tx.barberShop.update({ where: { id: shopId }, data: { enabledFeatures: writeWorkspace(shop.enabledFeatures, workspace) } });
    const subtotal = cents(command.subtotal) + price * quantity;
    await tx.serviceCommand.update({ where: { id: command.id }, data: {
      subtotal: subtotal / 100, total: Math.max(0, subtotal - cents(command.discount)) / 100,
    } });
  });
}
export async function removeCommandItem(form: FormData) {
  return run(form, "comandas", async (tx, shopId, actor) => {
    const actorRole = actor === "Administrador" ? "ADMIN" : (await tx.shopUser.findFirst({
      where: { id: actor, barberShopId: shopId, active: true }, select: { role: true },
    }))?.role;
    if (!["ADMIN","OWNER"].includes(actorRole ?? "")) throw new OperationError("Somente o administrador pode excluir itens e alterar o valor da comanda.");
    const reason = value(form, "reason");
    if (reason.length < 5) throw new OperationError("Informe o motivo da exclusão do item.");
    const command = await tx.serviceCommand.findFirst({
      where: { id: value(form, "commandId"), barberShopId: shopId, status: "OPEN" }, include: { items: true },
    });
    if(command)await (await import("@/lib/counter")).assertMutable(tx,shopId,command.id);
    const item = command?.items.find(i => i.id === value(form, "itemId"));
    if (!command || !item) throw new OperationError("Item indisponível nesta comanda aberta.");
    const subtotal = command.items.filter(i => i.id !== item.id).reduce((sum, i) => sum + cents(i.total), 0);
    if (subtotal < cents(command.discount)) throw new OperationError("O desconto da comanda supera o valor restante.");
    const { shop, workspace } = await configuration(tx, shopId);
    workspace.productLines = workspace.productLines.filter(line => line.itemId !== item.id);
    workspace.productSellerAssignments = workspace.productSellerAssignments.filter(line => line.itemId !== item.id);
    workspace.serviceLines = workspace.serviceLines.filter(line => line.itemId !== item.id);
    if (command.appointmentId && item.kind === "SERVICE") {
      await synchronizeCommandDuration(tx, shopId, command.appointmentId, command.items.filter(i => i.id !== item.id), workspace);
    }
    await tx.commandItem.delete({ where: { id: item.id } });
    await tx.barberShop.update({ where: { id: shopId }, data: { enabledFeatures: writeWorkspace(shop.enabledFeatures, workspace) } });
    await tx.serviceCommand.update({ where: { id: command.id }, data: {
      subtotal: subtotal / 100, total: (subtotal - cents(command.discount)) / 100,
    } });
    await tx.adminAuditLog.create({data:{barberShopId:shopId,action:"COMMAND_ITEM_REMOVED",
      adminEmail:actor,details:{commandId:command.id,itemId:item.id,description:item.description,quantity:Number(item.quantity),
        previousAmount:command.total.toString(),newAmount:String((subtotal-cents(command.discount))/100),reason,actor}}});
  });
}
export async function checkoutCommand(form: FormData) {
  return run(form, "comandas", async (tx, shopId, actor) => {
    const {assertMutable}=await import("@/lib/counter");
    await assertMutable(tx,shopId,value(form,"commandId"));
    await finalizeCheckout(tx,shopId,actor,form);
  });
}
async function finalizeCheckout(tx: Prisma.TransactionClient,shopId:string,actor:string,form:FormData){
    const command = await tx.serviceCommand.findFirst({ where: { id: value(form, "commandId"), barberShopId: shopId, status: "OPEN" }, include: { items: true, customer: true } });
    if (!command) throw new OperationError("Esta comanda já foi fechada ou não existe.");
    const { shop, workspace } = await configuration(tx, shopId);
    const session = workspace.cashSessions.find(s => s.unitId === command.unitId && !s.closedAt);
    if (!session || session.id !== value(form, "sessionId")) throw new OperationError("Abra o caixa desta unidade e atualize a comanda antes do checkout.");
    const storedTotal = cents(command.total);
    const subtotal = command.items.reduce((sum, item) => sum + cents(item.total), 0);
    if (subtotal - cents(command.discount) !== storedTotal) throw new OperationError("Os valores da comanda mudaram. Atualize antes de receber.");
    const kind = value(form, "discountKind") || "NONE", scope = value(form, "discountScope") || "ORDER";
    if (!["NONE", "PERCENT", "FIXED"].includes(kind) || !["ORDER", "ITEM"].includes(scope))
      throw new OperationError("Tipo ou abrangência de desconto inválidos.");
    const discountInput: CheckoutDiscountInput = {
      kind: kind as CheckoutDiscountInput["kind"],
      scope: scope as CheckoutDiscountInput["scope"],
      itemId: value(form, "discountItemId"),
      value: value(form, "discountValue"),
      couponCode: value(form, "couponCode"),
    };
    const coupon=workspace.coupons.find(c=>c.code===discountInput.couponCode.trim().toUpperCase());
    const used=coupon?couponPayments(coupon,workspace.commandPayments):[];
    const couponsWithUsage=workspace.coupons.map(c=>c.id===coupon?.id?{
      ...c,usedTotal:used.length,
      usedByCustomer:used.filter(p=>p.customerId===command.customerId&&Boolean(command.customerId)).length,
    }:c);
    let pricing;
    try {
      const applied = parseAppliedItemDiscounts(String(form.get("appliedItemDiscounts") ?? ""));
      pricing = calculateCheckoutPricing(
        command.items.map(item => ({ id: item.id, total: Number(item.total),kind:item.kind as "SERVICE"|"PRODUCT" })),
        cents(command.discount), discountInput, couponsWithUsage, new Date(), applied,
        Boolean(command.customerId && workspace.clubMembers.some(member => member.customerId === command.customerId && member.status === "ACTIVE")),
        command.customerId,
      );
    } catch (e) { throw new OperationError(e instanceof Error ? e.message : "Desconto inválido."); }
    if (String(pricing.totalCents) !== value(form, "expectedTotal") || pricing.subtotalCents !== subtotal)
      throw new OperationError("O desconto ou os itens mudaram. Atualize e confira o pagamento.");
    // A recepção e o barbeiro podem registrar a venda, mas não alterar a quantia com desconto.
    const actorRole = actor === "Administrador" ? "ADMIN" : (await tx.shopUser.findFirst({
      where: { id: actor, barberShopId: shopId, active: true }, select: { role: true },
    }))?.role;
    if (!["ADMIN","OWNER"].includes(actorRole ?? "") && (pricing.discountCents !== cents(command.discount) ||
        discountInput.kind !== "NONE" || discountInput.couponCode || String(form.get("appliedItemDiscounts") || "[]") !== "[]"))
      throw new OperationError("Somente o administrador pode aplicar ou modificar descontos.");
    const discountChanged = pricing.discountCents !== cents(command.discount) || discountInput.kind !== "NONE" ||
      Boolean(discountInput.couponCode) || String(form.get("appliedItemDiscounts") || "[]") !== "[]";
    const discountReason = value(form, "discountReason");
    if (discountChanged && discountReason.length < 5) throw new OperationError("Informe o motivo para aplicar descontos.");
    const amounts = paymentAmounts(form);
    const policy = unitPolicy(workspace,command.unitId);
    if(workspace.unitPolicies[command.unitId]&&PAYMENT_METHODS.some(method=>
      amounts[method]>0&&!policy.paymentMethods.includes(method)))
      throw new OperationError("Esta forma de pagamento está desabilitada nas configurações da filial.");
    const {advanceOf}=await import("@/lib/counter");
    const advance=await advanceOf(tx,shopId,command.appointmentId);
    if(advance>pricing.totalCents)throw new OperationError("Confira o sinal recebido antes de conceder este desconto.");
    try { validatePayments(amounts, pricing.totalCents-advance); }
    catch { throw new OperationError(advance?"Sinal já recebido. Informe somente o saldo de R$ "+((pricing.totalCents-advance)/100).toFixed(2):"A soma dos pagamentos deve ser igual ao total com desconto."); }
    const productQuantities = new Map<string, number>();
    for (const item of command.items.filter(i => i.kind === "PRODUCT")) {
      const reference = workspace.productLines.find(line => line.itemId === item.id);
      if (!reference) throw new OperationError("Produto antigo sem vínculo de estoque. Remova e inclua novamente antes do checkout.");
      productQuantities.set(reference.productId, (productQuantities.get(reference.productId) ?? 0) + Number(item.quantity));
    }
    for (const [productId, quantity] of productQuantities) {
      const movements = await tx.stockMovement.groupBy({ by: ["type"], where: { productId, barberShopId: shopId, unitId: command.unitId }, _sum: { quantity: true } });
      const available = movements.reduce((sum, m) => sum + (m.type === "OUT" ? -1 : 1) * Number(m._sum.quantity ?? 0), 0);
      if (available < quantity) throw new OperationError("Estoque insuficiente na unidade. Confira os produtos antes de fechar.");
      await tx.stockMovement.create({ data: { barberShopId: shopId, unitId: command.unitId, productId, type: "OUT", quantity, reason: `Checkout ${command.id}` } });
    }
    const now = new Date();
    const updated = await tx.serviceCommand.updateMany({ where: { id: command.id, barberShopId: shopId, status: "OPEN", updatedAt: command.updatedAt }, data: { status: "CLOSED", closedAt: now, subtotal: pricing.subtotalCents / 100, discount: pricing.discountCents / 100, total: pricing.totalCents / 100 } });
    if (updated.count !== 1) throw new OperationError("A comanda mudou. Atualize e confira novamente.");
    for (const method of PAYMENT_METHODS) if (amounts[method] > 0) {
      const entry=await tx.financialEntry.create({ data: { barberShopId: shopId, unitId: command.unitId, type: "RECEIVABLE", status: "PAID", category: "Comandas", description: `Comanda ${command.id.slice(-6).toUpperCase()} · ${PAYMENT_LABELS[method]}`, amount: amounts[method] / 100, dueDate: now, paidAt: now } });
      const account=receivingAccount(workspace,command.unitId,method);
      if(Object.keys(workspace.financialEntryMetadata).length>=5000)throw new OperationError("Limite de metadados financeiros atingido.");
      workspace.financialEntryMetadata[entry.id]={bankAccountId:account?.id??"",paymentMethod:method};
    }
    if (discountChanged) await tx.adminAuditLog.create({data:{barberShopId:shopId,action:"COMMAND_DISCOUNT_APPLIED",
      adminEmail:actor,details:{commandId:command.id,previousAmount:command.total.toString(),
        newAmount:String(pricing.totalCents/100),previousDiscount:command.discount.toString(),
        newDiscount:String(pricing.discountCents/100),reason:discountReason,couponCode:pricing.couponCode||null,actor}}});
    // Pontos somente após pagamento completo, dentro da mesma transação serializável.
    // Cada linha de serviço tem chave de idempotência associada à comanda.
    if(workspace.loyaltySettings.enabled&&command.customerId){
      const linked=new Map(workspace.serviceLines.map(item=>[item.itemId,item.serviceId]));
      const catalog=await tx.service.findMany({
        where:{barberShopId:shopId},
        select:{id:true,name:true},
      });
      const resolved=command.items.map(item=>{
        let serviceId=linked.get(item.id)??null;
        if(!serviceId&&item.kind==="SERVICE"){
          const matches=catalog.filter(service=>service.name===item.description);
          if(matches.length===1)serviceId=matches[0].id;
        }
        return {id:item.id,kind:item.kind,quantity:Number(item.quantity),
          description:item.description,serviceId};
      });
      const dueEntries=workspace.clubCharges.length?await tx.financialEntry.findMany({where:{barberShopId:shopId,id:{in:workspace.clubCharges.map(ch=>ch.entryId)},status:"PENDING",dueDate:{lte:now}},select:{id:true}}):[];
      const dueIds=new Set(dueEntries.map(entry=>entry.id));
      const blocked=new Set(workspace.clubCharges.filter(ch=>dueIds.has(ch.entryId)).map(ch=>ch.memberId));
      const originalMembers=workspace.clubMembers;
      workspace.clubMembers=originalMembers.filter(member=>!blocked.has(member.id));
      const earned=awardPaidServices(workspace,command.id,command.customerId,resolved);
      const referred=rewardReferral(workspace,{
        commandId:command.id,customerId:command.customerId,
        phone:command.customer?.phone??command.customer?.whatsapp??"",
        customerCreatedAt:command.customer?.createdAt??null,
      });
      workspace.clubMembers=originalMembers;
      if(earned||referred)await tx.adminAuditLog.create({data:{
        barberShopId:shopId,adminEmail:actor,action:"LOYALTY_POINTS_CREDITED",
        details:{commandId:command.id,customerId:command.customerId,
          earnedPoints:earned,referralPoints:referred},
      }});
    }
    const costSnapshots:Record<string,number|null>={};
    for(const item of command.items){
      const serviceId=workspace.serviceLines.find(line=>line.itemId===item.id)?.serviceId;
      const productId=workspace.productLines.find(line=>line.itemId===item.id)?.productId;
      if(item.kind==="SERVICE")costSnapshots[item.id]=serviceId?workspace.serviceCatalogSettings[serviceId]?.costPrice??null:null;
      else if(item.kind==="PRODUCT"&&productId){const product=await tx.product.findFirst({where:{id:productId,barberShopId:shopId},select:{costPrice:true}});costSnapshots[item.id]=product?.costPrice==null?null:Number(product.costPrice);}
    }
    const feeSnapshotCents=estimatePaymentFees(amounts,workspace.unitPolicies[command.unitId]);
    workspace.commandPayments.push({ costSnapshots,feeSnapshotCents,id: workspaceId("payment"), commandId: command.id, sessionId: session.id, customerName: command.customer?.name ?? "Cliente avulso", paidAt: now.toISOString(),
      // Sinal integra a produção do profissional. O caixa soma apenas os métodos recebidos nesta sessão.
      amounts:advance?{...amounts,...{ADVANCE:advance}}:amounts,
      couponCode: pricing.couponCode || undefined, couponId:pricing.couponCode?coupon?.id:undefined,
      couponCents:pricing.couponCode?pricing.couponCents:undefined,
      customerId:command.customerId??undefined,operatorId:actor,paidTotalCents:pricing.totalCents,
      discountCents: pricing.discountCents, manualDiscountCents: pricing.manualCents });
    await tx.barberShop.update({ where: { id: shopId }, data: { enabledFeatures: writeWorkspace(shop.enabledFeatures, workspace) } });
    if (command.appointmentId) {
      const appointment=await tx.appointment.findFirst({
        where:{id:command.appointmentId,barberShopId:shopId},
        select:{id:true,status:true,startsAt:true,customerId:true,unitId:true},
      });
      const finished=await tx.appointment.updateMany({
        where:{id:command.appointmentId,barberShopId:shopId,status:{in:["SCHEDULED","CONFIRMED","CHECKED_IN","IN_SERVICE"]}},
        data:{status:"COMPLETED"},
      });
      if(finished.count===1&&appointment){
        await tx.adminAuditLog.create({
          data:{
            barberShopId:shopId,action:"APPOINTMENT_COMPLETED",
            adminEmail:actor,
            details:{
              appointmentId:appointment.id,customerId:appointment.customerId,
              unitId:appointment.unitId,scheduledAt:appointment.startsAt.toISOString(),
              previousStatus:appointment.status,newStatus:"COMPLETED",
              commandId:command.id,actorRole:actor==="Administrador"?"ADMIN":"COLABORADOR",
              actorUserId:actor==="Administrador"?null:actor,
              performedVia:"CHECKOUT",
            },
          },
        });
      }
    }
}
export async function confirmCounterPayment(a:import("@/lib/totem-booking").Access,id:string,expires:number,proof:string){
 try{
 const {accessTotem}=await import("@/lib/totem-booking");
 const {validCheckoutRead}=await import("@/lib/kiosk-refresh");
 const c=await accessTotem(prisma,a);
 const row=await prisma.serviceCommand.findFirstOrThrow({where:{id,barberShopId:c.shop.id,unitId:c.branch.id}});
 if(!validCheckoutRead({...row,id:"charge:"+row.id},expires,proof))return "unavailable";
 const {settleCounter}=await import("@/lib/counter");
 return await settleCounter(a,id,(tx,shop,form)=>finalizeCheckout(tx,shop,"TOTEM",form));
 }catch{return "unavailable"}
}
export async function reviewCounter(form:FormData){
 const tenant=value(form,"tenantCode"),viewer=await requireTenantAccess(tenant);
 if(viewer.type!=="ADMIN"&&viewer.role!=="OWNER")throw Error();
 const shop=await prisma.barberShop.findUniqueOrThrow({where:{tenantCode:tenant.toUpperCase()}});
 if(viewer.type==="TENANT"&&viewer.barberShopId!==shop.id)throw Error();
 const unit=value(form,"unit");
 const {readTotems}=await import("@/lib/totem-config");
 const token=readTotems(shop.enabledFeatures)[unit]?.token;
 let status="erro";
 try{
 const {settleCounter}=await import("@/lib/counter");
 status=await settleCounter({tenant:tenant.toUpperCase(),unit,token},value(form,"commandId"),(tx,key,f)=>finalizeCheckout(tx,key,"TOTEM",f));
 }catch{}
 redirect("/erp/"+encodeURIComponent(tenant)+"/central?area=financeiro&status="+status);
}

/**
 * Retorna a comanda fechada ao estado OPEN para corrigir recebimentos lançados
 * no meio de pagamento errado. NÃO faz estorno com adquirente/maquininha.
 *
 * A operação só é possível enquanto o mesmo caixa que recebeu a venda
 * continua aberto. Financeiro, estoque, recibo e auditoria são atualizados
 * juntos numa transação serializável; não há saldo duplicado.
 */
export async function reopenCommand(form: FormData) {
  const tenantCode = value(form, "tenantCode").toUpperCase();
  const viewer = await requireTenantAccess(tenantCode);
  const path = `/erp/${encodeURIComponent(tenantCode)}/comandas`;
  if (viewer.type !== "ADMIN" && viewer.role !== "OWNER")
    redirect(`${path}?checkoutError=${encodeURIComponent("Somente a gestão pode reabrir comandas.")}&commandId=${encodeURIComponent(value(form, "commandId"))}`);

  return run(form, "comandas", async (tx, shopId, actor) => {
    const reason=value(form,"reason");
    if(reason.length<5) throw new OperationError("Informe o motivo da reabertura.");
    const id = value(form, "commandId");
    await (await import("@/lib/counter")).assertMutable(tx,shopId,id);
    const command = await tx.serviceCommand.findFirst({
      where: { id, barberShopId: shopId, status: "CLOSED" },
      include: { items: true },
    });
    if (!command) throw new OperationError("Esta comanda não está fechada ou já foi reaberta.");

    const { shop, workspace } = await configuration(tx, shopId);
    const payments = workspace.commandPayments.filter(payment => payment.commandId === command.id);
    if (payments.length !== 1)
      throw new OperationError("Recebimento anterior não localizado ou inconsistente. Solicite conferência do financeiro.");
    const payment = payments[0];
    if (!canReopenCommand(command.status, command.unitId, payment, workspace.cashSessions))
      throw new OperationError("Este caixa já foi fechado. Só é possível reabrir a comanda antes de fechar o caixa original.");

    // No instante do checkout, as entradas foram gravadas com o mesmo timestamp
    // do recibo. Exigimos correspondência exata para não apagar receitas alheias.
    const previousPaymentAt = new Date(payment.paidAt);
    if (Number.isNaN(previousPaymentAt.getTime()))
      throw new OperationError("Data do recebimento anterior inválida.");
    const expected = PAYMENT_METHODS.filter(method => payment.amounts[method] > 0).map(method => ({
      description: `Comanda ${command.id.slice(-6).toUpperCase()} · ${PAYMENT_LABELS[method]}`,
      amountCents: payment.amounts[method],
    }));
    const financial = await tx.financialEntry.findMany({
      where: {
        barberShopId: shopId,
        unitId: command.unitId,
        type: "RECEIVABLE",
        category: "Comandas",
        status: "PAID",
        paidAt: previousPaymentAt,
        description: { in: expected.map(entry => entry.description) },
      },
      select: { id: true, description: true, amount: true },
    });
    if (financial.length !== expected.length || expected.some(entry =>
      financial.filter(item => item.description === entry.description && cents(item.amount) === entry.amountCents).length !== 1))
      throw new OperationError("O lançamento financeiro foi alterado. Confira com a gestão antes de reabrir.");

    // Cada produto foi baixado no checkout anterior. O movimento inverso fica
    // registrado, permitindo um novo checkout sem subtrair estoque duas vezes.
    const products = new Map<string, number>();
    for (const item of command.items.filter(item => item.kind === "PRODUCT")) {
      const line = workspace.productLines.find(link => link.itemId === item.id);
      if (!line) throw new OperationError("Vínculo de estoque não encontrado para esta comanda.");
      const quantity = Number(item.quantity);
      if (!Number.isFinite(quantity) || quantity <= 0)
        throw new OperationError("Quantidade de produto inválida.");
      products.set(line.productId, (products.get(line.productId) ?? 0) + quantity);
    }
    for (const [productId, quantity] of products) {
      const previousMovement = await tx.stockMovement.findFirst({
        where: {
          barberShopId: shopId, unitId: command.unitId, productId,
          type: "OUT", reason: `Checkout ${command.id}`,
          quantity,
        },
        select: { id: true },
      });
      if (!previousMovement)
        throw new OperationError("Baixa de estoque anterior não localizada. Confira com a gestão antes de reabrir.");
    }

    const updated = await tx.serviceCommand.updateMany({
      where: { id: command.id, barberShopId: shopId, status: "CLOSED", updatedAt: command.updatedAt },
      data: { status: "OPEN", closedAt: null },
    });
    if (updated.count !== 1) throw new OperationError("A comanda foi alterada. Atualize e tente novamente.");

    const deleted = await tx.financialEntry.deleteMany({
      where: { id: { in: financial.map(entry => entry.id) }, barberShopId: shopId },
    });
    if (deleted.count !== expected.length)
      throw new OperationError("O financeiro mudou durante a reabertura. Atualize a página.");

    for(const entry of financial)delete workspace.financialEntryMetadata[entry.id];
    for (const [productId, quantity] of products) {
      await tx.stockMovement.create({
        data: {
          barberShopId: shopId, unitId: command.unitId, productId,
          type: "IN", quantity,
          reason: `Reabertura ${command.id} · recibo ${payment.id}`,
        },
      });
    }
    undoCheckoutRewards(workspace,command.id);
    workspace.commandPayments = workspace.commandPayments.filter(item => item.id !== payment.id);
    await tx.barberShop.update({
      where: { id: shopId },
      data: { enabledFeatures: writeWorkspace(shop.enabledFeatures, workspace) },
    });
    await tx.adminAuditLog.create({
      data: {
        barberShopId: shopId,
        adminEmail: viewer.email || actor,
        action: "COMMAND_REOPENED",
        details: {
          commandId: command.id,
          unitId: command.unitId,
          cashSessionId: payment.sessionId,
          paymentId: payment.id,
          originalClosedAt: command.closedAt?.toISOString() ?? null,
          originalAmounts: payment.amounts,
          restoredProducts: [...products].map(([productId, quantity]) => ({ productId, quantity })),
          reason,
          actor,
        },
      },
    });
    // A prestação do serviço já foi realizada: não reabrimos o agendamento.
    // Apenas a comanda/recebimento passa a poder ser corrigida.
  });
}
