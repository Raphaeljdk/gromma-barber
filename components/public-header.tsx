import Link from "next/link";
import { GrommaLogo } from "@/components/gromma-logo";

export function PublicHeader() {
  return (
    <header className="public-header">
      <Link href="/" className="brand public-brand gromma-platform-brand" aria-label="GROMMA BARBER - início">
        <GrommaLogo />
      </Link>

      <nav className="desktop-nav" aria-label="Navegação principal">
        <Link href="/#contato">Contato</Link>
        <Link className="btn login-button" href="/login">Entrar</Link>
      </nav>

      <details className="mobile-nav">
        <summary aria-label="Abrir menu">
          <span>Menu</span>
          <span className="menu-icon" aria-hidden="true">☰</span>
        </summary>
        <div className="mobile-nav-panel">
          <Link href="/">Início</Link>
          <Link href="/#contato">Falar com nossa equipe</Link>
          <div className="mobile-nav-divider" />
          <Link className="mobile-login-link" href="/login">Entrar no GROMMA</Link>
        </div>
      </details>
    </header>
  );
}
