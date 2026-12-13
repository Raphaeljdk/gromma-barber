import { createHmac, timingSafeEqual } from "node:crypto";

export function validMetaSignature(raw: string, signature: string | null, secret: string) {
  if (!secret || !signature || !/^sha256=[0-9a-f]{64}$/.test(signature)) return false;
  const expected = "sha256=" + createHmac("sha256", secret).update(raw).digest("hex");
  return timingSafeEqual(Buffer.from(expected), Buffer.from(signature));
}
export function metaConfig() {
  const tenantCode = process.env.WHATSAPP_TENANT_CODE?.trim().toUpperCase();
  const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  const wabaId = process.env.WHATSAPP_BUSINESS_ACCOUNT_ID?.trim();
  const token = process.env.WHATSAPP_ACCESS_TOKEN?.trim();
  const secret = process.env.META_APP_SECRET?.trim();
  const verify = process.env.WHATSAPP_VERIFY_TOKEN?.trim();
  const version = process.env.META_GRAPH_API_VERSION?.trim();
  if (!tenantCode || !phoneId || !wabaId || !token || !secret || !verify || !version ||
      !/^v\d+\.\d+$/.test(version) || !/^\d+$/.test(phoneId) || !/^\d+$/.test(wabaId)) return null;
  return {tenantCode,phoneId,wabaId,token,secret,verify,version};
}
export async function sendMetaText(config: NonNullable<ReturnType<typeof metaConfig>>, phone:string, text:string) {
  const res=await fetch(`https://graph.facebook.com/${config.version}/${config.phoneId}/messages`,{
    method:"POST",headers:{Authorization:"Bearer "+config.token,"Content-Type":"application/json"},
    body:JSON.stringify({messaging_product:"whatsapp",recipient_type:"individual",to:phone,type:"text",text:{body:text.slice(0,1500)}}),
    signal:AbortSignal.timeout(10000)
  });
  if (!res.ok) throw new Error("META_SEND_FAILED");
}
type RecordValue = Record<string,unknown>;
const record = (x:unknown):RecordValue => x && typeof x==="object" && !Array.isArray(x)?x as RecordValue:{};
const array = (x:unknown):unknown[] => Array.isArray(x)?x:[];
export function extractMessages(payload:unknown,wabaId:string,phoneId:string) {
  const root=record(payload);
  const result: {id:string;phone:string;text:string;timestamp:Date;unsupported:boolean}[]=[];
  if(root.object!=="whatsapp_business_account") return result;
  for(const e of array(root.entry)){
    const entry=record(e); if(entry.id!==wabaId) continue;
    for(const c of array(entry.changes)){
      const change=record(c), value=record(change.value);
      if(change.field!=="messages" || record(value.metadata).phone_number_id!==phoneId) continue;
      for(const m of array(value.messages)){
        const msg=record(m); const phone=msg.from,id=msg.id,stamp=Number(msg.timestamp)*1000;
        if(typeof phone!=="string" || !/^55[1-9]\d{9,10}$/.test(phone) || typeof id!=="string" || !id || id.length>255 || !Number.isFinite(stamp) || stamp>Date.now()+60000) continue;
        const body=record(msg.text).body;
        const unsupported=msg.type!=="text" || typeof body!=="string" || !body.trim() || body.length>1200;
        result.push({id,phone,text:unsupported?"[Mensagem não textual ou longa]":(body as string).trim(),timestamp:new Date(stamp),unsupported});
      }
    }
  }
  return result.sort((a,b)=>a.timestamp.getTime()-b.timestamp.getTime());
}
