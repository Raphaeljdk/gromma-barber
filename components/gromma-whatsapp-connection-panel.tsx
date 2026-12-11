import { saveGrommaWhatsappOnboarding } from "@/app/erp/[tenant]/gromma-ai-actions";
import type { GrommaWhatsappOnboarding } from "@/lib/gromma-ai/whatsapp-onboarding";

type Props = {
  tenantCode: string;
  onboarding: GrommaWhatsappOnboarding | null;
  canEdit: boolean;
  saved: boolean;
  error: boolean;
};

export function GrommaWhatsappConnectionPanel({ tenantCode, onboarding, canEdit, saved, error }: Props) {
  return (
    <article className="card erp-workspace-card" id="gromma-ia-whatsapp" style={{ marginBottom: 18 }}>
      <div className="erp-card-title">
        <div>
          <span>Gromma I.A. / Integrações</span>
          <strong>Conectar WhatsApp da barbearia</strong>
        </div>
        <span className="badge pending">Aguardando autorização Meta</span>
      </div>
      <p className="small muted">
        O gestor fará a conexão pelo próprio Gromma. No fluxo final, uma janela protegida da Meta
        solicitará o login empresarial, a autorização e a confirmação do número, sem precisar acessar
        o Meta Developers.
      </p>
      {saved && <div className="notice erp-inline-notice success" role="status">Número salvo para preparar a conexão com a Meta.</div>}
      {error && <div className="notice erp-inline-notice error-notice" role="alert">Confira o telefone com código do país e sua permissão de acesso.</div>}
      <form action={saveGrommaWhatsappOnboarding} className="erp-compact-form">
        <input type="hidden" name="tenantCode" value={tenantCode} />
        <div className="grid grid-2">
          <label>
            <span className="label">Número comercial com DDI e DDD</span>
            <input className="input" name="phoneNumber" type="tel" inputMode="tel" autoComplete="tel"
              placeholder="+55 11 99999-9999" maxLength={30} required disabled={!canEdit}
              defaultValue={onboarding?.phoneNumber ?? ""} />
          </label>
          <label>
            <span className="label">Como a barbearia usa esse número?</span>
            <select className="select" name="mode" defaultValue={onboarding?.mode ?? "EXISTING_BUSINESS_APP"} disabled={!canEdit}>
              <option value="EXISTING_BUSINESS_APP">Já usa WhatsApp Business no celular</option>
              <option value="NEW_NUMBER">Número novo ou ainda não conectado</option>
            </select>
          </label>
        </div>
        <div className="notice erp-inline-notice" role="note">
          <strong>Próxima etapa: conexão oficial por Embedded Signup.</strong>{" "}
          {onboarding?.mode === "EXISTING_BUSINESS_APP"
            ? "A compatibilidade com o WhatsApp Business será verificada antes de qualquer migração."
            : "A Meta fará a verificação do número e solicitará as permissões necessárias."}
          {" "}O cadastro do número aqui não ativa mensagens nem altera a conta atual.
        </div>
        {canEdit
          ? <button className="btn" type="submit">Salvar número e preparar conexão</button>
          : <p className="small muted">Somente proprietários e gestores podem preparar esta conexão.</p>}
      </form>
      <div className="erp-stacked-list" style={{ marginTop: 12 }}>
        <div>
          <div><strong>1. Informar número</strong><span>{onboarding?.phoneNumber ?? "Pendente"}</span></div>
          <div><strong>2. Autorizar na Meta</strong><span>Pendente — integração Embedded Signup ainda não habilitada</span></div>
          <div><strong>3. Verificar e ativar atendimento</strong><span>Pendente — após autenticação e homologação</span></div>
        </div>
      </div>
      <small className="muted">Nenhum token é solicitado ou armazenado neste formulário. Não exclua sua conta WhatsApp Business para fazer esse cadastro.</small>
    </article>
  );
}
