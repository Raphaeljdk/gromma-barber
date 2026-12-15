import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import { brazilPhone } from "./policy";

export type MetaConnection={shopId:string;phoneNumberId:string;wabaId:string;accessToken:string};
// Server-only registry, provisioned by an administrator after verifying the WABA.
// No credentials are stored in tenant JSON or exposed to browser.
export function metaConnections():MetaConnection[]{
  try {
    const raw:unknown=JSON.parse(process.env.GROMMA_META_CONNECTIONS||"[]");
    if(!Array.isArray(raw))return [];
    const list=raw.filter((x):x is MetaConnection=>!!x&&typeof x.shopId==="string"&&/^\d+$/.test(x.phoneNumberId)&&/^\d+$/.test(x.wabaId)&&typeof x.accessToken==="string"&&x.accessToken.length>20);
    return list.filter(x=>list.filter(y=>y.shopId===x.shopId||y.phoneNumberId===x.phoneNumberId).length===1);
  }catch{return [];}
}
// Commercial credentials are never consulted until the explicit approval gate is open.
export async function resolvedMetaConnections(): Promise<MetaConnection[]> {
  const legacy = metaConnections();
  if (process.env.META_EMBEDDED_SIGNUP_APPROVED !== "true") return legacy;
  const { openMeta, credentialContext } = await import("./meta-credentials");
  const rows = await prisma.grommaMetaConnection.findMany({
    where: { status: "ACTIVE", OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
      barberShop: { status: "APPROVED", accessReleased: true } },
  });
  const result = [...legacy];
  for (const row of rows) {
    if (legacy.some(x => x.shopId === row.barberShopId || x.phoneNumberId === row.phoneNumberId || x.wabaId === row.wabaId)) continue;
    try {
      result.push({ shopId: row.barberShopId, phoneNumberId: row.phoneNumberId, wabaId: row.wabaId,
        accessToken: openMeta(row.encryptedToken, credentialContext(row.barberShopId, row.wabaId, row.phoneNumberId)) });
    } catch { /* fail closed on invalid ciphertext */ }
  }
  return result;
}
export async function sendMeta(connection:MetaConnection,to:string,payload:Record<string,unknown>){
  const version=process.env.META_GRAPH_VERSION;
  if(!version||!/^v\d+\.\d+$/.test(version))throw Error("META_GRAPH_VERSION");
  const response=await fetch("https://graph.facebook.com/"+version+"/"+connection.phoneNumberId+"/messages",{
    method:"POST",headers:{Authorization:"Bearer "+connection.accessToken,"Content-Type":"application/json"},
    body:JSON.stringify({messaging_product:"whatsapp",to,...payload}),signal:AbortSignal.timeout(10000)
  });
  if(!response.ok)throw Error("META_HTTP_"+response.status);
  const body=await response.json();
  if(typeof body.messages?.[0]?.id!=="string")throw Error("META_NO_ID");
  return body.messages[0].id as string;
}
export async function claimDelivery(shopId:string,key:string,kind:string){
  try{return await prisma.grommaAiDelivery.create({data:{barberShopId:shopId,key,kind}});}
  catch(e){if(e instanceof Prisma.PrismaClientKnownRequestError&&e.code==="P2002")return null;throw e;}
}
export async function finishDelivery(id:string,status:string,providerId?:string){
  await prisma.grommaAiDelivery.update({where:{id},data:{status,providerId}});
}
export async function findVerifiedCustomer(shopId:string,phone:string){
  // Format-insensitive; duplicate numbers are deliberately not treated as a verified identity.
  const matches=await prisma.$queryRaw<{id:string;name:string}[]>`
    SELECT id,name FROM "Customer" WHERE "barberShopId"=${shopId} AND active=true
    AND (regexp_replace(coalesce(phone,''),'[^0-9]','','g') IN (${phone},${phone.slice(2)})
      OR regexp_replace(coalesce(whatsapp,''),'[^0-9]','','g') IN (${phone},${phone.slice(2)})) LIMIT 2`;
  return {customer:matches.length===1?matches[0]:null,ambiguous:matches.length>1};
}
export function contactPhone(customer:{phone:string|null;whatsapp:string|null}){
  return brazilPhone(customer.whatsapp||customer.phone||"");
}
