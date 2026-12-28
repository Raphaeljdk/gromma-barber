# Cadastro autônomo sem contrato

- /login e /cliente/login: Criar conta. O cadastro provisiona tenant, unidade Matriz e OWNER e libera o ERP de configuração.
- Em produção, habilite exclusivamente com `GROMMA_SELF_SIGNUP_ENABLED=true`. Em Preview, `GROMMA_SELF_SIGNUP_PILOT=true` continua funcionando.
- Dados e credenciais são isolados por empresa, os documentos/e-mails existentes não são reaproveitados; limite global de 30 em 24 horas e limite de 3 por origem/dia quando a origem confiável é identificada.
- O perfil técnico interno disponibiliza configuração, mas não define plano ativo, assinatura, vencimento, valor devido ou contratação. O catálogo apresenta os planos configurados com contratação desabilitada; a Fatura mantém estado vazio.
- Não é necessário alterar a base existente. Nenhuma assinatura real é criada no cadastro. Para liberar a contratação futura, implementar gateway, validação de titularidade de e-mail/documento, autenticação de webhooks, idempotência e ativação do plano somente após pagamento confirmado.
- Verificação: testes unitários e workflow E2E em PostgreSQL efêmero/Chromium. Não criar contas fictícias em produção para testar.
