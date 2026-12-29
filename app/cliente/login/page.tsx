import { LoginPassword } from "@/components/login-password";
import Link from "next/link";
import { GrommaLogo } from "@/components/gromma-logo";
import { BackButton } from "@/components/back-button";
import { loginTenant } from "../actions";
import { selfSignupPilotEnabled } from "@/lib/pilot-registration";

export default async function ClientLogin({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const qs = await searchParams;
  const pilot = selfSignupPilotEnabled();

  return (
    <main className="review-login">
      <section className="card review-login-card professional-login-card">
        <div className="login-topbar">
          <BackButton fallback="/login" label="Voltar" />
          <Link href="/" className="login-home-link">Início</Link>
        </div>

        <Link href="/" className="brand gromma-platform-brand" aria-label="GROMMA BARBER - início"><GrommaLogo /></Link>
        <div className="review-lock">PORTAL DO CLIENTE</div>
        <h1>Entrar no ERP</h1>
        <p>Use seu e-mail e sua senha para acessar o ambiente isolado da sua barbearia.</p>

        {qs.cadastro === "sucesso" && <div className="notice" role="status">Conta criada e liberada! Entre com seu e-mail e senha.</div>}

        {qs.erro === "credenciais" && (
          <div className="notice error-notice">E-mail ou senha inválidos.</div>
        )}

        <form action={loginTenant} className="grid review-form">
          <label>
            <span className="label">E-mail</span>
            <input className="input" type="email" name="email" autoComplete="username" required />
          </label>
          <label>
            <span className="label">Senha</span>
          <LoginPassword/>
          </label>
          {qs.erro==="codigo" && <div role="alert">Informe um código de uso único válido e repita a senha.</div>}
          <details open={qs.erro==="codigo"}><summary>Verificação em duas etapas</summary><label>Código de uso único<input className="input" name="code" autoComplete="one-time-code" /></label></details>
          <Link href="/cliente/recuperar-senha">Esqueci minha senha</Link>
          <button className="btn full" type="submit">Entrar no sistema</button>
        </form>

        <div className="review-security">
          <span>✓ Ambiente isolado por empresa</span>
          <span>✓ Recursos por plano</span>
          <span>✓ Sessão protegida</span>
        </div>

        <div className="login-footer-nav">
          <Link href="/login">Outros acessos</Link>
          <Link href="/cadastro">{pilot ? "Criar conta" : "Cadastrar barbearia"}</Link>
        </div>
      </section>
    </main>
  );
}

