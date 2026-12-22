import {display} from "@/lib/central";
import {notFound} from "next/navigation";
import {prisma} from "@/lib/prisma";
import {accessTotem,catalog} from "@/lib/totem-booking";
import {dayKey} from "@/lib/customer-reports-model";
import {PublicTotemFlow} from "@/components/public-totem-flow";
export const dynamic="force-dynamic";
export const metadata={title:"Totem · Autoatendimento",robots:{index:false,follow:false},referrer:"no-referrer"};
export default async function PublicTotem({params}:{params:Promise<{tenant:string;unit:string;token:string}>}){
 const {tenant,unit,token}=await params,access={tenant:tenant.toUpperCase(),unit,token};
 const c=await accessTotem(prisma,access).catch(()=>null);if(!c)notFound();
 const {name,welcome,logo,accent,background,text,logoPosition,logoSize,backgroundMode,backgroundEnd,gradientAngle,surface,buttonText}=c.cfg;
 return <PublicTotemFlow display={await display(c.shop.id,unit)} access={access} brand={{layout:c.cfg.layout,name:name||c.shop.tradeName,welcome,logo,accent,background,text,logoPosition,logoSize,backgroundMode,backgroundEnd,gradientAngle,surface,buttonText,branch:c.branch.name}} catalog={await catalog(prisma,c)} today={dayKey(new Date())}/>;
}
