# Central Gromma

A Central usa a mesma sessão do ERP. O atalho fica ao fim do menu. As cores e a ordem dos módulos existentes são preservadas. O cadastro administrativo de empresas foi publicado separadamente na PR 176.

## Implantação

1. A PR 175 inclui as telas da PR 174. Confira se o ambiente selecionado é de homologação. Gere um backup recuperável antes de alterar a produção.
2. Aplique `npx prisma migrate deploy` no ambiente escolhido antes de iniciar a nova versão. A migração `20261221183000_central` cria CentralItem e TenantDevice. Não execute seed em produção.
3. Defina SESSION_SECRET de pelo menos 32 caracteres no ambiente para as autorizações temporárias do checkout. Sessões antigas sem registro de dispositivo exigem novo login. Um usuário com códigos ativados precisa da senha e de um código por entrada. Ao restarem dois códigos, o ERP encaminha para renovação.
4. Valide com dois estabelecimentos e usuários de papéis diferentes. A gestão da Central exige proprietário ou administrador da plataforma. O profissional acessa dados próprios, cursos e avisos. O acesso à apuração depende da permissão de comissões. Totem e TV exigem Pro e ativação por unidade.
5. Valide o login, a preferência de página inicial, a revogação remota e o bloqueio da agenda. Valide o ciclo completo do totem com comanda real de teste, autorização de extras, baixa pela recepção, avaliação e encerramento da sessão. Não faça cobranças reais na homologação.

A versão anterior não reconhece a verificação adicional nem a revogação de dispositivos. Em caso de incidente, suspenda o acesso afetado e preserve as tabelas e a verificação no servidor durante a correção.

## Limites da versão

- O resumo usa lançamentos pagos e projeção por média móvel de 30 dias. O resultado gerencial por caixa não substitui uma DRE contábil por competência. A conferência de extrato recebe data e valor separados por ponto e vírgula. O rateio é simulado.
- O relatório diário fica disponível para compartilhamento pelo responsável. O reconhecimento de voz usa o navegador. Perguntas sobre caixa, previsão, risco e horários têm respostas baseadas em indicadores do ERP. O risco considera atraso ou pedido de cancelamento.
- Um encaixe depende da confirmação do cliente. Encaixes e repetições reutilizam a disponibilidade e a identificação do totem ativo. Os sinais e as gorjetas são informativos. Não geram liquidação nem alteram o total da comanda.
- A TV mostra senhas. O QR abre o fluxo público de identificação da unidade. A carteirinha do clube serve para consulta e não autoriza resgate. Os grupos não geram uma cobrança compartilhada.
- Meu dia é uma área web responsiva. As notificações são atualizadas enquanto a página está visível. Os certificados registram a aprovação na pergunta do curso e podem ser impressos.
- Não há disparos novos de WhatsApp, transações bancárias, bônus financeiros automáticos ou emissão fiscal nesta entrega.

## Backup com restauração de teste

Os arquivos em ops são para um host Linux dedicado e confiável com systemd, Docker, GnuPG, flock e a imagem oficial postgres:18 previamente instalada. A rotina não é executada pela Vercel.

Instale o script em /opt/gromma/ops/ e as duas unidades em /etc/systemd/system/. Restrinja /etc/gromma/backup.env ao administrador do host. Defina PGHOST, PGPORT, PGDATABASE, PGUSER, PGPASSWORD, BACKUP_DIR e BACKUP_KEY_FILE. Use conexão PostgreSQL direta, conta de leitura para todos os objetos da aplicação, TLS verificado e um destino privado com retenção definida. A chave deve ser aleatória, de alta entropia, com mais de 32 caracteres, em arquivo restrito e cópia de recuperação separada. Não grave credenciais no repositório.

Teste primeiro em homologação. O script transmite o dump para GnuPG, restaura o arquivo em um container sem rede externa, consulta quatro tabelas e só então publica o arquivo no diretório configurado. A validação não substitui o teste do ERP restaurado. Configure monitoramento de falhas e espaço disponível. Para ativar após conferir o destino e o resultado do teste manual, execute `systemctl daemon-reload` e `systemctl enable --now gromma-backup.timer`. O horário configurado é 04h de São Paulo. Não há exclusão automática de arquivos antigos.
