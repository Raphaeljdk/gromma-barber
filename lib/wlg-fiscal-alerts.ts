import { prisma } from "@/lib/prisma";
import { readWlgProtocols, WLG_PROTOCOL_KIND } from "@/lib/wlg-fiscal-protocol";

// Only persisted production returns may trigger a rejection alert; never draft or homologation data.
export async function loadFiscalRejections(shopId:string, unitIds:string[]) {
 if(!unitIds.length)return [];
 const records=await prisma.centralItem.findMany({where:{shop:shopId,kind:WLG_PROTOCOL_KIND},orderBy:{created:"desc"},take:200,select:{subject:true,data:true}});
 if(!records.length)return [];
 const commands=await prisma.serviceCommand.findMany({where:{barberShopId:shopId,unitId:{in:unitIds},id:{in:records.map(r=>r.subject)},status:"CLOSED"},select:{id:true,unitId:true}});
 const byCommand=new Map(commands.map(c=>[c.id,c]));
 return records.flatMap(record=>{
  const command=byCommand.get(record.subject);if(!command)return [];
  const rejected=readWlgProtocols(record.data,command.unitId,command.id).filter(d=>d.environment==="production"&&(d.status==="REJECTED"||d.status==="DENIED"));
  return rejected.length?[{commandId:command.id,unitId:command.unitId,count:rejected.length}]:[];
 });
}
