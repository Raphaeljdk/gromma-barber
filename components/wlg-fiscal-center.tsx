import { prisma } from "@/lib/prisma";
import { documentCandidates, readFiscalDraft, WLG_PROFILE_KIND } from "@/lib/wlg-fiscal-config";
import { saveWlgFiscalDraft } from "@/app/erp/[tenant]/fiscal-wlg-actions";

type Unit = { id: string; name: string; active: boolean; state: string };
type Props = { tenantCode: string; shopId: string; units: Unit[]; canEdit: boolean;
  canView: boolean; restrictedUnit?: string | null; query: Record<string,string|string[]|undefined> };
const first = (value: string | string[] | undefined) => Array.isArray(value) ? value[0] : value;
const brl = (n: number) => n.toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
export async function WlgFiscalCenter({tenantCode,shopId,units,canEdit,canView,restrictedUnit,query}: Props) {
  if (!canView) return <div className="card" style={{padding:16}}>Configuração fiscal disponível ao proprietário e à contabilidade autorizada.</div>;
  const visible = units.filter(unit => unit.active && (!restrictedUnit || unit.id === restrictedUnit));
  const chosen = visible.find(unit=>unit.id===first(query.fiscalUnit)) ?? visible[0];
  if (!chosen) return <div className="card" style={{padding:16}}>Cadastre uma filial ativa para preparar a configuração fiscal.</div>;
  const [item, commands] = await Promise.all([
    prisma.centralItem.findUnique({where:{shop_kind_subject:{shop:shopId,kind:WLG_PROFILE_KIND,subject:chosen.id}},select:{data:true}}),
    prisma.serviceCommand.findMany({where:{barberShopId:shopId,unitId:chosen.id,status:"CLOSED",closedAt:{not:null}},
      orderBy:{closedAt:"desc"},take:20,select:{id:true,total:true,closedAt:true,items:{select:{kind:true}}}})
  ]);
  const draft=readFiscalDraft(item?.data);
  const result=first(query.fiscalResult);
  return <>
    <div className="card" style={{padding:16,margin:"12px 0"}}>
      <div className="section-head"><div><h3>Emissão fiscal multiempresa</h3>
        <p className="small muted">Fornecedor previsto: WLG Sistemas · Cadastro em preparação</p></div><span className="badge">Emissão bloqueada</span></div>
      <p className="small muted">Cada filial mantém seu próprio cadastro fiscal. Nenhum cadastro é transmitido à WLG nesta etapa.</p>
      <form method="get" className="erp-compact-form">
        <label>Filial<select className="input" name="fiscalUnit" defaultValue={chosen.id}>{visible.map(unit=><option key={unit.id} value={unit.id}>{unit.name}</option>)}</select></label>
        <button className="btn secondary">Selecionar filial</button>
      </form>
      {result==="saved"&&<p role="status">Rascunho fiscal salvo. Nenhuma emissão ou ativação foi realizada.</p>}
      {result==="invalid"&&<p role="alert">Não foi possível salvar. Confira os dados e tente novamente.</p>}
      {result==="denied"&&<p role="alert">Sem permissão para alterar o cadastro fiscal.</p>}
      {canEdit?<form key={chosen.id} action={saveWlgFiscalDraft} className="erp-compact-form">
        <input type="hidden" name="tenantCode" value={tenantCode}/><input type="hidden" name="unitId" value={chosen.id}/>
        <h3>1. Dados do emitente</h3>
        <label>CNPJ<input className="input" name="cnpj" defaultValue={draft?.cnpj??""} required maxLength={24}/></label>
        <label>Razão social<input className="input" name="legalName" defaultValue={draft?.legalName??""} required maxLength={150}/></label>
        <label>Inscrição municipal<input className="input" name="municipalRegistration" defaultValue={draft?.municipalRegistration??""} maxLength={30}/></label>
        <label>Inscrição estadual<input className="input" name="stateRegistration" defaultValue={draft?.stateRegistration??""} maxLength={30}/></label>
        <label>Código IBGE do município<input className="input" name="municipalityCode" defaultValue={draft?.municipalityCode??""} required pattern="[0-9]{7}" inputMode="numeric"/></label>
        <label>UF<input className="input" name="state" defaultValue={draft?.state??chosen.state} required maxLength={2}/></label>
        <label>CEP<input className="input" name="zip" defaultValue={draft?.zip??""} required maxLength={9}/></label>
        <label>Logradouro<input className="input" name="street" defaultValue={draft?.street??""} required maxLength={150}/></label>
        <label>Número<input className="input" name="number" defaultValue={draft?.number??""} required maxLength={20}/></label>
        <label>Bairro<input className="input" name="district" defaultValue={draft?.district??""} required maxLength={80}/></label>
        <h3>2. Tributação e documentos</h3>
        <label>Regime tributário<select className="input" name="regime" defaultValue={draft?.regime??""} required>
          <option value="">Selecione com o contador</option><option value="MEI">MEI</option><option value="SIMPLES">Simples Nacional</option>
          <option value="PRESUMIDO">Lucro Presumido</option><option value="REAL">Lucro Real</option></select></label>
        <label>Código de serviço (a validar)<input className="input" name="serviceCode" maxLength={30} defaultValue={draft?.serviceCode??""}/></label>
        <label>NBS (a validar)<input className="input" name="nbs" maxLength={20} defaultValue={draft?.nbs??""}/></label>
        <label><input type="checkbox" name="wantsNfse" defaultChecked={draft?.wantsNfse??true}/> Preparar NFS-e (serviços)</label>
        <label><input type="checkbox" name="wantsNfce" defaultChecked={draft?.wantsNfce??false}/> Preparar NFC-e (produtos)</label>
        <label><input type="checkbox" name="wantsPartner" defaultChecked={draft?.wantsPartner??false}/> Solicitar revisão contábil do salão-parceiro</label>
        <label><input type="checkbox" name="wantsAutomation" defaultChecked={draft?.wantsAutomation??false}/> Solicitar emissão automática após homologação</label>
        <p className="small muted">Preferências não habilitam emissão. Tributação por item, credenciamento, CSC quando aplicável e contratos de parceria precisam de validação.</p>
        <button className="btn">Salvar rascunho fiscal</button>
      </form>:<p>{draft?"Rascunho cadastrado pelo proprietário; aguardando validação fiscal.":"Nenhum rascunho cadastrado nesta filial."}</p>}
    </div>
    <div className="card" style={{padding:16,margin:"12px 0"}}>
      <h3>3. Certificado e homologação</h3>
      <p className="small muted">Envio de certificado A1 e senha indisponível até a configuração do cofre seguro e confirmação do contrato com a WLG. Não envie certificados por chat ou e-mail.</p>
      <ul><li>Cadastro do emitente na WLG: pendente</li><li>Certificado e credenciamento: pendentes</li><li>Homologação com a contabilidade: pendente</li><li>Emissão em produção: bloqueada</li></ul>
    </div>
    <div className="card" style={{padding:16,margin:"12px 0"}}>
      <h3>4. Conferência de comandas finalizadas</h3>
      <p className="small muted">Prévia de até 20 comandas fechadas da filial. Inclui caixa e totem quando o atendimento foi efetivamente encerrado no ERP. Não é fila de transmissão nem histórico de notas emitidas; pode incluir operações já documentadas por outro fluxo. Valores fiscais e descontos serão validados antes de qualquer emissão.</p>
      <div className="table-wrap"><table><thead><tr><th>Comanda</th><th>Fechamento</th><th>Total registrado</th><th>Documento sugerido</th></tr></thead><tbody>
      {commands.map(command=>{const candidate=documentCandidates(command.items.map(line=>line.kind));return <tr key={command.id}>
        <td>{command.id.slice(-6).toUpperCase()}</td><td>{command.closedAt?.toLocaleDateString("pt-BR",{timeZone:"America/Sao_Paulo"})}</td>
        <td>{brl(Number(command.total))}</td><td>{[candidate.nfse?"NFS-e":"",candidate.nfce?"NFC-e":"",candidate.requiresReview?"Revisar itens":""].filter(Boolean).join(" · ")}</td>
      </tr>})}
      {!commands.length&&<tr><td colSpan={4}>Nenhuma comanda fechada nesta filial.</td></tr>}
      </tbody></table></div>
    </div>
  </>;
}
