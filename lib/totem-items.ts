import type {Prisma} from "@prisma/client";

export async function kioskCatalog(tx:Prisma.TransactionClient,barberShopId:string,unitId:string){
 const where={barberShopId,active:true};
 const [services,products,balances]=await Promise.all([
   tx.service.findMany({where,select:{id:true,name:true,price:true}}),
   tx.product.findMany({where,select:{id:true,name:true,salePrice:true}}),
   tx.stockMovement.groupBy({by:["productId","type"],where:{barberShopId,unitId},_sum:{quantity:true}})
 ]);
 const stock=new Map<string,number>();
 for(const row of balances)stock.set(row.productId,(stock.get(row.productId)??0)+(row.type==="OUT"?-1:1)*Number(row._sum.quantity));
 return [
  ...services.map(s=>({code:"SERVICE:"+s.id,name:s.name,price:Number(s.price)})),
  ...products.filter(p=>(stock.get(p.id)??0)>=1).map(p=>({code:"PRODUCT:"+p.id,name:p.name,price:Number(p.salePrice)}))
 ].sort((a,b)=>a.name.localeCompare(b.name,"pt-BR"));
}
export const requestKey=(command:{id:string;updatedAt:Date})=>"kiosk:"+command.id+":"+command.updatedAt.getTime();
