import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import ShopForm from "./shop-form";

export default async function NewShop() {
  await requireAdmin();
  return <section className="admin-executive-page" style={{maxWidth:940,marginInline:"auto"}}>
    <Link href="/admin/barbearias">← Barbearias</Link>
    <header className="page-head"><div><div className="eyebrow">Administração Gromma</div>
    <h1>Criar barbearia</h1><p>Cadastre a empresa e o responsável. Na próxima etapa você poderá liberar o acesso.</p></div></header>
    <ShopForm/>
  </section>;
}