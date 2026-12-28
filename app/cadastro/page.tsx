import Link from "next/link";
import { PublicHeader } from "@/components/public-header";
import { registerBarberShop } from "./actions";
import { selfSignupPilotEnabled } from "@/lib/pilot-registration";
import { PilotForm } from "./pilot-form";

export default async function CadastroPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const qs = await searchParams;
  if (selfSignupPilotEnabled()) {
    return <main className="container page-space">
      <PublicHeader />
      <section className="intro-block compact commercial-contact-intro">
        <div className="eyebrow">Piloto de testes · Sem cobrança</div>
        <h1>Crie sua barbearia na Gromma.</h1>
        <p>Crie sua conta de proprietário e comece a configurar sua unidade imediatamente. Não é necessário aguardar aprovação nem informar dados de pagamento.</p>
      </section>
      <PilotForm />
    </main>;
  }
  return (
    <main className="container page-space">
      <PublicHeader />

      <section className="intro-block compact commercial-contact-intro">
        <div className="eyebrow">Cadastro da barbearia</div>
        <h1>Cadastre sua barbearia.</h1>
        <p>Preencha os dados para solicitar acesso à fase de testes. A liberação é feita pela administração, sem contratação ou cobrança online.</p>
      </section>

      {qs.sucesso && <div className="notice form-notice">Cadastro recebido. Aguarde a liberação de acesso pela administração.</div>}
      {qs.erro === "dados" && <div className="notice form-notice">Revise os campos obrigatórios e tente novamente.</div>}
      {qs.erro === "documento" && <div className="notice form-notice">Este CPF/CNPJ já possui um cadastro.</div>}
      {qs.erro === "banco" && (
        <div className="notice error-notice form-notice">
          Não foi possível conectar ao banco neste momento. Nenhum cadastro incompleto foi salvo. Tente novamente em instantes.
        </div>
      )}

      <form action={registerBarberShop} className="card grid signup-form">
        <div className="grid grid-2">
          <label><span className="label">Nome da barbearia *</span><input className="input" name="tradeName" required /></label>
          <label><span className="label">Razão social</span><input className="input" name="legalName" /></label>
          <label><span className="label">CPF/CNPJ *</span><input className="input" name="document" required /></label>
          <label><span className="label">Responsável *</span><input className="input" name="ownerName" required /></label>
          <label><span className="label">E-mail *</span><input className="input" type="email" name="email" required /></label>
          <label><span className="label">Telefone *</span><input className="input" name="phone" required /></label>
          <label><span className="label">WhatsApp</span><input className="input" name="whatsapp" /></label>
          <label><span className="label">Cidade *</span><input className="input" name="city" required /></label>
          <label><span className="label">UF *</span><input className="input" name="state" maxLength={2} required /></label>
        </div>

        <label><span className="label">Endereço</span><input className="input" name="address" /></label>

        <button className="btn" type="submit">Solicitar cadastro</button>
      </form>
    </main>
  );
}

