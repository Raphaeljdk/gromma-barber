import { safeEqual } from "@/lib/gromma-ai/policy";
import { runGrommaAutomations } from "@/lib/gromma-ai/automation-runner";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export const maxDuration=60;
export async function GET(request:Request){
 const secret=process.env.CRON_SECRET||"";
 if(secret.length<32||!safeEqual(request.headers.get("authorization")||"","Bearer "+secret))return new Response("Unauthorized",{status:401});
 try{return Response.json(await runGrommaAutomations(),{headers:{"Cache-Control":"no-store"}});}
 catch{return Response.json({error:"Falha ao processar automações"},{status:500});}
}
