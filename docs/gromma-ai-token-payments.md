# Recargas Gromma I.A.

- O administrador da plataforma configura o preço global por pacote de 10.000 tokens no painel de barbearias. Preço zero desabilita novas compras.
- Proprietários veem franquia, saldo extra, consumo e pedidos no ERP > Gromma I.A. O checkout é hospedado pelo Mercado Pago; não se coleta cartão no ERP.
- Créditos confirmados são cumulativos, consumidos após a franquia mensal. A franquia fica congelada na primeira reserva do mês; limites de consultas e orçamento continuam vigentes. Reservas não liquidadas por erro da IA permanecem contabilizadas como antes. Estornos (inclusive parciais) suspendem toda a recarga, e créditos já utilizados compensam compras posteriores.
- Configuração do servidor (Vercel Sensitive para segredos):
  - GROMMA_TOKEN_MP_ACCESS_TOKEN: Access Token da aplicação de pagamentos da plataforma.
  - GROMMA_TOKEN_MP_WEBHOOK_SECRET: assinatura secreta da aplicação.
  - GROMMA_TOKEN_MP_MODE: test ou live. Em test, só tenants de demonstração podem comprar; em live, só tenants comerciais podem comprar.
  - GROMMA_TOKEN_PUBLIC_URL: origem pública HTTPS do ERP.
- Configure evento Pagamentos em `https://<dominio>/api/webhooks/gromma-token-payment`. A API confirma assinatura, consulta pagamento diretamente, confere ID externo, moeda, valor, modo, status e gravação idempotente. Não confie no redirecionamento. A integração usa Checkout Pro via Preferências (API clássica ainda suportada).
- Homologação obrigatória com credenciais de teste: iniciar compra, confirmar pendência sem créditos, pagar por PIX/cartão, confirmar saldo após webhook, reenviar webhook, testar preço alterado, escopo por tenant, saldo após consumo/novo mês, estorno e concorrência. Nunca usar pagamento real para validar.
- Aplicar a migração Prisma aditiva antes de disponibilizar a versão. Nenhum preço padrão, saldo extra inicial ou credencial é criado. Não ativar produção sem homologação e aprovação comercial.
