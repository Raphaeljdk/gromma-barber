import { isPendingGrommaContract } from "@/lib/contract-status";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { requireTenantAccess } from "@/lib/tenant-auth";
import { metaConnections } from "@/lib/gromma-ai/meta";
import { credentialContext, credentialKey, embeddedApproved, openMeta, sealMeta } from "@/lib/gromma-ai/meta-credentials";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const cookie = "gromma_meta_signup";
const origin = () => process.env.GROMMA_META_PUBLIC_ORIGIN || "https://gromma-barber.vercel.app";
const id = (v: unknown): v is string => typeof v === "string" && /^\d{5,30}$/.test(v);
const reply = (status: number, message: string, extra = {}) =>
  NextResponse.json({ message, ...extra }, { status, headers: { "Cache-Control": "no-store" } });

async function graph(path: string, token: string, params: Record<string,string> = {}, method = "GET") {
  const version = process.env.META_GRAPH_VERSION;
  if (!version || !/^v\d+\.\d+$/.test(version)) throw Error("CONFIG");
  const url = new URL("https://graph.facebook.com/" + version + "/" + path);
  for (const [k,v] of Object.entries(params)) url.searchParams.set(k,v);
  const res = await fetch(url, { method, headers: { Authorization: "Bearer " + token }, cache: "no-store", signal: AbortSignal.timeout(12000) });
  if (!res.ok) throw Error("GRAPH");
  return res.json();
}
export function GET() {
  // The SDK returns its short-lived code to the authenticated ERP page.
  // Never bind a tenant or accept tokens from an unauthenticated redirect.
  return reply(405, "Finalize a autorização na página Gromma I.A. do ERP.");
}
export async function POST(request: Request) {
  if (request.headers.get("origin") !== origin()) return reply(403,"Origem não autorizada.");
  if (!embeddedApproved()) return reply(403,"Aguardando aprovação da Meta.");
  if (Number(request.headers.get("content-length")) > 16000) return reply(413,"Solicitação inválida.");
  let b;
  try { const raw = await request.text(); if (raw.length > 16000) throw Error(); b = JSON.parse(raw); }
  catch { return reply(400,"Solicitação inválida."); }
  if (!b || typeof b.tenantCode !== "string" || b.tenantCode.length > 100) return reply(400,"Solicitação inválida.");
  const tenantCode = b.tenantCode.trim().toUpperCase();
  let viewer;
  try { viewer = await requireTenantAccess(tenantCode); } catch { return reply(401,"Entre novamente no ERP."); }
  const shop = await prisma.barberShop.findFirst({ where: { tenantCode, status: "APPROVED", accessReleased: true, isDemo: false }, select: { id: true, enabledFeatures: true } });
  if (!shop || (viewer.type === "TENANT" && (viewer.barberShopId !== shop.id || !["OWNER","MANAGER"].includes(viewer.role)))) return reply(403,"Sem permissão.");
  if (isPendingGrommaContract(shop.enabledFeatures)) return reply(403,"A conexão comercial estará disponível após a contratação de um plano.");
  const actor = viewer.type === "TENANT" ? viewer.userId : viewer.email;
  const jar = await cookies();
  const context = JSON.stringify(["gromma-meta-signup",shop.id,viewer.type,actor]);
  const appId = process.env.META_APP_ID;
  const appSecret = process.env.META_APP_SECRET;
  try {
    if (metaConnections().some(x=>x.shopId===shop.id)) return reply(409,"Conexão de homologação administrada pela Gromma.");
    if (b.action === "disconnect") {
      await prisma.grommaMetaConnection.deleteMany({where:{barberShopId:shop.id}});
      jar.delete(cookie);
      return reply(200,"Conexão desativada no ERP. Você também pode remover o acesso na Meta.");
    }
    credentialKey();
    if (!id(appId) || !appSecret || !id(process.env.META_EMBEDDED_SIGNUP_CONFIG_ID)) return reply(503,"Configuração Meta indisponível.");
    if (b.action === "start") {
      const nonce = randomBytes(32).toString("base64url");
      jar.set(cookie,sealMeta(JSON.stringify({nonce,exp:Date.now()+600000}),context),{httpOnly:true,secure:true,sameSite:"strict",path:"/api/meta/embedded-signup/callback",maxAge:600});
      return reply(200,"Autorização preparada.",{nonce});
    }
    if (b.action !== "finish" || typeof b.code !== "string" || !b.code || b.code.length > 8192 || !id(b.wabaId) || !id(b.phoneNumberId)) return reply(400,"Autorização incompleta.");
    const sealed = jar.get(cookie)?.value;
    jar.delete(cookie);
    if (!sealed) return reply(403,"Autorização expirada. Tente novamente.");
    let state;
    try { state = JSON.parse(openMeta(sealed,context)); } catch { return reply(403,"Autorização inválida."); }
    if (state.nonce !== b.nonce || state.exp < Date.now()) return reply(403,"Autorização expirada ou inválida.");
    if (metaConnections().some(x=>x.phoneNumberId===b.phoneNumberId || x.wabaId===b.wabaId)) return reply(409,"Conta já vinculada.");
    const existing = await prisma.grommaMetaConnection.findFirst({where:{OR:[{phoneNumberId:b.phoneNumberId},{wabaId:b.wabaId}],NOT:{barberShopId:shop.id}},select:{barberShopId:true}});
    if(existing) return reply(409,"Conta já vinculada.");
    const exchange = await graph("oauth/access_token",appId+"|"+appSecret,{client_id:appId,client_secret:appSecret,code:b.code});
    const token = exchange.access_token;
    if (typeof token !== "string" || token.length < 20) throw Error("TOKEN");
    const debug = (await graph("debug_token",appId+"|"+appSecret,{input_token:token})).data;
    const scopes = ["whatsapp_business_management","whatsapp_business_messaging"];
    if (!debug?.is_valid || String(debug.app_id)!==appId || !Array.isArray(debug.scopes) || !scopes.every(s=>debug.scopes.includes(s))) throw Error("PERMISSIONS");
    if (Array.isArray(debug.granular_scopes)) {
      for (const s of debug.granular_scopes) {
        if (scopes.includes(s.scope) && Array.isArray(s.target_ids) && s.target_ids.length && !s.target_ids.includes(b.wabaId)) throw Error("WABA_SCOPE");
      }
    }
    const phones = await graph(b.wabaId+"/phone_numbers",token,{fields:"id,display_phone_number",limit:"100"});
    const phone = Array.isArray(phones.data) ? phones.data.find((x:{id:string})=>x.id===b.phoneNumberId) : null;
    if (!phone || typeof phone.display_phone_number!=="string" || phone.display_phone_number.length>50) throw Error("PHONE");
    const expiries = [debug.expires_at,debug.data_access_expires_at].filter(x=>Number.isFinite(x)&&x>0).map(x=>x*1000);
    const expiresAt = expiries.length ? new Date(Math.min(...expiries)) : null;
    if (expiresAt && expiresAt.getTime()<=Date.now()) throw Error("EXPIRED");
    const encryptedToken = sealMeta(token,credentialContext(shop.id,b.wabaId,b.phoneNumberId));
    // Reserve WABA and phone exclusively before any Meta side effect. No number registration.
    const data = {phoneNumberId:b.phoneNumberId,wabaId:b.wabaId,displayPhone:phone.display_phone_number as string,encryptedToken,expiresAt,status:"PENDING"};
    await prisma.grommaMetaConnection.upsert({where:{barberShopId:shop.id},create:{barberShopId:shop.id,...data},update:data});
    const subscribed = await graph(b.wabaId+"/subscribed_apps",token,{},"POST");
    if(subscribed.success!==true) throw Error("SUBSCRIPTION");
    const verified = await graph(b.wabaId+"/subscribed_apps",token);
    if (!Array.isArray(verified.data) || !verified.data.some((x: {whatsapp_business_api_data?:{id?:string};id?:string})=>String(x.whatsapp_business_api_data?.id || x.id)===appId)) throw Error("SUBSCRIPTION");
    const activated = await prisma.grommaMetaConnection.updateMany({where:{barberShopId:shop.id,encryptedToken,status:"PENDING"},data:{status:"ACTIVE"}});
    if(activated.count!==1) return reply(409,"Conexão alterada. Tente novamente.");
    return reply(200,"Autorização e webhook vinculados. Valide o envio e recebimento antes de usar comercialmente.");
  } catch { return reply(400,"Não foi possível concluir a conexão. Confira a aprovação, as permissões e a conta na Meta."); }
}
