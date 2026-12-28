import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { loadFiscalRejections } from "@/lib/wlg-fiscal-alerts";
import styles from "./wlg-fiscal.module.css";

// Rendered only for owners on the ERP server. No personal data or raw provider payload is exposed.
export async function WlgFiscalRejectionAlert({tenantCode,shopId,unitIds}:{tenantCode:string;shopId:string;unitIds:string[]}) {
 const alerts=await loadFiscalRejections(shopId,unitIds);
 if(!alerts.length)return null;
 const count=alerts.reduce((sum,row)=>sum+row.count,0);
 return <Link className={styles.ownerAlert} href={"/erp/"+encodeURIComponent(tenantCode)+"/financeiro-gromma-nf?fiscalTab=processamento&fiscalAlert=1&fiscalUnit="+encodeURIComponent(alerts[0].unitId)} aria-label={count+" documentos fiscais rejeitados ou negados recentes — revisar"} title="Rejeições fiscais recentes"><AlertTriangle size={19} aria-hidden="true"/><span>{count} {count===1?"rejeição":"rejeições"}</span></Link>;
}
