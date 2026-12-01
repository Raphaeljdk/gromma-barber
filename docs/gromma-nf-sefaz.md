# Gromma NF — integração direta SEFAZ
Entrega inicial: consulta de disponibilidade (NFeStatusServico4, SOAP 1.2, TLS mútuo A1) para NF-e 55 e NFC-e 65 em homologação SP. SP é piloto técnico, não confirmação da UF da Gromma. Nenhuma autorização, transmissão ou alteração de comanda nesta fase.

Fontes oficiais:
- https://portal.fazenda.sp.gov.br/servicos/nfe/Paginas/URL-WEBSERVICES.aspx
- https://portal.fazenda.sp.gov.br/servicos/nfce/Paginas/WebServices.aspx
- https://www.nfe.fazenda.gov.br/portal/WebServices.aspx

Teste local: npm test. Para consulta real, disponibilizar certificado A1 fora do repositório, por secret manager local, e definir as variáveis SEFAZ_A1_PATH, SEFAZ_A1_PASSWORD, SEFAZ_UF=SP e SEFAZ_MODEL=55 ou 65. Executar node scripts/sefaz-status.cjs. Não gravar senha em shell history, .env versionado ou logs. O retorno 107 indica serviço operacional, nunca autorização de NF.

Próximas etapas obrigatórias: confirmar UF e autorizador por filial; armazenamento criptografado de A1/CSC com isolamento por estabelecimento e RBAC; regras fiscais aprovadas pela contabilidade e cadastro por produto; sequência atômica e idempotência; geração XML 4.00 conforme NT/XSD vigentes, assinatura XMLDSig, QR Code aplicável, autorização e conciliação por chave, consulta protocolo, cancelamento e inutilização, DANFE, armazenamento e exportação XML. Homologar antes de habilitar produção. Não usar dados fictícios como dados fiscais reais. NFS-e para serviços terá integração oficial separada.
