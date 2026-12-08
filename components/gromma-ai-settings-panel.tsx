import type { GrommaAiSettings } from "@/lib/gromma-ai/barbershop-settings";
import { GROMMA_AI_AUTOMATIONS } from "@/lib/gromma-ai/barbershop-settings";
import { saveGrommaAiSettings } from "@/app/erp/[tenant]/gromma-ai-actions";

type Props = { tenantCode: string; settings: GrommaAiSettings; canEdit: boolean; saved: boolean; error: boolean };

export function GrommaAiSettingsPanel({ tenantCode, settings, canEdit, saved, error }: Props) {
  return (
    <article className="card erp-workspace-card" id="gromma-ia-configuracoes" style={{ marginBottom: 18 }}>
      <div className="erp-card-title">
        <div><span>Gromma I.A. / Configurações da barbearia</span><strong>Personalize sua atendente virtual</strong></div>
        <span className="badge pending">Integração Meta pendente</span>
      </div>
      <p className="small muted">As preferências são exclusivas desta barbearia e ficam salvas no ERP. Ativar uma opção abaixo apenas prepara a configuração: nenhum envio automático, consumo de créditos ou agendamento por IA será iniciado antes da homologação.</p>
      {saved && <div role="status" className="notice erp-inline-notice success">Configurações do Gromma I.A. salvas com sucesso.</div>}
      {error && <div role="alert" className="notice erp-inline-notice error-notice">Não foi possível salvar. Confira os campos e suas permissões.</div>}
      <form action={saveGrommaAiSettings} className="erp-compact-form">
        <input type="hidden" name="tenantCode" value={tenantCode} />
        <div className="grid grid-2">
          <label><span className="label">Nome da atendente</span>
            <input className="input" name="assistantName" maxLength={60} required defaultValue={settings.assistantName} disabled={!canEdit} placeholder="Ex.: Gromma" />
          </label>
          <label><span className="label">Estilo de conversa</span>
            <select className="select" name="tone" defaultValue={settings.tone} disabled={!canEdit}>
              <option value="friendly">Amigável e humanizado</option>
              <option value="professional">Profissional</option>
              <option value="casual">Descontraído</option>
              <option value="direct">Direto e objetivo</option>
            </select>
          </label>
        </div>
        <label><span className="label">Saudação da assistente</span>
          <textarea className="textarea" name="welcomeMessage" required maxLength={500} rows={2} defaultValue={settings.welcomeMessage} disabled={!canEdit} placeholder="Olá! Como posso ajudar?" />
        </label>
        <label><span className="label">Descrição da barbearia</span>
          <textarea className="textarea" name="businessDescription" maxLength={1600} rows={3} defaultValue={settings.businessDescription} disabled={!canEdit} placeholder="Serviços, diferenciais e orientações comerciais" />
        </label>
        <label><span className="label">Promoções e informações adicionais</span>
          <textarea className="textarea" name="promotions" maxLength={1200} rows={2} defaultValue={settings.promotions} disabled={!canEdit} placeholder="Descreva apenas ofertas que realmente estão em vigor" />
        </label>
        <div className="grid grid-2">
          <label><span className="label">Atraso máximo do cliente (minutos)</span>
            <input className="input" name="maximumLateMinutes" type="number" min={0} max={120} step={1} required defaultValue={settings.maximumLateMinutes} disabled={!canEdit} />
          </label>
          <label><span className="label">Quem será avisado sobre atrasos?</span>
            <select className="select" name="lateNoticeTo" defaultValue={settings.lateNoticeTo} disabled={!canEdit}>
              <option value="professional">Profissional responsável</option>
              <option value="reception">Recepção</option>
              <option value="manager">Gestão da barbearia</option>
            </select>
          </label>
        </div>
        <label><span className="label">Mensagem de transferência para a equipe</span>
          <textarea className="textarea" name="humanHandoffMessage" required maxLength={450} rows={2} defaultValue={settings.humanHandoffMessage} disabled={!canEdit} />
        </label>
        <label><span className="label">Instruções adicionais de atendimento</span>
          <textarea className="textarea" name="customInstructions" maxLength={2000} rows={3} defaultValue={settings.customInstructions} disabled={!canEdit} placeholder="Ex.: priorize um atendimento cordial e sempre confirme antes de remarcar" />
        </label>
        <details>
          <summary style={{ cursor: "pointer", fontWeight: 750, padding: "12px 0" }}>Funcionalidades e automações da IA</summary>
          <p className="small muted">Estas opções serão respeitadas pelo motor de IA após sua ativação. Não autorizam disparos nesta versão.</p>
          <div className="erp-stacked-list">
            {GROMMA_AI_AUTOMATIONS.map(item => (
              <label key={item.key} style={{ display: "flex", alignItems: "flex-start", gap: 12, cursor: canEdit ? "pointer" : "default", padding: "10px 0" }}>
                <input type="checkbox" name={"automation_" + item.key} defaultChecked={settings.automations[item.key]} disabled={!canEdit} style={{ marginTop: 4 }} />
                <span><strong style={{ display: "block" }}>{item.label}</strong><small className="muted">{item.detail}</small></span>
              </label>
            ))}
          </div>
        </details>
        <p className="small muted">Serviços, profissionais, valores e planos serão consultados no próprio ERP; não é necessário cadastrá-los novamente. Não inclua senhas, chaves de API nem dados sensíveis nas instruções.</p>
        {canEdit
          ? <button className="btn" type="submit">Salvar configurações da barbearia</button>
          : <p className="small muted">Somente proprietários e gestores podem editar estas configurações.</p>}
      </form>
      <small className="muted">{settings.updatedAt ? "Última atualização: " + new Date(settings.updatedAt).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "Ainda não personalizado."}</small>
    </article>
  );
}
