"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireTenantAccess } from "@/lib/tenant-auth";
import { decodeInvoiceKey } from "@/lib/stock-invoice-import";
import { fiscalXmlMetadata, matchesFiscalDirection } from "@/lib/fiscal-xml-export";
import { readWorkspace } from "@/lib/erp-workspace";

const read = (form: FormData, name: string) => String(form.get(name) ?? "").trim();
const digits = (value: string) => value.replace(/\D/g, "");
const decimal = (value: string, precision: number) =>
  new RegExp("^\\d{1," + (precision === 3 ? 7 : 8) + "}(?:\\.\\d{1," + precision + "})?$").test(value);
const dateOk = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;

export async function registerStockInvoice(form: FormData) {
  const tenantCode = read(form, "tenantCode").toUpperCase().slice(0, 80);
  if (!tenantCode) redirect("/cliente/login");
  const viewer = await requireTenantAccess(tenantCode);
  const shop = await prisma.barberShop.findUnique({
    where: { tenantCode }, select: { id: true, status: true, accessReleased: true, document:true, enabledFeatures:true, units:{select:{id:true}} },
  });
  if (!shop || shop.status !== "APPROVED" || !shop.accessReleased ||
    (viewer.type === "TENANT" && viewer.barberShopId !== shop.id)) redirect("/cliente/login");
  const base = "/erp/" + encodeURIComponent(tenantCode);
  const target = (value: string) => base + "/estoque-notas?resultado=" + value;
  if (viewer.type === "TENANT" && !["OWNER", "MANAGER"].includes(viewer.role))
    redirect(target("permissao"));

  const unitId = read(form, "unitId");
  const number = read(form, "number").replace(/^0+(?=\d)/, "");
  const series = read(form, "series").replace(/^0+(?=\d)/, "");
  const accessKey = digits(read(form, "accessKey"));
  const keyData = accessKey ? decodeInvoiceKey(accessKey) : null;
  const supplier = read(form, "supplier");
  const supplierCnpj = digits(read(form, "supplierCnpj"));
  const issuedOn = read(form, "issuedOn");
  const receivedOn = read(form, "receivedOn");
  const total = read(form, "total");
  const notes = read(form, "notes");
  const xmlBase64 = read(form, "xmlBase64");
  const xmlMeta = xmlBase64 && xmlBase64.length <= 2_670_000 && /^[A-Za-z0-9+/]+={0,2}$/.test(xmlBase64) ? fiscalXmlMetadata(Buffer.from(xmlBase64,"base64").toString("utf8")) : null;
  const workspace = readWorkspace(shop.enabledFeatures);
  const unitDocument = workspace.unitPolicies[unitId]?.legalDocument || (shop.units.length === 1 ? shop.document : "");
  if (xmlBase64 && (!xmlMeta || xmlMeta.accessKey !== accessKey || xmlMeta.issueDate !== issuedOn || !matchesFiscalDirection(xmlMeta,[unitDocument],"entrada"))) redirect(target("xml"));
  const ids = form.getAll("productId").map(String);
  const quantities = form.getAll("quantity").map(String);
  const costs = form.getAll("unitCost").map(String);
  const ncms = form.getAll("ncm").map(String);
  const cfops = form.getAll("cfop").map(String);
  if (read(form, "reviewed") !== "yes" || !unitId || !/^\d{1,9}$/.test(number) || Number(number) === 0 ||
      !/^\d{1,3}$/.test(series) || !supplier || supplier.length > 160 ||
      !/^\d{14}$/.test(supplierCnpj) || (accessKey && (!keyData || keyData.number !== number || keyData.series !== series || keyData.supplierCnpj !== supplierCnpj)) ||
      !dateOk(issuedOn) || !dateOk(receivedOn) || receivedOn < issuedOn ||
      !decimal(total, 2) || notes.length > 1000 || ids.length < 1 || ids.length > 50 ||
      [quantities, costs, ncms, cfops].some(values => values.length !== ids.length) ||
      ids.some((id, i) => !id || !decimal(quantities[i], 3) || Number(quantities[i]) <= 0 ||
        !decimal(costs[i], 10) || (ncms[i] && !/^\d{8}$/.test(ncms[i])) ||
        (cfops[i] && !/^\d{4}$/.test(cfops[i])))) redirect(target("invalido"));

  // The invoice and its stock movements commit together. Serializable isolation
  // prevents simultaneous submissions from posting the same invoice twice.
  let outcome = "registrada";
  try {
    await prisma.$transaction(async tx => {
      const unit = await tx.barberShopUnit.findFirst({
        where: { id: unitId, barberShopId: shop.id, active: true },
        select: { id: true, name: true },
      });
      const products = await tx.product.findMany({
        where: { id: { in: ids }, barberShopId: shop.id, active: true },
        select: { id: true, name: true },
      });
      if (!unit || products.length !== new Set(ids).size) throw new Error("INVALID");
      const previous = await tx.adminAuditLog.findMany({
        where: { barberShopId: shop.id, action: "STOCK_INVOICE_RECEIVED" },
        select: { details: true },
      });
      if (previous.some(row => {
        const d = row.details;
        if (!d || typeof d !== "object" || Array.isArray(d)) return false;
        return (!!accessKey && d.accessKey === accessKey) ||
          (d.supplierCnpj === supplierCnpj && d.number === number && d.series === series);
      })) throw new Error("DUPLICATE");
      const items = ids.map((productId, i) => ({
        productId, productName: products.find(p => p.id === productId)!.name,
        quantity: quantities[i], unitCost: costs[i], ncm: ncms[i], cfop: cfops[i],
      }));
      const invoice = await tx.adminAuditLog.create({ data: {
        barberShopId: shop.id, action: "STOCK_INVOICE_RECEIVED", adminEmail: viewer.email,
        details: { number, series, accessKey, supplier, supplierCnpj, issuedOn, receivedOn,
          total, notes, unitId, unitName: unit.name, items,
          actorId: viewer.type === "TENANT" ? viewer.userId : null },
      } });
      if (xmlBase64 && xmlMeta) await tx.adminAuditLog.create({data:{ barberShopId:shop.id,adminEmail:viewer.email,action:"STOCK_INVOICE_XML_ARCHIVED",details:{invoiceId:invoice.id,unitId,issueDate:xmlMeta.issueDate,accessKey,xmlBase64} }});
      await tx.stockMovement.createMany({ data: items.map(item => ({
        barberShopId: shop.id, unitId, productId: item.productId, type: "IN" as const,
        quantity: item.quantity, reason: "NF entrada " + number + "/" + series + " [" + invoice.id + "]",
      })) });
    }, { isolationLevel: "Serializable" });
  } catch (error) {
    outcome = error instanceof Error && error.message === "DUPLICATE" ? "duplicada" :
      error instanceof Error && error.message === "INVALID" ? "invalido" : "erro";
    if (outcome === "erro") console.error("Failed to register stock invoice", error);
  }
  revalidatePath(base);
  revalidatePath(base + "/estoque");
  revalidatePath(base + "/estoque-balanco");
  revalidatePath(base + "/estoque-notas");
  redirect(target(outcome));
}
