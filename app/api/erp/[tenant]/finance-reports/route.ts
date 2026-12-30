import {cnabReference} from "@/lib/bank-cnab";
import {prisma} from "@/lib/prisma";
import {requireTenantAccess} from "@/lib/tenant-auth";
import {readWorkspace} from "@/lib/erp-workspace";
import {hasStaffPermission} from "@/lib/role-permissions";
import {validFiscalDate} from "@/lib/fiscal-xml-export";
import {loadFiscalReport,fiscalColumns,fiscalRows} from "@/lib/accounting-fiscal-reports";
import {loadKardex,quantityText,money} from "@/lib/accounting-kardex";
import {entryBankAccount,entryPaymentMethod,matchesReceiptFilters} from "@/lib/internal-bank-ledger";
import {PAYMENT_LABELS,type PaymentMethod} from "@/lib/checkout";
import {downloadReport} from "@/lib/financial-report-files";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const reply=(message:string,status:number)=>new Response(message,{status,headers:{"Cache-Control":"private, no-store"}});
export async function GET(request:Request,{params}:{params:Promise<{tenant:string}>}){
 const {tenant}=await params,tenantCode=tenant.toUpperCase(),viewer=await requireTenantAccess(tenantCode);
 const shop=await prisma.barberShop.findUnique({where:{tenantCode},select:{id:true,enabledFeatures:true,status:true,accessReleased:true}});
 if(!shop||shop.status!=="APPROVED"||!shop.accessReleased||(viewer.type==="TENANT"&&viewer.barberShopId!==shop.id))return reply("Acesso negado",403);
 const ws=readWorkspace(shop.enabledFeatures);
 if(viewer.type==="TENANT"&&!hasStaffPermission(viewer.role,ws.rolePermissions,"VIEW_FINANCE"))return reply("Sem permissão",403);
 const q=new URL(request.url).searchParams,view=q.get("view")??"",format=q.get("format")??"",from=q.get("de")??"",to=q.get("ate")??"";
 if(!["pdf","xlsx","xml"].includes(format)||!validFiscalDate(from)||!validFiscalDate(to)||from>to)return reply("Período ou formato inválido",400);
 const names:Record<string,string>={despesas:"Despesas","contas-pagar":"Contas a pagar","contas-receber":"Borderô de contas a receber (controle interno)",cardex:"Kardex",entrada:"Relatório de NF-e de entrada",saida:"Relatório de NF-e de saída"};
 if(!Object.prototype.hasOwnProperty.call(names,view))return reply("Relatório inválido",400);
 let columns:string[],rows:string[][];
 if(view==="entrada"||view==="saida"){
  const result=await loadFiscalReport(shop.id,from,to,view);
  if(!result.configured)return reply("Configure o CNPJ da empresa ou filial.",422);
  if(result.truncated)return reply("Reduza o período",422);
  columns=fiscalColumns;rows=fiscalRows(result);
 }else if(view==="cardex"){
  const cat=q.get("categoria")??"";
  const result=await loadKardex({shopId:shop.id,workspace:ws,from,to,category:ws.stockCategories.includes(cat)?cat:"",view:"financeiro-cardex"});
  if(result.truncated)return reply("Reduza o período",422);
  columns=["Data","Produto","Categoria","Filial","Movimento","Quantidade","Saldo anterior","Saldo final","Custo estimado","Motivo"];
  rows=result.rows.map(m=>[m.date,m.product,m.category,m.unit,m.type,quantityText(m.quantityMilli),quantityText(m.openingMilli),quantityText(m.balanceMilli),money(m.estimatedCostCents),m.reason]);
 }else{
  const unit=q.get("filial")??"",category=q.get("categoria")??"",search=(q.get("busca")??"").trim().slice(0,100),status=q.get("status")??"";
  const account=q.get("conta")??"",method=q.get("modalidade")??"",receiptDate=view==="contas-receber"&&q.get("data")==="paid";
  const start=new Date(from+"T00:00:00-03:00"),end=new Date(to+"T23:59:59.999-03:00");
  const entries=await prisma.financialEntry.findMany({where:{barberShopId:shop.id,type:view==="contas-receber"?"RECEIVABLE":"PAYABLE",...(unit?{unitId:unit}:{}),...(category?{category}:{}),...(receiptDate?{status:"PAID",paidAt:{gte:start,lte:end}}:{OR:[{dueDate:{gte:start,lte:end}},{dueDate:null,createdAt:{gte:start,lte:end}}]} as const)},include:{unit:{select:{name:true}}},orderBy:receiptDate?[{paidAt:"asc"},{id:"asc"}]:[{dueDate:"asc"},{createdAt:"asc"},{id:"asc"}],take:10001});
  if(entries.length>10000)return reply("Reduza o período",422);
  columns=["Vencimento","Descrição","Categoria","Filial","Conta bancária","Modalidade","Valor (R$)","Status","Data de baixa"];
  const filtered=entries.filter(e=>matchesReceiptFilters(ws,e,account,method)&&(!["PENDING","PAID","CANCELED"].includes(status)||e.status===status)&&(!search||e.description.toLocaleLowerCase("pt-BR").includes(search.toLocaleLowerCase("pt-BR")))&&(q.get("taxas")!=="1"||(ws.financialEntryMetadata[e.id]?.feeAmount??0)>0));
  rows=filtered.map(e=>[(e.dueDate??e.createdAt).toLocaleDateString("pt-BR",{timeZone:"America/Sao_Paulo"}),e.description,e.category,e.unit?.name??"Geral",entryBankAccount(ws,e)?.name??"Sem conta",PAYMENT_LABELS[entryPaymentMethod(ws,e) as PaymentMethod]??"Não identificada",Number(e.amount).toFixed(2),e.status==="PAID"?"Pago":e.status==="PENDING"?"Pendente":"Cancelado",e.paidAt?.toLocaleDateString("pt-BR",{timeZone:"America/Sao_Paulo"})??""]);
  if(view==="contas-receber"){
   columns.push("Referência GROMMA CNAB");rows=rows.map((r,i)=>[...r,cnabReference(filtered[i].id)]);
  }
 }
 if(format==="pdf"&&rows.length>1000)return reply("O PDF permite até 1000 registros. Reduza o período ou exporte em Excel.",422);
 return downloadReport(format,names[view],from,to,columns,rows,"gromma-"+view+"-"+from+"-"+to);
}
