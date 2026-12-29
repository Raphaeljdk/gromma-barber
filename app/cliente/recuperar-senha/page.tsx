import Link from "next/link";
import { getTenantSession } from "@/lib/tenant-auth";
import { getAdminSession } from "@/lib/auth";
import { GrommaLogo } from "@/components/gromma-logo";
import { PasswordRecoveryForm } from "@/components/password-recovery-form";
import { recoveryChannels } from "@/lib/password-recovery";
export const dynamic="force-dynamic";
export default async function RecoveryPage(){
  const loggedIn=Boolean(await getAdminSession()||await getTenantSession());
  return <main className="review-login"><section className="card review-login-card professional-login-card">
    <Link className="brand gromma-platform-brand" href="/" aria-label="GROMMA BARBER - início"><GrommaLogo/></Link>
    <div className="review-lock">SEGURANÇA DA CONTA</div><h1>Redefinir senha</h1>
    <p>O código será enviado somente ao e-mail ou celular informado no cadastro original da barbearia. A recuperação é exclusiva para a conta de proprietário.</p>
    {loggedIn?<p role="status">Saia da sua conta antes de iniciar a recuperação. <Link href="/cliente/login">Voltar ao login</Link></p>:<PasswordRecoveryForm channels={recoveryChannels()}/>}
  </section></main>;
}
