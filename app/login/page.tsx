import { LoginPassword } from "@/components/login-password";
import Link from "next/link";
import { GrommaLogo } from "@/components/gromma-logo";
import { PublicHeader } from "@/components/public-header";
import { loginAdmin } from "@/app/admin/login/actions";
import { loginTenant } from "@/app/cliente/actions";
import { selfSignupPilotEnabled } from "@/lib/pilot-registration";

export default function LoginPage() {
  const pilot = selfSignupPilotEnabled();
  return (
    <main className="container page-space login-hub-page">
      <PublicHeader />

      <section className="login-hub-hero">
        <div className="eyebrow">Acesso ao GROMMA</div>
        <h1>Entre no seu ambiente.</h1>
        <p>
          Escolha o acesso da sua barbearia ou da administração da Gromma.
        </p>
      </section>

      <section className="login-choice-grid login-choice-grid-two login-forms-grid">
        <article className="card login-choice-card login-form-card featured">
          <div className="login-choice-icon">B</div>
          <div>
            <div className="eyebrow">Área do cliente</div>
            <h2>Minha barbearia</h2>
            <p>Acesse a agenda, os clientes e o caixa da sua unidade.</p>
          </div>

          <form action={loginTenant} className="grid embedded-login-form">
            <label>
              <span className="label">E-mail</span>
              <input className="input" name="email" type="email" autoComplete="username" required />
            </label>
            <label>
              <span className="label">Senha</span>
              <LoginPassword/>
            </label>
            <button className="btn full" type="submit">Entrar como cliente</button>
          </form>

          <Link className="login-secondary-link" href="/cliente/login">
            Abrir só o acesso da barbearia
          </Link>
          {pilot && <Link className="btn secondary full" href="/cadastro">Criar minha conta grátis</Link>}
        </article>

        <article className="card login-choice-card login-form-card admin-choice-card">
          <div className="gromma-login-mark"><GrommaLogo variant="mark" /></div>
          <div>
            <div className="eyebrow">Gestão da plataforma</div>
            <h2>Administração GROMMA</h2>
            <p>Acesso reservado à equipe que administra a plataforma.</p>
          </div>

          <form action={loginAdmin} className="grid embedded-login-form">
            <label>
              <span className="label">E-mail administrativo</span>
              <input className="input" name="email" type="email" autoComplete="username" required />
            </label>
            <label>
              <span className="label">Senha</span>
              <LoginPassword/>
            </label>
            <button className="btn secondary full admin-hub-submit" type="submit">
              Entrar como administrador
            </button>
          </form>

          <Link className="login-secondary-link" href="/admin/login">
            Abrir só o acesso administrativo
          </Link>
        </article>
      </section>

      <div className="login-hub-footer">
        <Link href="/">← Voltar para o site</Link>
        <Link href="/cadastro">Falar com nossa equipe</Link>
      </div>
    </main>
  );
}

