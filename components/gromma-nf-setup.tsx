type Unit = { id: string; name: string; state: string };
export function GrommaNFSetup({units}: {units: Unit[]}) {
  return <section className="card" aria-label="Gromma NF" style={{padding: "20px 22px"}}>
    <span className="badge">Homologação em preparação</span>
    <h2>Integração fiscal direta</h2>
    <p>SEFAZ · NF-e (55) e NFC-e (65), sem intermediadora. Emissão e transmissão de notas estão bloqueadas.</p>
    <h3>Filiais e configuração fiscal</h3>
    {units.length === 0 ? <p>Nenhuma filial ativa.</p> : <div style={{overflowX:"auto"}}><table style={{width:"100%",textAlign:"left"}}>
      <thead><tr><th>Filial</th><th>UF cadastrada</th><th>Homologação</th></tr></thead>
      <tbody>{units.map(unit=><tr key={unit.id}><td>{unit.name}</td><td>{unit.state}</td><td>{unit.state.trim().toUpperCase()==="SP" ? "Aguardando certificado e validação" : "Autorizador ainda não configurado"}</td></tr>)}</tbody>
    </table></div>}
    <h3>Requisitos para ativação</h3>
    <ul><li>CNPJ, IE, regime tributário e endereço fiscal por estabelecimento.</li><li>Certificado A1, credenciamento, série e numeração, CSC quando aplicável.</li><li>Classificação fiscal dos produtos validada pela contabilidade.</li><li>Consulta oficial em homologação, assinatura XML, validação XSD e autorização de notas de teste.</li></ul>
    <p>O conector inicial de consulta de disponibilidade atende SP em ambiente de teste. Nenhuma consulta ao vivo foi executada nesta tela. Serviços (NFS-e) exigem integração fiscal própria, distinta da SEFAZ.</p>
    <p>Não envie certificados ou senhas por esta tela. A gestão segura de credenciais ainda não está habilitada.</p>
  </section>;
}
