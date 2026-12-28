import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { PublicHeader } from "@/components/public-header";
import { selfSignupPilotEnabled } from "@/lib/pilot-registration";

export default function HomePage() {
  const pilot = selfSignupPilotEnabled();
  return (
    <main className="home-page enterprise-home">
      <div className="container enterprise-home-container">
        <PublicHeader />
        <section className="hero hero-wide hero-premium enterprise-hero">
          <div className="hero-copy">
            <div className="home-kicker">Gestão para barbearias</div>
            <h1>Do primeiro corte ao fechamento.</h1>
            <p className="home-lead">
              Organize os horários da equipe, acompanhe cada comanda e confira o caixa do dia na Gromma.
            </p>
            <div className="actions home-actions">
              <Link className="btn home-primary-cta" href="/cadastro">
                {pilot ? "Criar conta" : "Solicitar acesso"} <ArrowRight size={16} />
              </Link>
              <Link className="btn secondary home-secondary-cta" href="/login">Entrar na Gromma</Link>
              {pilot && <Link className="btn secondary home-secondary-cta" href="/planos">Conhecer planos</Link>}
            </div>
          </div>

          <aside className="home-presentation-wrap" aria-label="Etapas do atendimento">
            <div className="card hero-card enterprise-hero-card home-presentation-card">
              <div className="eyebrow">Na barbearia</div>
              <ol className="studio-steps">
                <li><span aria-hidden="true">01</span><div><h2>Agenda</h2><p>Encontre um horário livre com o barbeiro escolhido.</p></div></li>
                <li><span aria-hidden="true">02</span><div><h2>Comanda</h2><p>Registre o corte, a barba e os produtos que o cliente levou.</p></div></li>
                <li><span aria-hidden="true">03</span><div><h2>Caixa</h2><p>Confira o total e registre a forma de pagamento.</p></div></li>
              </ol>
            </div>
          </aside>
        </section>

        <section id="contato" className="section-block enterprise-contact">
          <div className="card grid home-contact-card">
            <div>
              <div className="eyebrow">Contato comercial</div>
              <h2>Quer testar na sua barbearia?</h2>
              <p>{pilot ? "Crie sua conta e configure sua barbearia. A contratação dos planos estará disponível separadamente." : "Cadastre sua unidade para que a equipe da Gromma avalie a solicitação de acesso."}</p>
            </div>
            <Link className="btn" href="/cadastro">Cadastrar barbearia <ArrowRight size={16} /></Link>
          </div>
        </section>
      </div>
    </main>
  );
}

