# Gromma I.A. — WhatsApp Cloud API (aplicativo próprio)
A integração é de uma única operação, identificada por WHATSAPP_TENANT_CODE, WABA ID e Phone Number ID. Não usa Z-API nem Embedded Signup para terceiros.

## Ativação segura
1. Bruno cria o portfólio Gromma Barber em business.facebook.com, mantém controle integral e autoriza Raphael nas funções indispensáveis. Verificar o negócio quando a Meta exigir.
2. Criar Gromma I.A. em developers.facebook.com/apps, vincular ao portfólio, selecionar WhatsApp, preparar política de privacidade e exclusão de dados. Verificar elegibilidade de coexistência antes de alterar o WhatsApp existente. Começar com número de teste.
3. Em Vercel > Settings > Environment Variables, cadastrar as chaves de .env.example, com o tenant code real, IDs do número e WABA, token de usuário de sistema com permissões de WhatsApp, App Secret, verify token aleatório e versão suportada da Graph API. Não usar NEXT_PUBLIC para credenciais; não compartilhar segredos por chat.
4. Aplicar migrações no ambiente de homologação separado (incluindo as duas migrações anteriores da IA se ausentes). Validar instalação e teste de integração. Não executar seed nem db push em produção. Antes do release, conferir backup/restore e executar prisma migrate deploy com URL direta do banco de produção correto.
5. Publicar com WHATSAPP_BOT_ENABLED=false. A rota pública é /api/webhooks/whatsapp. Configurar callback e verify token na Meta; selecionar objeto whatsapp_business_account, campo messages e inscrever a WABA. GET valida o desafio, POST valida HMAC do corpo bruto.
6. Testar inbound/outbound em número de teste com equipe autorizada. Ativar responder dúvidas e agendamentos nas configurações da IA para a barbearia e, após aprovação, WHATSAPP_BOT_ENABLED=true seguido de redeploy. Conversas humanas permanecem pausadas até reativação manual.
7. Habilitar número comercial somente com autorização do Bruno, verificar a janela de atendimento, políticas, tarifas e limites Groq. Não habilitar campanhas pagas.

## Operação
- Simulador e WhatsApp mantêm históricos separados. O número assinado pela Meta prevalece sobre qualquer telefone que o modelo sugira. Cadastro com números duplicados é encaminhado à equipe.
- A IA só cria reserva/comanda após proposta e confirmação explícita. O ERP valida unidade, serviço, profissional, duração, escala, horário bloqueado, conflitos e regra de ausência. Operação serializable com registro de auditoria.
- A central no histórico permite assumir conversa, responder após uma mensagem recente (24h) e devolver à IA. Mensagens não textuais e cadastros ambíguos ficam para atendimento humano. Não há download de mídia nem envio de templates/campanhas nesta alteração.
- IDs externos únicos evitam reprocessamento de webhook. Um erro de processamento ou envio encaminha para a equipe; confira o calendário e a conversa antes de reenviar. O status de envio não é recibo de entrega/leitura. Em caso de interrupção abrupta e conversa marcada processing=true por mais de cinco minutos, um administrador deve conferir agenda e provedor antes de liberar a marca em manutenção. Não reenviar confirmações automaticamente.
- O processamento atual é síncrono e limitado pelo runtime. Para alto volume, adotar uma fila/outbox durável e métricas de entrega antes de escalar. Histórico tem limite de 25 conversas e 30 mensagens mais recentes por conversa na tela.
- Simulador pode criar reservas reais: usar dados de homologação autorizados. Não é ambiente isolado quando aberto em produção.

## Testes
npm test
npm run build
Em PostgreSQL local efêmero, após prisma migrate deploy: GROMMA_TEST_ONLY_DATABASE=yes node --test tests/gromma-ai-postgres-e2e.cjs
Jamais executar o teste E2E no banco de produção.
