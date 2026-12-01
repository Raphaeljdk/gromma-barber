export function FinanceReportLinks({tenantCode,view,from,to,filters={}}:{tenantCode:string;view:string;from:string;to:string;filters?:Record<string,string>}){
 const url="/api/erp/"+encodeURIComponent(tenantCode)+"/finance-reports?";
 const q=new URLSearchParams({...filters,view,de:from,ate:to});
 return <div style={{display:"flex",flexWrap:"wrap",gap:8}}>{["pdf","xlsx","xml"].map((format,i)=><a key={format} className="btn secondary" href={url+q.toString()+"&format="+format}>{["Exportar PDF","Exportar Excel","Exportar XML do relatório"][i]}</a>)}</div>;
}
