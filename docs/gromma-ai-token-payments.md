# Recargas Gromma I.A. — Celcoin

Gateway exclusivo: Cel Payments (Cel Cash), API v2. Não há integração com Mercado Pago.

- O administrador da plataforma configura o preço global por pacote de 10.000 tokens no painel de barbearias. Preço zero desativa compras.
- Proprietários escolhem pacote e PIX ou cartão de crédito à vista, no checkout hospedado pelo fornecedor. O ERP não coleta número/CVV de cartão.
- Créditos confirmados são cumulativos, consumidos após a franquia mensal. A franquia fica congelada na primeira reserva do mês; limites de consultas e orçamento continuam vigentes. Reservas não liquidadas por erro da IA permanecem contabilizadas como antes. Estorno confirmado revoga a recarga e créditos já utilizados compensam compras posteriores.
- As credenciais são da conta comercial da Gromma, não dos tenants. Nunca enviar segredos ao cliente ou pelo chat.
- Vercel (variáveis sensíveis):
  - GROMMA_TOKEN_CELCOIN_ID: Galax ID.
  - GROMMA_TOKEN_CELCOIN_HASH: Galax Hash.
  - GROMMA_TOKEN_CELCOIN_WEBHOOK_HASH: confirmHash da configuração de Webservice.
  - GROMMA_TOKEN_CELCOIN_MODE: test ou live; test apenas para demonstração, live apenas para tenants comerciais.
- No painel Cel Payments, habilitar o módulo Webservice API v2, cobranças PIX e cartão, scopes charges.read e charges.write e whitelist de IP de saída da infraestrutura. Na Vercel, confirmar necessidade de IP fixo ou integração autorizada pela Celcoin; não remover a whitelist.
- Registrar a URL pública HTTPS `https://<dominio>/api/webhooks/gromma-token-payment` com os eventos transaction.updateStatus e chargeback.update. Confirmar os IPs de envio documentados; a aplicação exige IP oficial e confirmHash. Consulta autenticada reconfirma referência do pedido, ID da cobrança, valor em centavos, modalidade, transação integral e status efetivamente pago (payedPix/captured), deduplica e grava por tenant. Nunca confirma apenas com "active" ou "authorized". Não confia em pagamento externo marcado manualmente.
- O checkout usa POST /charges e o status é consultado por GET /charges com filtro myIds. O proprietário também pode consultar um pedido pendente pelo ERP se o webhook atrasar.
- Homologação obrigatória: validar autorização, payload de criação de cobranças avulsas PIX/cartão sem dados do cartão, URL de checkout, recebimento do webhook e resposta da consulta, pagamentos pendentes/capturados, duplicidade, estornos, isolamento, consumo e renovação mensal. A API deve ser homologada com as credenciais da conta contratada. A documentação pública apresenta endpoints e contratos parcialmente em formulários interativos; validar detalhes do grant, do PIX e do link no sandbox.
- Aplicar a migração aditiva antes de disponibilizar a versão. Nenhum preço padrão, saldo extra inicial ou credencial é criado. Não ativar produção sem homologação e aprovação comercial.

Referências: https://docs.prod.cloud.galaxpay.com.br/ ; https://docs.prod.cloud.galaxpay.com.br/individual-charges/create ; https://docs.prod.cloud.galaxpay.com.br/individual-charges/list ; https://docs.prod.cloud.galaxpay.com.br/webhooks .
