# Central Gromma

A Central usa a mesma sessão do ERP. O atalho fica ao fim do menu. As cores e a ordem dos módulos existentes são preservadas. O cadastro administrativo de empresas foi publicado separadamente na PR 176.

## Implantação

1. A PR 175 inclui as telas da PR 174. Confira se o ambiente selecionado é de homologação. Gere um backup recuperável antes de alterar a produção.
2. Aplique `npx prisma migrate deploy` no ambiente escolhido antes de iniciar a nova versão. A migração `20261221183000_central` cria CentralItem e TenantDevice. Não execute seed em produção.
3. Defina SESSION_SECRET de pelo menos 32 caracteres no ambiente para as autorizações temporárias do checkout. Sessões antigas sem registro de dispositivo exigem novo login. Um usuário com códigos ativados precisa da senha e de um código por entrada. Ao restarem dois códigos, o ERP encaminha para renovação.
4. Valide com dois estabelecimentos e usuários de papéis diferentes. A gestão da Central exige proprietário ou administrador da plataforma. O profissional acessa dados próprios, cursos e avisos. O acesso à apuração depende da permissão de comissões. Totem e TV exigem Pro e ativação por unidade.
5. Valide o login, a preferência de página inicial, a revogação remota e o bloqueio da agenda. Valide o ciclo completo do totem com comanda real de teste, autorização de extras, baixa pela recepção, avaliação e encerramento da sessão. Não faça cobranças reais na homologação.

A versão anterior não reconhece a verificação adicional nem a revogação de dispositivos. Em caso de incidente, suspenda o acesso afetado e preserve as tabelas e a verificação no servidor durante a correção.

## Agenda, clube e profissionais

O proprietário pode registrar autorização prévia para ocupar um horário específico. O fluxo de cancelamento da agenda do ERP verifica o mesmo serviço, a janela de tempo, o profissional e a filial, exige cadastro identificável e totem ativo e revalida a disponibilidade. O cancelamento original é preservado se o encaixe não for possível. Cancelamentos por outros canais permanecem com sugestão manual.

A confirmação de sinal exige comprovante e referência bancária. Registre o valor recebido antes de fechar a comanda. Em caso de cancelamento com sinal, registre a devolução após confirmá-la. O saldo entra no caixa da sessão. A produção e a comissão consideram a venda integral. Os grupos familiares e empresariais permitem registrar um único crédito para várias mensalidades da mesma filial. Contratos, benefícios e histórico permanecem individuais. Faturas em cobrança externa não são elegíveis para essa baixa.

Meu dia é uma área web responsiva. Os avisos dependem da aba aberta e da permissão do navegador. A apuração exibe bônus por faturamento de assinaturas, repasses automáticos e gorjetas confirmadas. A verificação adicional usa códigos descartáveis. Para trocar ou desativar uma lista ainda válida, informe a senha e um código válido.

## Pagamento do totem

O recurso externo fica desligado por padrão. Para homologar, use as configurações do intermediário já existente, com `CLUB_INTEGRATION_BRIDGE_ORIGIN`, `CLUB_CHECKOUT_ORIGIN`, `CLUB_INTEGRATION_BRIDGE_TOKEN` e `CLUB_INTEGRATION_UNITS`. Exija credenciamento individual e o mesmo CNPJ na unidade. Não habilite `GROMMA_COUNTER_ENABLED=true` até validar o contrato abaixo no ambiente de testes do fornecedor.

- A operação checkout da ponte recebe canal TOTEM, moeda BRL, método PIX, DEBIT ou CREDIT, valor em centavos, referência e repartição opcional. Deve retornar OPEN, o método e uma URL HTTPS na origem aprovada.
- A consulta settlement deve devolver responsável, unidade, referência, método, moeda e valor correspondentes. SETTLED exige uma transação única e data de pagamento. O repasse, se solicitado, exige confirmação da mesma pessoa e do mesmo valor. A ponte precisa validar o recebedor cadastrado para aquela unidade e impedir nova cobrança com a mesma referência.
- Apenas EXPIRED ou CANCELED libera uma cobrança não liquidada. Se o QR expirar no dispositivo ou houver interrupção, o proprietário deve consultar a ordem na Central financeira antes de cobrar novamente. O caixa fica bloqueado para fechamento enquanto houver ordem pendente.
- Para a comissão automática, configure `GROMMA_COUNTER_SERVICE_SPLIT=true` e ative a preferência da unidade. A regra cobre um serviço com executor identificado e saldo suficiente. Vendas mistas, múltiplos serviços e saldo insuficiente seguem a apuração manual. Gorjetas entram no repasse somente com confirmação do provedor.
- Os testes usam provedor simulado. Não há certificação comercial direta com Celcoin, captura física de cartão, estorno bancário nem emissão fiscal da comanda nesta entrega.

A conciliação de extrato aceita até 100 linhas por lote, uma por movimento, no formato `2026-12-20;45,00;REF-1024`. Usa data de pagamento, valor com sinal e unidade. Duplicidades e ambiguidades invalidam o lote. O resultado gerencial mensal usa vencimento ou data de criação e não substitui a apuração contábil por competência.

## Assistente e mensagens

O reconhecimento de voz e a leitura da resposta dependem do navegador. As respostas usam dados do ERP e categorias de pergunta predefinidas. O risco considera atraso ou cancelamento solicitado. A projeção usa a média dos últimos 30 dias.

A rota agendada /api/cron/central exige CRON_SECRET com pelo menos 32 caracteres e roda às 12h UTC. Para o relatório do dia anterior, são necessários conexão Meta aprovada, `META_EMBEDDED_SIGNUP_APPROVED=true`, `GROMMA_REPORT_TEMPLATE` aprovado em pt_BR e `GROMMA_VERIFIED_REPORTS` com uma lista JSON de registros contendo shopId, userId e phone verificados. O número deve coincidir com o telefone do proprietário ativo. Ele deve autorizar explicitamente o envio no resumo. O modelo recebe data, atendimentos concluídos, entradas, saídas e saldo.

A recuperação agendada usa a mesma deduplicação das automações existentes. Exige `GROMMA_RECOVERY_DAILY=true`, `GROMMA_AI_AUTOMATIONS_ENABLED=true`, preferência da unidade de negócio no Clube, automação de inadimplência e modelo aprovados, janela de envio compatível e consentimento do contato. Não habilite envios reais para a base durante testes.

## Backup com restauração de teste

Os arquivos em ops são para um host Linux dedicado e confiável com systemd, Docker, GnuPG, flock e a imagem oficial postgres:18 previamente instalada. A rotina não é executada pela Vercel.

Instale o script em /opt/gromma/ops/ e as duas unidades em /etc/systemd/system/. Restrinja /etc/gromma/backup.env ao administrador do host. Defina PGHOST, PGPORT, PGDATABASE, PGUSER, PGPASSWORD, BACKUP_DIR e BACKUP_KEY_FILE. Use conexão PostgreSQL direta, conta de leitura para todos os objetos da aplicação, TLS verificado e um destino privado com retenção definida. A chave deve ser aleatória, de alta entropia, com mais de 32 caracteres, em arquivo restrito e cópia de recuperação separada. Não grave credenciais no repositório.

Teste primeiro em homologação. O script transmite o dump para GnuPG, restaura o arquivo em um container sem rede externa, consulta quatro tabelas e só então publica o arquivo no diretório configurado. A validação não substitui o teste do ERP restaurado. Configure monitoramento de falhas e espaço disponível. Para ativar após conferir o destino e o resultado do teste manual, execute `systemctl daemon-reload` e `systemctl enable --now gromma-backup.timer`. O horário configurado é 04h de São Paulo. Não há exclusão automática de arquivos antigos.
