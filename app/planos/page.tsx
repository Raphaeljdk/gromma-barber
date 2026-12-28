import Link from "next/link";
import { PublicHeader } from "@/components/public-header";
import { GrommaPlanCatalog } from "@/components/gromma-plan-catalog";

export default function PlanosPage() {
  return <main className="container page-space">
    <PublicHeader />
    <section className="intro-block compact commercial-contact-intro">
      <h1>Planos Gromma</h1>
      <p>Conheça as opções de contratação. O pagamento online ainda não está disponível.</p>
    </section>
    <GrommaPlanCatalog />
    <div className="actions"><Link className="btn" href="/cadastro">Criar conta</Link><Link className="btn secondary" href="/cliente/login">Entrar</Link></div>
  </main>;
}
