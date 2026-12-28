# Cadastro autônomo — homologação

1. Use exclusivamente um banco de dados de testes, provisionado com o schema atual (`npm run db:deploy`).
2. Configure `DATABASE_URL`, um `SESSION_SECRET` exclusivo (32+ caracteres aleatórios) e `GROMMA_SELF_SIGNUP_PILOT=true` somente no Preview da branch de teste.
3. Abra /login ou /cliente/login e selecione Criar conta grátis.
4. Use dados fictícios, diferentes de qualquer conta já registrada. O fluxo cria o tenant, sua unidade Matriz, o proprietário OWNER e o plano Pro de piloto (R$ 0, sem data de cobrança) na mesma transação.
5. O usuário recebe uma sessão normal e acessa /erp/<tenant>. Se a sessão automática falhar, pode entrar com as credenciais cadastradas. Cadastre outra empresa e confirme que os ambientes não se comunicam; repita o documento ou e-mail e confira o bloqueio.
6. Desative a flag e redeploy para fechar novas inscrições. Produção permanece bloqueada para cadastro autônomo mesmo que a flag seja definida; o fluxo anterior de solicitação manual continua disponível.

O piloto aceita até 30 novas empresas em 24 horas e não emite cobrança, fatura de contratação ou chamada a gateway. O consentimento é registrado pelo evento de auditoria. Ainda não há validação de titularidade do e-mail ou do CPF/CNPJ: use apenas em homologação protegida. A liberação comercial posterior exige verificação de identidade/contato, proteção antiabuso, configuração real do gateway e confirmação do pagamento por webhook autenticado. Não habilitar integrações reais de mensagens ou cobrança no Preview.

Testes: `node --test tests/pilot-registration.test.cjs` executa cenários de validação, credenciais, provisionamento e transação simulada. O teste de ponta a ponta contra o banco Preview deve ser executado antes da liberação comercial.
