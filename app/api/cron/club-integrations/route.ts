import {timingSafeEqual} from "node:crypto";
import {runClubIntegrations} from "@/lib/club-integration-runner";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export const maxDuration=60;
export async function GET(request:Request){
 const secret=process.env.CRON_SECRET??"";
 const expected=Buffer.from("Bearer "+secret),actual=Buffer.from(request.headers.get("authorization")??"");
 if(secret.length<32||expected.length!==actual.length||!timingSafeEqual(expected,actual))return new Response("Unauthorized",{status:401});
 try{return Response.json(await runClubIntegrations(),{headers:{"Cache-Control":"private, no-store"}});}
 catch{return Response.json({error:"Falha no processamento"},{status:500});}
}
