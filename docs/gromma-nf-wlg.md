# Gromma NF — preparação WLG
## Auditoria
A rota Financeiro > Gromma NF já possui conferência de NFS-e de assinaturas, vínculo manual de PDF e exportação XML. O caixa fecha ServiceCommand em transação e o totem usa o fluxo de checkout / confirmação. O bridge de assinaturas possui configuração própria. Não foi substituído nem ativado.
## Entrega
Rascunho fiscal por filial, usando CentralItem (chave shop/kind/subject) já existente, com autorização de OWNER/admin, filial ativa verificada no servidor e auditoria. Não há migração nem alteração de pagamentos. O contador tem visão restrita à filial atribuída, quando houver. Consulta de comandas fechadas é apenas conferência, não fila de emissão.
A credencial WLG fica exclusivamente no backend; o transporte implementa apenas autenticação opt-in de homologação (POST /api/v1/auth/token, ClientId/ClientSecret). Não coleta certificados nem senhas antes de validar o armazenamento e a relação contratual. Não existe rota de emissão, cadastro externo ou ativação de produção nesta fase.
## Checklist antes de qualquer envio
1. Confirmar autorização comercial para múltiplos CNPJs, limites, cobertura da NFS-e nacional, DPA/LGPD, retenção e acesso aos documentos.
2. Confirmar contratos Swagger: https://fiscal.wlgsistemas.com.br/swagger e documentação https://wlgsistemas.com.br/api-emissao-nfe.
3. Configurar segredo somente na Vercel de homologação; usar WLG_HOMOLOGATION_ENABLED=true apenas em teste controlado, sem emitir. Credenciais nunca devem ser inseridas no código.
4. Implementar provisionamento de emitente e cofre de certificado A1 (criptografia autenticada por filial, autorização explícita, validação de senha, validade e identidade); associar empresaId à filial; validar regime, NBS/código de serviço, NCM/CFOP/CST/CSOSN, CSC e município.
5. Implementar outbox fiscal transacional, snapshots de descontos/itens/pagamentos/competência, chave única por documento e operação, tratamento de reabertura/estorno, deduplicação com notas externas e fluxo de assinaturas já existente. Não emitir automaticamente com base na lista demonstrativa de comandas.
6. Homologar NFS-e/NFC-e sem valor jurídico, emissão, consulta e cancelamento. Implementar reconciliação de resultado incerto, limites, retries seguros, XML/PDF privados, auditoria e segregação por empresa.
7. Salão-parceiro exige contrato e regras validadas pelo contador: comissão não equivale a cota-parte fiscal. Nunca inferir tributação.
8. Liberar apenas por filial habilitada, após validação técnica, contábil e autorização explícita. Manter bloqueio global de produção por padrão.


## Piloto de implantação WLG

Referência: https://fiscal.wlgsistemas.com.br/swagger/index.html. Habilitar somente Preview exclusivo e empresa piloto dedicada, nunca emitir em produção nesse cadastro remoto. Configurar WLG_PILOT_SHOP_ID, WLG_PILOT_UNIT_ID e WLG_PILOT_CNPJ com o CNPJ real expressamente autorizado. Validar credenciais e sessão OWNER. O registro cria empresa real na WLG; depois o A1 é enviado por multipart diretamente ao provedor, sem persistência local de arquivo ou senha. Uma reserva única por operação e CNPJ impede reenvio durante resultado incerto; conferência técnica com WLG será necessária antes de liberar nova tentativa. Não apagar reservas sem conciliar remotamente. O teste NFS-e nacional exige WLG_PILOT_NFSE_ENABLED=true, certificado válido, regime revisado, código nacional, série e valor fictício; não reconfigura emitente com configuração de produção existente. Como o ambiente NFS-e é definido na empresa remota e não no POST, não compartilhar o emitente piloto com usuários/integrações que alterem a configuração. Não ativar antes de confirmar isolamento com a WLG. Consulta de resultado por ID guardado no piloto, separado de notas e comandas reais. NFC-e, cancelamentos e emissão automática permanecem bloqueados. Sem migração do banco.
