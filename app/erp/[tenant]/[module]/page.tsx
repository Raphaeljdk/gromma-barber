import { notFound } from "next/navigation";
import { TenantERPView } from "../page";

const MODULES = new Set([
  "dashboard",
  "agenda",
  "agenda-feriados",
  "clientes-bloqueados",
  "clientes-ranking",
  "clientes-historico-compras",
  "clientes",
  "servicos",
  "comandas",
  "assinaturas",
  "assinantes",
  "assinaturas-trocas",
  "assinaturas-cancelados",
  "assinaturas-transacoes",
  "assinaturas-vendas",
  "assinaturas-origem",
  "assinaturas-resgate-pontos",
  "rel-fin-estornos",
  "rel-fin-faturamento",
  "rel-fin-saidas",
  "rel-fin-movimentacoes",
  "rel-fin-vendas-lucro",
  "rel-pro-mc",
  "rel-pro-ticket-clientes",
  "rel-pro-ticket-atendimento",
  "clube-pag",
  "clube-reajustes",
  "clube-pagamentos",
  "clube-recebiveis",
  "clube-cancelados",
  "clube-novos",
  "clube-ativos",
  "clube-pote",
  "clube-planos",
  "clube-inadimplentes",
  "clube-saques",
  "clube-transacoes",

  "mensagens",
  "gromma-ia",
  "promocoes",
  "financeiro",
  "financeiro-contas-pagar",
  "financeiro-contas-receber",
  "financeiro-criar-receita",
  "financeiro-criar-despesa",
  "financeiro-despesas",
  "financeiro-categorias",
  "financeiro-contas-bancarias",
  "financeiro-formas-comanda",
  "financeiro-formas-despesas",
  "financeiro-contabilidade",
  "financeiro-gromma-nf",
  "financeiro-cardex",
  "financeiro-relatorio-entrada",
  "financeiro-relatorio-saida",
  "financeiro-portal-contador",
  "marketing-parceiros",
  "marketing-pontos",
  "marketing-cupons",
  "marketing-promocoes-servicos",
  "marketing-promocoes-produtos",
  "marketing-aniversariantes",
  "relatorios-clientes-novos",
  "rel-cli-frequencia",
  "rel-cli-agendamento",
  "rel-cli-vendas-produtos",
  "rel-cli-servicos",
  "rel-cli-periodo",
  "caixa",
  "caixa-historico",
  "estoque",
  "estoque-balanco",
  "estoque-compras",
  "estoque-notas",
  "estoque-ajuste",
  "auditoria-estoque",
  "auditoria-agendamentos",
  "auditoria-fechamento-caixa",
  "auditoria-produtividade",
  "notificacoes",
  "comissoes",
  "equipe",
  "unidades",
  "dados",
  "identidade",
  "clube-config",
  "relatorios",
  "gerencial",
  "auditoria",
  "documentos",
  "avaliacoes",
  "alertas",
  "treinamentos",
  "configuracoes",
  "plano",
  "fatura",
  "grupos-acesso",
  "funcionarios-destaque",
]);

export default async function ErpModulePage({
  params,
  searchParams,
}: {
  params: Promise<{ tenant: string; module: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { tenant, module } = await params;

  if (!MODULES.has(module)) notFound();

  return (
    <TenantERPView
      params={Promise.resolve({ tenant })}
      searchParams={searchParams}
      moduleId={module}
    />
  );
}
