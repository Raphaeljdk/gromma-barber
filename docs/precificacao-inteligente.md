# Gromma Barber — Precificação inteligente (versão candidata à publicação)

## 1. Diagnóstico
- Base auditada: main `ab054eaf10ae8d8d8b9e4442524478f18ae35c3d`.
- Frontend Next.js 16.5.2, React 19, TypeScript, CSS Modules; servidor Next.js e Prisma 6.16.2 / PostgreSQL.
- A rota `/erp/[tenant]/precificacao` existia, mas era somente consulta ao catálogo e não tinha motor financeiro.
- `Service` tem preço **global da empresa**, não por filial; `Product.costPrice` tem valor 0 como padrão e não comprova custo zero.
- `FinancialEntry` tem unidade opcional, competência por vencimento (fallback criação; mesma lógica geral do financeiro). Importações são explicitamente selecionadas; não se supõe que todas as despesas sejam fixas nem se distribui automaticamente despesa geral.
- Agenda, escalas, pausas, folgas, bloqueios, benefícios do clube, assinantes e remunerações estão nas estruturas existentes (`Appointment`, `ShopUser`, `enabledFeatures.operations`). Configurações e premissas de precificação não substituem essas estruturas.
- Neon de produção: projeto GROMMA BARBER; esquema consultado de forma somente leitura, sem clientes/segredos. O projeto PREVIEW tem esquema anterior e não é referência equivalente. Nenhuma alteração feita no Neon de produção.
- Vercel: projeto gromma-barber localizado; implantação não executada nesta entrega.

## 2. Motor financeiro e dados
- `lib/pricing/engine.ts`: Decimal já utilizado por Prisma, versão do motor 1.0, limites arredondados para cima, custo por minuto/hora, conversões de insumos, custos fixos/variáveis, comissão fixa/percentual em bruto ou após deduções anteriores, taxa ponderada, margem de contribuição, equilíbrio, preço mínimo e ideal, desconto, resultado por hora, projeções e arredondamento comercial.
- `lib/pricing/schedule.ts`: sugestão de minutos por escala cadastrada, limitada ao horário da unidade, folgas, intervalos e bloqueios unidos sem dupla contabilização. Profissionais sem escala, compartilhados entre unidades ou fora do fuso brasileiro precisam de alocação manual; minutos de cadeiras são premissa manual.
- `lib/pricing/server.ts`: validação no servidor, consultas por empresa/unidade, reavaliação de serviços com os custos atuais, seleção de despesas reais, escopo do mês, consulta do histórico de agenda, custo atual de estoque e catálogo.
- `PricingProfile`, `PricingSheet`, `PricingSnapshot`: três novas tabelas isoladas (não duplicam serviços, produtos, planos, financeiro). Migração aditiva com FKs compostas e revisão otimista. FKs restringem remoção física de entidades relacionadas; arquivamento existente permanece sem alterações.
- Snapshots retêm parâmetros, fontes, resultados, ator, data e versão de motor. Simulações não alteram preços oficiais.

## 3. Serviços e publicação
- Ficha, rascunho, cenário independente nomeado, desconto máximo, contribuição/resultado por hora, diagnóstico e exportação.
- Aprovação somente pelo proprietário autenticado, com confirmação, motivo e revisão. Valida margem mínima de **todas as unidades ativas** na competência atual; preço global atualizado por transação Serializable. Não altera comandas nem preços já gravados.
- Agendamentos abertos legados sem preço registrado bloqueiam a aprovação. Não se presume qual preço foi acordado. Sem exceções deficitárias nesta entrega.
- A permissão existente de proprietário é mantida; administrador da plataforma pode consultar, não alterar. A segunda etapa adiciona permissões granulares por ação (ver seção 8).

## 4. Planos e pacotes
- Cenários de planos limitados/ilimitados (esperado, integral ou estresse e conservador), reserva, políticas de preço, risco, utilização economicamente sustentável, projeções.
- Serviço de referência usa custo econômico, não preço avulso. Comissão e taxa fixa do avulso são removidos do custo de referência antes de inserir comissões por utilização e custos de cobrança do cenário.
- Capacidade considera conjuntamente a demanda estimada dos planos ativos da unidade; se faltarem cenários ou houver assinantes sem unidade, resultado fica indisponível. Ainda não distribui demanda por horário de pico.
- Cenários são vinculados aos planos existentes. A seção 8 acrescenta a aprovação versionada e frequência de atendimentos observada, sem supor resgates de benefícios.
- Pacotes são precificados por utilização integral; a seção 8 acrescenta aprovação e versionamento. Venda e passivo de resgates permanecem separados do fluxo financeiro.

## 5. Interface, alertas e relatórios
- `components/intelligent-pricing.tsx` + CSS Module: aba existente com visão geral, custos, capacidade, serviços, planos, pacotes, simulador, rentabilidade, alertas calculados, histórico e configuração; semáforo acessível com texto e ícone, filtros, relatórios CSV/JSON.
- Dados financeiros realizados: comandas fechadas e baixas brutas do clube, explicitamente separados de estimativas; não representam lucro contábil nem conciliação. Alertas são calculados ao consultar, não notificações persistentes externas.
- Reavaliação da ficha por consulta/preview no servidor, sem publicação automática; os snapshots não mudam retroativamente.

## 6. Qualidade e homologação
- `tests/intelligent-pricing.test.cjs`: referências matemáticas, percentuais, capacidade, insumos, cenários, validações e arredondamentos.
- `tests/pricing-postgres-e2e.cjs`: API e serviços com PostgreSQL efêmero real, autenticação simulada como nas suítes existentes, tipos/escopo, conflito de revisão, isolamento, snapshots e aprovação. O workflow existente de PostgreSQL roda esse teste, nunca em produção.
- Antes de qualquer integração a main: executar todos os checks, homologar em branch compatível do Neon, validar navegação desktop/mobile com proprietário real, testar rotinas de backup/rollback e aplicar a migration por Prisma em janela controlada. Não usar a ferramenta em produção até então.

## 7. Escopo além da versão candidata
A versão candidata entrega a precificação integrada. Não é a conclusão de todos os 42 itens; prioridades adicionais (algumas evoluíram na seção 8):
- classificação e rateio de custos gerais entre filiais, centros de custo e recorrências avançadas, vínculo de custos variáveis por evento, remuneração completa por profissional (salário, encargos, comissões progressivas, fundos e bases contratuais) e dados de taxas por meio de pagamento atualizados;
- utilização histórica por assinante-mês elegível, percentis e coortes, créditos, acúmulos e exposição futura, contratos versionados, reajuste de mensalidades sem impacto sobre contratos preexistentes;
- catálogo comercial completo de pacotes, obrigações/resgates e integração de checkout/promoções com exceções aprovadas;
- MRR contratada versionada e receita líquida de estornos, margem realizada com snapshots na venda, comparativos gráficos por categoria/profissional/plano/pacote e evolução temporal;
- alertas persistentes deduplicados e responsáveis, regras e permissões individuais, recomendações detalhadas, PDF/Excel, processamento assíncrono/eventos, teste de navegador com sessão real e homologação.

## 8. Segunda etapa — versão candidata à publicação
- Controle granular por grupos já existentes: acesso exige autorização de precificação, custos e margens; ações têm permissões próprias checadas novamente na transação. Funcionários têm escopo de uma unidade; publicação de preços globais permanece exclusiva do proprietário.
- Planos: aprovação segura de versão para novas adesões (original oculto e bloqueado para novos contratos, sem alterar cobranças recorrentes dos assinantes existentes). Bloqueia aprovação sem ficha e cenário em todas as unidades, sem capacidade, com prejuízo no estresse, contrato em arquivo ou benefícios não suportados. Frequência observada: ciclos pagos completos não estornados em 180 dias, incluindo zeros, média/mediana/P90/P95 de atendimentos registrados; não equivale a resgates validados do benefício.
- Pacotes: preço integral aprovado e versionado por unidade, validade, revisão otimista, margem mínima e histórico. Não cria venda, obrigação de resgate ou baixa financeira automática.
- Cenários de custo fixo, ocupação, insumos, duração, preço, volume e deduções com três resultados comparáveis. Cenários congelados no histórico.
- Dashboard: receita analisada por categoria/profissional, margem ponderada estimada com preço efetivo rateado e custos atuais, receita não analisada explícita, MRR estimada dos contratos ativos vinculados, série de comandas, despesas pagas e baixas brutas do clube em seis competências. Não é lucro realizado contábil.
- Central de alertas recalculados e ciência auditada, deduplicada por impressão digital dos dados; alterações materiais geram novo alerta. Exportação CSV autorizada pela API e filtrada; consulta histórica e exportações protegidas.
- Limitações: resgate/checkout de pacotes, créditos acumuláveis, comissionamento progressivo, conciliação e lucro realizado histórico requerem integrações adicionais; sem venda ou obrigação automática. Aprovação de plano com contrato em PDF exige revisão e criação via fluxo do clube. Sem liberação de exceções deficitárias.
