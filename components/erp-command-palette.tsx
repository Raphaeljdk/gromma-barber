"use client";

import {
  BadgeDollarSign,
  BellRing,
  BookOpenCheck,
  Building2,
  CalendarDays,
  Calculator,
  LineChart,
  ClipboardList,
  CreditCard,
  FileText,
  GraduationCap,
  LayoutDashboard,
  type LucideIcon,
  MessageCircle,
  Mic,
  Square,
  PackageSearch,
  ReceiptText,
  ScrollText,
  Search,
  Settings2,
  Star,
  Store,
  Tags,
  Users,
  UserRoundCog,
  WalletCards,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { getSpeechRecognition, speechErrorMessage, type VoiceRecognition } from "@/lib/search-voice";
import { ERP_NAVIGATION, type ErpNavigationNode } from "@/lib/erp-navigation";

type Props = {
  tenantCode: string;
  planKey: "ESSENTIAL" | "PRO";
  supportHref: string;
  isOwner: boolean;
  canManage: boolean;
  canViewPerformance: boolean;
  canViewPricing?: boolean;
};

const MODULES = [
  { id: "dashboard", label: "Dashboard", group: "Operacional", icon: LayoutDashboard },
  { id: "agenda", label: "Agenda", group: "Operacional", icon: CalendarDays },
  { id: "agenda-feriados", label: "Cadastro de Feriados", group: "Operacional", icon: CalendarDays },
  { id: "clientes", label: "Clientes", group: "Operacional", icon: Users },
  { id: "clientes-bloqueados", label: "Clientes Bloqueados", group: "Operacional", icon: Users },
  { id: "clientes-ranking", label: "Ranking", group: "Operacional", icon: Users },
  { id: "clientes-historico-compras", label: "Histórico de compras", group: "Operacional", icon: Users },
  { id: "caixa", label: "Caixa", group: "Operacional", icon: ClipboardList },
  { id: "caixa-historico", label: "Histórico de caixas", group: "Operacional", icon: ClipboardList },
  { id: "comandas", label: "Comandas", group: "Operacional", icon: ReceiptText },
  { id: "estoque", label: "Estoque", group: "Operacional", icon: PackageSearch },
  { id: "estoque-balanco", label: "Balanço de estoque", group: "Operacional", icon: PackageSearch },
  { id: "estoque-compras", label: "Solicitação de compra", group: "Operacional", icon: PackageSearch, adminOnly: true },
  { id: "estoque-ajuste", label: "Ajuste de estoque", group: "Operacional", icon: PackageSearch, adminOnly: true },
  { id: "estoque-notas", label: "Notas fiscais de entrada", group: "Operacional", icon: PackageSearch, adminOnly: true },
  { id: "totem", label: "Totem / Check-in", group: "Inteligência", icon: Store, proOnly: true },
  { id: "assinaturas-trocas", label: "Troca de assinatura", group: "Gestão", icon: BadgeDollarSign },
  { id: "assinaturas-cancelados", label: "Cancelados por período", group: "Gestão", icon: BadgeDollarSign },
  { id: "assinaturas-transacoes", label: "Históricos de transações", group: "Gestão", icon: BadgeDollarSign },
  { id: "assinaturas-vendas", label: "Vendas novas por período", group: "Gestão", icon: BadgeDollarSign },
  { id: "assinaturas-resgate-pontos", label: "Resgate de pontos", group: "Gestão", icon: BadgeDollarSign },
  { id: "totem-personalizacao", label: "Personalização do totem", group: "Inteligência", icon: Store, proOnly: true, adminOnly: true },
  { id: "rel-fin-estornos", label: "Estornos", group: "Gestão", icon: BadgeDollarSign },
  { id: "rel-fin-faturamento", label: "Faturamento", group: "Gestão", icon: BadgeDollarSign },
  { id: "rel-fin-saidas", label: "Despesas pagas", group: "Gestão", icon: BadgeDollarSign },
  { id: "rel-fin-movimentacoes", label: "Movimentações", group: "Gestão", icon: BadgeDollarSign },
  { id: "rel-fin-vendas-lucro", label: "Vendas e lucro", group: "Gestão", icon: BadgeDollarSign },
  { id: "rel-pro-mc", label: "MC por profissional", group: "Gestão", icon: BadgeDollarSign },
  { id: "rel-pro-ticket-clientes", label: "Ticket médio por clientes distintos", group: "Gestão", icon: BadgeDollarSign },
  { id: "rel-pro-ticket-atendimento", label: "Ticket médio por atendimento", group: "Gestão", icon: BadgeDollarSign },
  { id: "assinaturas-origem", label: "Vendas por origem", group: "Gestão", icon: BadgeDollarSign },
  { id: "assinantes", label: "Quantidade de assinantes", group: "Gestão", icon: BadgeDollarSign },
  { id: "assinaturas", label: "Clube / Assinaturas", group: "Assinaturas", icon: BadgeDollarSign },
  { id: "clube-pag", label: "Dashboard Gromma Pag", group: "Assinaturas", icon: BadgeDollarSign },
  { id: "clube-reajustes", label: "Programar reajuste", group: "Assinaturas", icon: BadgeDollarSign, ownerOnly: true },
  { id: "clube-pagamentos", label: "Calendário de assinaturas", group: "Assinaturas", icon: BadgeDollarSign },
  { id: "clube-recebiveis", label: "Calendário de recebíveis", group: "Assinaturas", icon: BadgeDollarSign },
  { id: "clube-cancelados", label: "Clientes cancelados", group: "Assinaturas", icon: BadgeDollarSign },
  { id: "clube-novos", label: "Novos contratos", group: "Assinaturas", icon: BadgeDollarSign },
  { id: "clube-ativos", label: "Contratos ativos", group: "Assinaturas", icon: BadgeDollarSign },
  { id: "clube-planos", label: "Planos", group: "Assinaturas", icon: BadgeDollarSign },
  { id: "clube-pote", label: "Distribuição do pote", group: "Assinaturas", icon: BadgeDollarSign },
  { id: "clube-inadimplentes", label: "Inadimplentes", group: "Assinaturas", icon: BadgeDollarSign },
  { id: "clube-saques", label: "Solicitar saque", group: "Assinaturas", icon: BadgeDollarSign, ownerOnly: true },
  { id: "clube-transacoes", label: "Transações financeiras", group: "Assinaturas", icon: BadgeDollarSign },
  { id: "gerencial", label: "Gerencial", group: "Gestão", icon: LayoutDashboard },
  { id: "auditoria-estoque", label: "Auditoria de estoque", group: "Gestão", icon: ScrollText, adminOnly: true },
  { id: "auditoria-agendamentos", label: "Auditoria de agendamentos", group: "Gestão", icon: ScrollText, adminOnly: true },
  { id: "auditoria-fechamento-caixa", label: "Fechamento de caixa", group: "Gestão", icon: WalletCards, adminOnly: true },
  { id: "auditoria-produtividade", label: "Produtividade", group: "Gestão", icon: CalendarDays, adminOnly: true },
  { id: "notificacoes", label: "Notificações", group: "Gestão", icon: BellRing, ownerOnly: true },
  { id: "relatorios", label: "Relatórios", group: "Gestão", icon: FileText },
  { id: "comissoes", label: "Comissões", group: "Gestão", icon: ScrollText },
  { id: "auditoria", label: "Auditoria", group: "Gestão", icon: ScrollText, adminOnly: true },
  { id: "alertas", label: "Alertas", group: "Gestão", icon: BellRing },
  { id: "promocoes", label: "Promoções", group: "Marketing e Promoções", icon: Tags },
  { id: "gromma-ia", label: "Gromma I.A. · Mensagens e follow-up", group: "Inteligência", icon: MessageCircle },
  { id: "skills", label: "Skills", group: "Inteligência", icon: GraduationCap },
  { id: "performance", label: "Performance", group: "Inteligência", icon: LineChart },
  { id: "precificacao", label: "Precificação", group: "Inteligência", icon: Calculator, ownerOnly: true },
  { id: "marketing-parceiros", label: "Parceiros do Clube", group: "Marketing e Promoções", icon: Users, ownerOnly: true },
  { id: "marketing-pontos", label: "Pontos e recompensas", group: "Marketing e Promoções", icon: BadgeDollarSign, ownerOnly: true },
  { id: "marketing-cupons", label: "Cupons", group: "Marketing e Promoções", icon: Tags, ownerOnly: true },
  { id: "marketing-aniversariantes", label: "Aniversariante da semana", group: "Marketing e Promoções", icon: Star, ownerOnly: true },
  { id: "rel-cli-frequencia", label: "Frequência do cliente", group: "Gestão", icon: Users },
  { id: "rel-cli-agendamento", label: "Histórico de agendamento", group: "Gestão", icon: Users },
  { id: "rel-cli-vendas-produtos", label: "Histórico de vendas de produtos", group: "Gestão", icon: Users },
  { id: "rel-cli-servicos", label: "Serviços", group: "Gestão", icon: Users },
  { id: "rel-cli-periodo", label: "Período e serviços", group: "Gestão", icon: Users },
  { id: "relatorios-clientes-novos", label: "Clientes novos", group: "Gestão", icon: Users },
  { id: "avaliacoes", label: "Avaliações", group: "Marketing e Promoções", icon: Star },
  { id: "dados", label: "Dados gerais", group: "Empresa", icon: Building2 },
  { id: "identidade", label: "Identidade visual", group: "Empresa", icon: Store },
  { id: "clube-config", label: "Apresentação do Clube", group: "Empresa", icon: BadgeDollarSign },
  { id: "unidades", label: "Unidades / Filiais", group: "Empresa", icon: Building2 },
  { id: "equipe", label: "Profissionais", group: "Empresa", icon: UserRoundCog },
  { id: "funcionarios-destaque", label: "Funcionários em destaque", group: "Empresa", icon: Star, ownerOnly: true },
  { id: "grupos-acesso", label: "Grupos de acesso", group: "Empresa", icon: Users, ownerOnly: true },
  { id: "equipe/novo", label: "Cadastrar profissional", group: "Empresa", icon: UserRoundCog, ownerOnly: true },
  { id: "servicos", label: "Serviços", group: "Empresa", icon: Store },
  { id: "documentos", label: "Documentos", group: "Empresa", icon: FileText },
  { id: "treinamentos", label: "Tutoriais / Cursos", group: "Empresa", icon: BookOpenCheck },
  { id: "configuracoes", label: "Configurações", group: "Empresa", icon: Settings2 },
  { id: "plano", label: "Meu plano", group: "Empresa", icon: BadgeDollarSign },
  { id: "fatura", label: "Fatura", group: "Empresa", icon: FileText, ownerOnly: true },
  { id: "financeiro", label: "Financeiro", group: "Financeiro", icon: WalletCards },
  { id: "financeiro-contas-pagar", label: "Contas a pagar", group: "Financeiro", icon: WalletCards },
  { id: "financeiro-contas-receber", label: "Contas a receber", group: "Financeiro", icon: WalletCards },
  { id: "financeiro-criar-receita", label: "Criar receita", group: "Financeiro", icon: BadgeDollarSign, ownerOnly: true },
  { id: "financeiro-criar-despesa", label: "Criar despesas", group: "Financeiro", icon: ReceiptText, ownerOnly: true },
  { id: "financeiro-despesas", label: "Despesas", group: "Financeiro", icon: ReceiptText },
  { id: "financeiro-categorias", label: "Categorias financeiras", group: "Financeiro", icon: Tags, ownerOnly: true },
  { id: "financeiro-contas-bancarias", label: "Contas bancárias", group: "Financeiro", icon: Building2, ownerOnly: true },
  { id: "financeiro-formas-comanda", label: "Formas de pagamento · Comanda", group: "Financeiro", icon: CreditCard, ownerOnly: true },
  { id: "financeiro-formas-despesas", label: "Formas de pagamento · Despesas", group: "Financeiro", icon: CreditCard, ownerOnly: true },
  { id: "financeiro-contabilidade", label: "Contabilidade", group: "Financeiro", icon: ScrollText },
  { id: "financeiro-gromma-nf", label: "Gromma NF", group: "Financeiro", icon: ReceiptText },
  { id: "financeiro-cardex", label: "Kardex", group: "Financeiro", icon: PackageSearch },
  { id: "financeiro-relatorio-entrada", label: "Relatório de entrada", group: "Financeiro", icon: FileText },
  { id: "financeiro-relatorio-saida", label: "Relatório de saída", group: "Financeiro", icon: FileText },
  { id: "financeiro-portal-contador", label: "Portal do contador", group: "Financeiro", icon: FileText },
] as const;

type SearchModule = {
  id: string;
  label: string;
  group: string;
  icon: LucideIcon;
  proOnly?: boolean;
  adminOnly?: boolean;
  ownerOnly?: boolean;
  pending?: boolean;
};

function plannedSearchNodes(nodes: readonly ErpNavigationNode[], group: string): SearchModule[] {
  return nodes.flatMap((node) => [
    ...(!node.route && !node.children?.length && !node.adminOnly
      ? [{ id: node.id, label: node.label, group, icon: FileText, pending: true }]
      : []),
    ...plannedSearchNodes(node.children ?? [], group),
  ]);
}

const SEARCH_MODULES: SearchModule[] = [
  ...MODULES,
  ...ERP_NAVIGATION.flatMap((sector) => plannedSearchNodes(sector.items, sector.label)),
];

function routeFor(tenantCode: string, id: string) {
  const base = `/erp/${encodeURIComponent(tenantCode)}`;
  if (id === "dashboard") return base;
  return `${base}/${id}`;
}

export function ErpCommandPalette({ tenantCode, planKey, supportHref, isOwner, canManage, canViewPerformance, canViewPricing=isOwner }: Props) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const modal = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [query, updateQuery] = useState("");
  const [aiIds, setAiIds] = useState<string[]>([]);
  const [aiStatus, setAiStatus] = useState<"idle"|"loading"|"ai"|"local">("idle");
  const voiceRef = useRef<VoiceRecognition|null>(null);
  const [listening,setListening]=useState(false);
  const [voiceMessage,setVoiceMessage]=useState("");
  const timeoutRef=useRef<ReturnType<typeof setTimeout>|null>(null);
  const clearVoiceTimer=useCallback(()=>{
    if(timeoutRef.current!==null){clearTimeout(timeoutRef.current);timeoutRef.current=null;}
  },[]);
  const cancelVoice=useCallback(()=>{
    clearVoiceTimer();
    const current=voiceRef.current;
    voiceRef.current=null;
    if(current){current.onresult=null;current.onerror=null;current.onend=null;try{current.abort();}catch{}}
  },[clearVoiceTimer]);
  const setQuery=useCallback((value:string)=>{
    updateQuery(value);
    setAiIds([]);
    setAiStatus(value.trim().length>=3?"loading":"idle");
  },[]);
  const dismiss=useCallback(()=>{
    cancelVoice();
    setListening(false);
    setVoiceMessage("");
    setQuery("");
    setOpen(false);
  },[cancelVoice,setQuery]);
  function startVoice(){
    setOpen(true);
    if(voiceRef.current){try{voiceRef.current.stop();setVoiceMessage("Finalizando transcrição…");}catch{cancelVoice();setListening(false);}return;}
    const Recognition=getSpeechRecognition(window);
    if(!Recognition){setVoiceMessage("Este navegador não oferece reconhecimento de voz. Use a busca digitada.");return;}
    let recognition:VoiceRecognition;
    try{recognition=new Recognition();}catch{setVoiceMessage("Não foi possível iniciar o microfone. Use a busca digitada.");return;}
    voiceRef.current=recognition;
    recognition.lang="pt-BR";
    recognition.continuous=false;
    recognition.interimResults=false;
    recognition.maxAlternatives=1;
    recognition.onresult=(event)=>{
      if(voiceRef.current!==recognition)return;
      const phrase=Array.from(event.results).slice(event.resultIndex).filter(result=>result.isFinal).map(result=>result[0]?.transcript??"").join(" ").trim().slice(0,180);
      if(phrase){setQuery(phrase);setVoiceMessage("Áudio transcrito. Confira a pesquisa e escolha um resultado.");}
      else setVoiceMessage("Não consegui identificar a fala. Tente novamente ou digite.");
    };
    recognition.onerror=(event)=>{
      if(voiceRef.current!==recognition)return;
      setVoiceMessage(speechErrorMessage(event.error));cancelVoice();setListening(false);
    };
    recognition.onend=()=>{
      if(voiceRef.current!==recognition)return;
      clearVoiceTimer();voiceRef.current=null;setListening(false);
      setVoiceMessage(previous=>previous==="Ouvindo… fale o que deseja pesquisar."||previous==="Finalizando transcrição…"?"Nenhuma fala reconhecida. Tente novamente ou digite.":previous);
    };
    try{recognition.start();setListening(true);setVoiceMessage("Ouvindo… fale o que deseja pesquisar.");timeoutRef.current=setTimeout(()=>{if(voiceRef.current===recognition){cancelVoice();setListening(false);setVoiceMessage("Tempo de escuta encerrado. Tente novamente ou digite.");}},30000);}
    catch{cancelVoice();setListening(false);setVoiceMessage("Não foi possível iniciar o microfone. Verifique as permissões.");}
  }
  useEffect(()=>()=>cancelVoice(),[cancelVoice]);
  useEffect(()=>{
    if(!open){cancelVoice();}
  },[open,cancelVoice]);


  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        if(open)dismiss();else setOpen(true);
      }
      if (event.key === "Escape") dismiss();
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open,dismiss]);

  useEffect(() => {
    const previous = document.body.style.overflow;
    const focus = document.activeElement;
    const dialog = modal.current;
    if (open) {
      dialog?.showModal();
      inputRef.current?.focus();
      document.body.style.overflow = "hidden";
    }
    return () => {
      if(open){
        dialog?.close();
        document.body.style.overflow = previous;
        if(focus instanceof HTMLElement) focus.focus();
      }
    };
  }, [open]);

  // Consulta por intenção sem enviar clientes/valores do negócio ao modelo.
  // Mantém filtros locais quando o gateway não está configurado ou não responde.
  useEffect(() => {
    const phrase=query.trim();
    if(!open||phrase.length<3){
      return;
    }
    const controller=new AbortController();
    const timer=window.setTimeout(async()=>{
      try{
        const resp=await fetch(`/erp/${encodeURIComponent(tenantCode)}/api/ai-search`,{
          method:"POST",headers:{"Content-Type":"application/json"},
          body:JSON.stringify({query:phrase}),signal:controller.signal,
        });
        if(!resp.ok)throw Error("AI unavailable");
        const data=await resp.json() as {ids?:string[];source?:"ai"|"local"};
        setAiIds(Array.isArray(data.ids)?data.ids.slice(0,3):[]);
        setAiStatus(data.source==="ai"?"ai":"local");
      }catch{
        if(!controller.signal.aborted){setAiIds([]);setAiStatus("local");}
      }
    },420);
    return()=>{window.clearTimeout(timer);controller.abort();};
  },[query,open,tenantCode]);

  const filtered = useMemo(() => {
    const normalize=(value:string)=>value.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
    const normalized = normalize(query.trim());
    const accessible = SEARCH_MODULES.filter((item) =>
      (!("ownerOnly" in item) || !item.ownerOnly || isOwner || (item.id==="precificacao"&&canViewPricing)) &&
      (!("adminOnly" in item) || !item.adminOnly || canManage) &&
      (item.id !== "performance" || canViewPerformance) && (item.id!=="precificacao"||canViewPricing)
    );
    if (!normalized) return accessible.filter(item => MODULES.some(module => module.id === item.id));
    const quickTerms:Record<string,string[]> = {
      "equipe":["profission","funcionari","barbeir","colaborador","equipe","staff"],
      "comissoes":["comiss","pote","repasse","pagamento do barbeiro"],
      "agenda":["agenda","marcar horario","agendar","compromisso"],
      "financeiro-gromma-nf":["nota fiscal","notas fiscais","nf-e","nfs-e","sefaz","fiscal"],
      "financeiro":["receita","despesa","lucro","fluxo de caixa","saldo"],
      "rel-fin-saidas":["despesas pagas","despesa paga","contas pagas","saidas pagas","gastos pagos","pagamentos realizados"],
      "caixa":["caixa","abrir caixa","fechar caixa","sangria"],
      "clientes":["cliente","consumidor","cadastro cliente"],
      "servicos":["serviço","servico","corte","barba","preço do corte"],
      "assinaturas":["clube","assinante","assinatura","mensalidade"],
      "relatorios":["relatório","relatorio","indicador","resultado"],
      "performance":["comparar","metas","faturamento","performance","desempenho","produtividade","taxa de comparecimento"],
      "precificacao":["precificacao","preco","custo de produto","formacao de preco"],
      "estoque":["estoque","produto","mercadoria","inventário"],
    };
    const ranked=accessible.map((item)=>{
      const normalizedText=normalize(`${item.label} ${item.group}`);
      const direct=item.id==="performance" && normalized.includes("comparar")?30:normalizedText.includes(normalized)?10:0;
      const synonyms=quickTerms[item.id]?.some(word=>normalized.includes(normalize(word)))?(item.id==="rel-fin-saidas"?15:5):0;
      const ai=aiIds.includes(item.id)?20-aiIds.indexOf(item.id):0;
      return {item,rank:direct+synonyms+ai};
    }).filter(x=>x.rank>0);
    ranked.sort((a,b)=>b.rank-a.rank);
    return ranked.map(x=>x.item);
  }, [query, isOwner, canManage, canViewPerformance, canViewPricing, aiIds]);

  function openModule(id: string, proOnly?: boolean) {
    dismiss();
    if (proOnly && planKey !== "PRO") {
      router.push(routeFor(tenantCode, "plano"));
      return;
    }
    router.push(routeFor(tenantCode, id)+(id==="performance" && query.toLowerCase().includes("comparar")?"?view=comparativos":""));
  }

  return (
    <>
      <div className="erp-voice-search-trigger">
        <button className="erp-command-trigger" type="button" onClick={() => setOpen(true)}>
          <Search size={16} />
          <span>Busca com IA</span>
          <kbd>⌘K</kbd>
        </button>
        <button className="erp-voice-mic" type="button" onClick={startVoice} aria-label="Pesquisar por voz" title="Pesquisar por voz"><Mic size={17}/></button>
      </div>

      {open && (
        <dialog className="gromma-search" ref={modal} aria-label="Busca com IA" onCancel={()=>dismiss()}>
        <div className="erp-command-overlay" role="presentation" onMouseDown={() => dismiss()}>
          <section
            className="erp-command-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="Busca inteligente do ERP"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <div className="erp-command-input-row">
              <Search size={19} />
              <input
                ref={inputRef}
                value={query}
                onChange={(event) => {if(voiceRef.current){cancelVoice();setListening(false);}setVoiceMessage("");setQuery(event.target.value);}}
                onKeyDown={(event) => {
                  if(event.key==="Enter"&&!listening&&filtered.length>0){
                    event.preventDefault();
                    const first=filtered[0];
                    openModule(first.id,"proOnly" in first ? first.proOnly : false);
                  }
                }}
                placeholder="Ex.: quero conferir minhas comissões"
              />
              <button type="button" className="erp-voice-mic" aria-pressed={listening} aria-label={listening?"Parar escuta":"Pesquisar por voz"} title={listening?"Parar escuta":"Pesquisar por voz"} onClick={startVoice}>{listening?<Square size={16}/>:<Mic size={18}/>}</button>
              <button type="button" onClick={() => dismiss()} aria-label="Fechar busca">
                <X size={18} />
              </button>
            </div>

            {voiceMessage&&<div className="erp-voice-feedback" role="status">{voiceMessage}</div>}
            <div className="erp-ai-search-feedback" role="status">{aiStatus==="loading"?"Interpretando sua busca…":aiStatus==="ai"?"Sugestões por IA · nenhuma ação será executada automaticamente":query.trim()?"Sugestões locais · busca inteligente disponível quando o serviço de IA responder":"Digite o que deseja fazer no ERP"}</div>
            <div className="erp-command-results">
              {filtered.map((item) => {
                const Icon = item.icon;
                const locked = Boolean("proOnly" in item && item.proOnly && planKey !== "PRO");
                const pending = "pending" in item && Boolean(item.pending);
                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={pending}
                    title={pending ? "Funcionalidade prevista para implementação" : undefined}
                    onClick={() => {
                      if (!pending) openModule(item.id, "proOnly" in item ? item.proOnly : false);
                    }}
                  >
                    <span className="erp-command-result-icon"><Icon size={18} /></span>
                    <span>
                      <strong>{item.label}</strong>
                      <small>{pending ? `${item.group} · Previsto` : locked ? "Disponível no plano Pro" : item.group}</small>
                    </span>
                  </button>
                );
              })}

              <a href={supportHref}>
                <span className="erp-command-result-icon"><MessageCircle size={18} /></span>
                <span><strong>Suporte GROMMA</strong><small>Contato com a equipe</small></span>
              </a>

              {!filtered.length && <div className="erp-command-empty">{aiStatus==="loading"?"Buscando sugestões…":"Nenhuma tela encontrada. Experimente explicar o que deseja fazer."}</div>}
            </div>

            <footer className="erp-command-footer">
              <span>ENTER para abrir</span>
              <span>ESC para fechar</span>
              <span>Páginas isoladas por tenant</span>
            </footer>
          </section>
        </div></dialog>
      )}
    </>
  );
}
