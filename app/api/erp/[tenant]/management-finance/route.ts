import {prisma} from "@/lib/prisma";
import {requireTenantAccess} from "@/lib/tenant-auth";
import {readWorkspace} from "@/lib/erp-workspace";
import {hasStaffPermission} from "@/lib/role-permissions";
import {loadManagementFinanceReport} from "@/lib/management-finance-report";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function GET(request:Request,{params}:{params:Promise<{tenant:string}>}){
 const {tenant}=await params,tenantCode=tenant.toUpperCase(),viewer=await requireTenantAccess(tenantCode);
 const shop=await prisma.barberShop.findUnique({where:{tenantCode},select:{id:true,status:true,accessReleased:true,enabledFeatures:true}});
 if(!shop||shop.status!=="APPROVED"||!shop.accessReleased||(viewer.type==="TENANT"&&viewer.barberShopId!==shop.id))return new Response("Acesso negado",{status:403});
 const ws=readWorkspace(shop.enabledFeatures);
 if(viewer.type==="TENANT"&&!hasStaffPermission(viewer.role,ws.rolePermissions,"VIEW_FINANCE"))return new Response("Sem permissão",{status:403});
 const q=Object.fromEntries(new URL(request.url).searchParams),r=await loadManagementFinanceReport(shop.id,ws,q.view??"",q);
 if(r.error)return new Response(r.error,{status:422});
 const cell=(value:string)=>'"'+(/^[\s]*[=+@-]/.test(value)?"'"+value:value).replace(/"/g,'""')+'"';
 const expenses=q.tipo==="despesas"&&q.view==="rel-fin-faturamento";
 return new Response("\uFEFF"+[expenses?r.expenseColumns:r.columns,...(expenses?r.expenseRows:r.rows).map(row=>row.cells)].map(row=>row.map(cell).join(";")).join("\r\n"),{headers:{"Content-Type":"text/csv; charset=utf-8","Content-Disposition":expenses?'attachment; filename="gromma-despesas.csv"':'attachment; filename="gromma-relatorio.csv"',"Cache-Control":"private, no-store"}});
}
