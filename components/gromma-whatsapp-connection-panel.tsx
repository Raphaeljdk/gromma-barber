import { saveGrommaWhatsappOnboarding } from "@/app/erp/[tenant]/gromma-ai-actions";
import type { GrommaWhatsappOnboarding } from "@/lib/gromma-ai/whatsapp-onboarding";
import { prisma } from "@/lib/prisma";
import { metaConnections } from "@/lib/gromma-ai/meta";
import { embeddedApproved, credentialKey } from "@/lib/gromma-ai/meta-credentials";
import { GrommaMetaSignupButton } from "./gromma-meta-signup-button";
import { MessageCircle, ShieldCheck } from "lucide-react";

type Props = { shopId:string; tenantCode:string; onboarding:GrommaWhatsappOnboarding|null; canEdit:boolean; saved:boolean; error:boolean };

export async function GrommaWhatsappConnectionPanel({shopId,tenantCode,onboarding,canEdit,saved,error}:Props){
  const approved=embeddedApproved();
  const legacy=metaConnections().find(x=>x.shopId===shopId);
  const appId=process.env.META_APP_ID || "";
  const configId=process.env.META_EMBEDDED_SIGNUP_CONFIG_ID || "";
  const version=process.env.META_GRAPH_VERSION || "";
  let configured=false;
  try{credentialKey();configured=/^\d+$/.test(appId)&&/^\d+$/.test(configId)&&/^v\d+\.\d+$/.test(version)&&!!process.env.META_APP_SECRET;}catch{}
  const row=approved&&!legacy?await prisma.grommaMetaConnection.findUnique({where:{barberShopId:shopId},select:{displayPhone:true,status:true,expiresAt:true}}):null;
  const connected=row?.status==="ACTIVE"&&(!row.expiresAt||row.expiresAt>new Date());
  return <article className="card erp-workspace-card" id="gromma-ia-whatsapp" style={{marginBottom:18}}>
    <div className="erp-card-title">
      <div><span>Gromma I.A. / Integrações</span><strong><MessageCircle size={19} style={{verticalAlign:"middle",marginRight:8}}/>WhatsApp Business</strong></div>
      <span className={"badge "+(connected||legacy?"success":"pending")}>{legacy?"Homologação configurada":!approved?"Aprovação Meta pendente":connected?"Conectado":row?"Reconexão necessária":"Desconectado"}</span>
    </div>
    <p className="small muted">Conecte o WhatsApp da sua barbearia à Gromma I.A. para atendimento e agendamento integrado ao ERP.</p>
    <div className="erp-stacked-list" style={{marginTop:12}}>
      <div><div><strong>Número conectado</strong><span>{row?.displayPhone || (legacy?"Conexão de teste administrada pela Gromma":"Nenhum número conectado")}</span></div></div>
      <div><div><strong>Segurança e privacidade</strong><span>Credenciais protegidas e acesso exclusivo desta barbearia.</span></div><ShieldCheck size={18}/></div>
    </div>
    {!approved&&<div className="notice erp-inline-notice" role="note" style={{marginTop:12}}><strong>Integração comercial aguardando aprovação da Meta.</strong> A conexão ficará disponível após a verificação empresarial e a liberação das permissões. Os testes internos continuam independentes.</div>}
    {approved&&!configured&&<div className="notice erp-inline-notice" role="note">Configuração técnica ainda pendente. Procure a administração da Gromma.</div>}
    <div style={{marginTop:12}}>
      {approved&&configured&&!legacy?<GrommaMetaSignupButton tenantCode={tenantCode} appId={appId} configId={configId} version={version} connected={!!connected} canEdit={canEdit} hasConnection={!!row}/>:<button className="btn" disabled type="button">Conectar com a Meta</button>}
      {!canEdit&&<p className="small muted">Somente proprietários e gestores podem conectar ou desconectar.</p>}
    </div>
    {!row&&!legacy&&<details style={{marginTop:18}}><summary className="small muted">Preparar número para futura conexão</summary>
      {saved&&<div className="notice erp-inline-notice success" role="status">Número salvo para preparação.</div>}
      {error&&<div className="notice erp-inline-notice error-notice" role="alert">Confira o telefone e sua permissão.</div>}
      <form action={saveGrommaWhatsappOnboarding} className="erp-compact-form">
        <input type="hidden" name="tenantCode" value={tenantCode}/>
        <div className="grid grid-2">
          <label><span className="label">Número comercial com DDI e DDD</span><input className="input" name="phoneNumber" type="tel" maxLength={30} placeholder="+55 11 99999-9999" required disabled={!canEdit} defaultValue={onboarding?.phoneNumber??""}/></label>
          <label><span className="label">Uso atual</span><select className="select" name="mode" disabled={!canEdit} defaultValue={onboarding?.mode??"EXISTING_BUSINESS_APP"}><option value="EXISTING_BUSINESS_APP">WhatsApp Business no celular</option><option value="NEW_NUMBER">Número novo</option></select></label>
        </div>
        {canEdit&&<button className="btn" type="submit">Salvar preparação</button>}
        <small className="muted">Salvar não registra o número, não migra a conta e não ativa mensagens.</small>
      </form>
    </details>}
  </article>;
}
