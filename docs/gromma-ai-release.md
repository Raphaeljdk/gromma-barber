# Gromma I.A. — homologação e ativação
Base auditada: main eb652ba (PR #154). A proposta de agendamento já existia, mas a expressão de confirmação do simulador estava escapada duas vezes e disponibilidade não considerava escala, bloqueios e duração efetiva. A conexão Meta era apenas preparação de número.

## Escopo preparado
- Groq consulta catálogo ativo, unidade, profissionais, informações e planos públicos do ERP. O WhatsApp usa a identidade do remetente, não um telefone informado ao modelo. Telefone duplicado exige recepção.
- Lista os horários futuros do cliente identificado, e os slots com disponibilidade real. Reserva e comanda são escritas em uma transação serializável, com confirmação explícita; o cancelamento preserva histórico e cancela somente comanda aberta sem pagamento. Remarcação preserva comanda e profissional; casos customizados, pagos ou fora da regra vão à recepção.
- Transferência humana: fila na Gromma I.A., histórico, resposta manual dentro da janela conservadora de 23 horas e devolução à IA. Solicitação de cancelamento do clube gera registro e orientação pelo e-mail cadastrado; não cancela plano automaticamente.
- Oferta de assinatura a não assinantes identificados e com consentimento comercial; interesse explícito gera convite individual de uma hora para a contratação no portal real. Nenhuma cobrança externa é inventada.
- Confirmação proativa, aniversário, inadimplência, recuperação e recompra geradas a partir de dados reais do ERP. Recompra de serviço usa seu cadastro existente; recompra por produto é configurável na central de automações e usa vínculos de item do caixa (não infere por nome).
- Consentimento separado para utilidade e marketing; revogação por SAIR/PARAR/STOP; registro de tentativas e status Meta; índice único para evitar disparos repetidos.
- Todos os disparos estão desativados inicialmente. Os controles existentes de avaliações e rotina de profissionais não fazem parte desta entrega.

## Configuração externa (não inserir segredos no Git)
No projeto Vercel, configurar somente no ambiente apropriado:
- GROQ_API_KEY e GROQ_MODEL (já existem em produção na auditoria; validar chamada real).
- META_APP_SECRET: segredo do app Meta, para autenticar a assinatura HMAC do webhook.
- META_VERIFY_TOKEN: token aleatório secreto de pelo menos 24 caracteres.
- META_GRAPH_VERSION: versão suportada do Graph API no app Meta.
- GROMMA_META_CONNECTIONS: JSON de conexões verificadas por administrador. Exemplo fictício: [{"shopId":"ID_INTERNO_DO_ERP","phoneNumberId":"123456","wabaId":"987654","accessToken":"TOKEN_SECRETO"}]. Cada barbearia e número precisam ser únicos. Não confundir phone number ID com o número público. O app precisa das permissões WhatsApp pertinentes; token e vinculação devem ser validados. Integração manual, não Embedded Signup self-service.
- CRON_SECRET: segredo aleatório de pelo menos 32 caracteres.
- GROMMA_PUBLIC_ORIGIN: origem HTTPS da aplicação, sem caminho, para links de assinatura.

Callback HTTPS: /api/webhooks/gromma-whatsapp. Assinar objeto whatsapp_business_account, campo messages. Validar GET challenge e POST assinado; em homologação usar número de teste e um tenant de teste não demo. Não apontar a Meta para preview protegido sem confirmar acessibilidade e sem banco de homologação.

### Modelos aprovados em pt_BR
Cada modelo deve ter o número de parâmetros de corpo correspondente, sem botões não processados:
| Tipo | Parâmetros em ordem |
| --- | --- |
| confirmation | nome, data/hora, serviço; instrução fixa para responder CONFIRMO |
| birthday | nome, mensagem personalizada |
| delinquency | nome, valor, vencimento |
| winback | nome, dias de inatividade |
| repurchase | nome, nome do item |
Registrar os nomes exatos aprovados na interface. Meta define categoria/aprovação/custo. Para aniversários, aprovar texto/base e variável conforme políticas; não inserir conteúdo proibido. O envio de mensagens proativas exige opt-in. A resposta a um cliente não presume autorização futura.

### Agendador
Endpoint GET /api/cron/gromma-ai, Authorization: Bearer CRON_SECRET. Programar execução a cada 5 minutos para atingir janela de confirmação de 115 a 120 minutos antes. Não inserimos cron de alta frequência no vercel.json até validar plano e custos; o plano Hobby pode restringir frequência. Usar job externo autorizado se necessário. A rotina tem limite de 10 tentativas por execução e consulta até 2.000 contatos por tenant; homologar capacidade e paginação de grandes bases antes de uso comercial. D+1, D+4, D+7 etc. somente enquanto a entrada estiver pendente; follow-up nos dias configurados, aniversário no dia, recompra no intervalo configurado. Não enviar repetidamente a mesma chave; falhas/estados incertos exigem conferência manual. O agendador não promete envio retroativo após interrupção.

## Banco e publicação
Migração aditiva 202612130001_gromma_ai_whatsapp_automation: colunas de identidade, proposta, janela e bloqueio da conversa; novas tabelas de consentimento e entregas. Nenhuma tabela existente é apagada; dados atuais permanecem. Aplicar primeiro a um PostgreSQL isolado. Nunca configurar um preview com credenciais de envio ou banco de produção. Não mesclar sem build, teste PostgreSQL e validação ponta a ponta.

Checklist de homologação com Bruno:
1. Criar/confirmar portfólio empresarial e WABA no app próprio Gromma, número sob sua titularidade e permissões; configurar pagamento Meta conforme necessidade.
2. Separar barbearia de homologação e testar envio/recebimento com contatos autorizados; confirmar assinatura inválida e duplicata rejeitadas.
3. Ativar individualmente as funções desejadas; testar agendamento, comanda, consulta, bloqueios, cancelamento, remarcação e tentativa com outro telefone.
4. Configurar e aprovar modelos; testar aniversariante, D+1/D+4, pagamento regularizado, retorno após 30/60/90, recompra, opt-out, transferência humana, convite e cancelamento de assinatura.
5. Verificar consumo, falhas e estados de entrega. Em escala, validar paginação, limites de execução, tratamento de falha de webhook/entrega e filas duráveis. A integração atual usa processamento síncrono e não reenvia automaticamente um evento de resultado incerto. Não publicar até aceite.

## Controles adicionados à versão consolidada
- O painel permite assumir uma conversa de IA, devolver à IA, registrar consentimentos e consultar o histórico recente. Operador não recebe as credenciais.
- A automação exige `GROMMA_AI_AUTOMATIONS_ENABLED=true`, além da conexão, do modelo aprovado, do consentimento e da flag de cada ação. Os nove fluxos implementados são habilitados por padrão em novos cadastros; os controles individuais continuam respeitando desativações explícitas. A migração 202612130003_gromma_ai_default_on habilita esses fluxos nas barbearias existentes, preservando as demais configurações. O bloqueio global de disparo exige configuração explícita. Horário local padrão 09–18 para campanhas e cobranças; confirmação de agenda tem prioridade e usa sua própria janela de duas horas.
- Controle de consultas e tokens por mês (padrão conservador: 1.000 consultas e 250.000 tokens). Reserva conservadora de tokens antes da chamada, com incremento atômico de quota por tenant; conciliação com `usage` da Groq. Falha ou ausência de medição mantém a reserva e aparece como não conciliada para impedir custo não contabilizado.
- Tarifas em centavos de real por milhão de tokens configuráveis pelo proprietário; teto monetário opcional e estimado, só habilitado quando as duas tarifas foram informadas. Não é fatura oficial e não inclui Meta, câmbio, taxes ou outros serviços. Alterar tarifas não recalcula custos anteriores.
- A rota /api/webhooks/whatsapp é um alias compatível de /api/webhooks/gromma-whatsapp. Use somente um callback na Meta.
- A migração aditiva 202612130002_gromma_ai_usage cria a tabela mensal de consumo. Aplicar em conjunto com a migração anterior de WhatsApp/automação. Nunca aplicar a migração alternativa da PR #155 em conjunto, pois esta versão a substitui e consolida o esquema.
- Testes PostgreSQL local 18.1 cobrem as dez migrações, reservas/alterações/comandas, consentimento, prevenção de disparos duplicados, janela de confirmação, aniversariantes, inadimplência D+1/D+4 e regularização, follow-ups 30/60/90, recompra de serviço, consulta de catálogo e horários, convite de assinatura e encaminhamento de cancelamento, com provedores simulados. Validação de API real, aprovação de modelos, capacidade do agendador e banco Vercel/Neon preview continuam sendo gates de publicação.
