import { NextResponse } from "next/server";
import { pricingActor, loadPricingData, executePricing } from "@/lib/pricing/server";
import { PricingError } from "@/lib/pricing/engine";
import { revalidatePath } from "next/cache";
export const dynamic="force-dynamic";
type Context={params:Promise<{tenant:string}>};
const reply=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
function error(e:unknown){
  if(e instanceof PricingError)return reply({error:e.message},422);
  // Preserve Next's auth redirect; don't turn it into a successful response.
  if(e&&typeof e==="object"&&"digest" in e&&String(e.digest).startsWith("NEXT_REDIRECT"))throw e;
  if(e&&typeof e==="object"&&"code" in e&&["P2002","P2034"].includes(String(e.code)))return reply({error:"Os dados foram alterados. Recarregue e tente novamente."},409);
  console.error("pricing request failed",e instanceof Error?e.name:"unknown");
  return reply({error:"Não foi possível concluir a operação."},500);
}
export async function GET(request:Request,{params}:Context){
  try{const {tenant}=await params;const actor=await pricingActor(tenant);const query=new URL(request.url).searchParams;
    const data=await loadPricingData(actor,query.get("unitId")??"",query.get("period")??"");
    if(query.get("export")==="csv"){
      if(!actor.rights.includes("EXPORT_PRICING"))return reply({error:"Exportação não autorizada."},403);
      const csv=(v:unknown)=>{const s=String(v??"");return '"'+(/^[=+\-@\t\r]/.test(s)?"'":"")+s.replaceAll('"','""')+'"';};
      const rows=data.services.filter(s=>(!query.get("search")||s.name.toLowerCase().includes(query.get("search")!.toLowerCase()))&&(!query.get("category")||s.category===query.get("category"))&&(!query.get("status")||(s.result?.status??"NAO_ANALISADO")===query.get("status")));
      const lines=[["Serviço","Categoria","Preço atual","Custo estimado","Preço ideal","Margem estimada (%)","Status"],...rows.map(s=>[s.name,s.category,s.price,s.result?.baseCost,s.result?.ideal,s.result?.margin,s.result?.status??"NAO_ANALISADO"])];
      return new Response("\uFEFF"+lines.map(row=>row.map(csv).join(";")).join("\r\n"),{headers:{"Content-Type":"text/csv; charset=utf-8","Content-Disposition":'attachment; filename="gromma-precificacao-'+data.period+'.csv"',"Cache-Control":"private, no-store"}});
    }
    return reply(data);
  }catch(e){return error(e);}
}
export async function POST(request:Request,{params}:Context){
  try{
    if(!request.headers.get("content-type")?.startsWith("application/json"))return reply({error:"Formato inválido."},415);
    const origin=request.headers.get("origin");
    if(origin&&new URL(origin).host!==new URL(request.url).host)return reply({error:"Origem não autorizada."},403);
    const {tenant}=await params;const actor=await pricingActor(tenant);
    const body=await request.text();if(body.length>180000)return reply({error:"Solicitação extensa demais."},413);
    let parsed:unknown;try{parsed=JSON.parse(body);}catch{return reply({error:"JSON inválido."},400);}
    const result=await executePricing(actor,parsed);
    if(parsed&&typeof parsed==="object"&&"action" in parsed&&["service-approve","plan-approve","package-approve"].includes(String(parsed.action))){
      revalidatePath("/erp/"+encodeURIComponent(tenant));
      revalidatePath("/erp/"+encodeURIComponent(tenant)+"/servicos");
      revalidatePath("/erp/"+encodeURIComponent(tenant)+"/agenda");
    }
    return reply(result);
  }catch(e){return error(e);}
}
