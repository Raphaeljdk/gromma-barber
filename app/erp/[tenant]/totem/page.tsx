import {redirect} from "next/navigation";
import {requireTenantAccess} from "@/lib/tenant-auth";
export default async function TotemPage({params}:{params:Promise<{tenant:string}>}){
 const {tenant}=await params;const code=tenant.toUpperCase();await requireTenantAccess(code);redirect("/erp/"+encodeURIComponent(code)+"/totem-personalizacao");
}