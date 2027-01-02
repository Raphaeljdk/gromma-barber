"use client";

import {centralTabs} from "@/lib/central-model";
import Link from "next/link";
import { GrommaLogo } from "@/components/gromma-logo";
import {
  BadgeDollarSign,
  BellRing,
  BookOpenCheck,
  Building2,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  FolderOpen,
  GraduationCap,
  type LucideIcon,
  FileText,
  LayoutDashboard,
  LineChart,
  LogOut,
  Menu,
  MessageCircle,
  PackageSearch,
  ReceiptText,
  ScrollText,
  Calculator,
  Settings2,
  Star,
  Store,
  Sparkles,
  Tags,
  Users,
  UserRoundCog,
  WalletCards,
  X,
} from "lucide-react";
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ERP_NAVIGATION, ERP_NAVIGATION_EXTRA, isFixedNavigationSector, primaryNavigationItemId, type ErpNavigationNode, type ErpNavigationSector } from "@/lib/erp-navigation";

function CentralFavorites({base,email,owner,pro,account}:{base:string;email:string;owner:boolean;pro:boolean;account:boolean}){
 const [items,setItems]=useState<string[]>([]);
 useEffect(()=>{
  function update(){try{const saved=JSON.parse(localStorage.getItem(base+email+"-favoritos")||"[]");setItems(Array.isArray(saved)?saved:[])}catch{setItems([])}}
  update();window.addEventListener("pageshow",update);return()=>window.removeEventListener("pageshow",update);
 },[base,email]);
 return <>{centralTabs(owner,pro,account).filter(([key])=>items.includes(key)).map(([key,label])=><Link key={key} href={base+"/central?area="+key} className="erp-nav-item" prefetch={false}><Star size={16}/>{label}</Link>)}</>;
}
type Props = {
  business: string;
  tenantCode: string;
  city: string;
  state: string;
  units: number;
  users: number;
  planKey: "ESSENTIAL" | "PRO";
  planName: string;
  planPrice: string;
  email: string;
  viewerType: "TENANT" | "ADMIN";
  canManage: boolean;
  canViewPerformance: boolean;
  canViewPricing?: boolean;
  isOwner: boolean;
  notificationCount: number;
  supportHref: string;
  logoutAction?: () => Promise<void>;
};

const MobileNavigationContext = createContext<{ open: boolean; setOpen: (open: boolean) => void } | null>(null);

export function ErpMobileNavigationProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return <MobileNavigationContext.Provider value={{ open, setOpen }}>{children}</MobileNavigationContext.Provider>;
}

export function ErpMobileMenuButton() {
  const navigation = useContext(MobileNavigationContext);
  if (!navigation) return null;
  return <button type="button" className="erp-header-menu" aria-label="Abrir menu do ERP"
    aria-expanded={navigation.open} aria-controls="erp-mobile-navigation"
    onClick={() => navigation.setOpen(true)}>
    <Menu size={20} aria-hidden="true" /><span>Menu</span>
  </button>;
}

const NAV_GROUPS: readonly ErpNavigationSector[] = ERP_NAVIGATION
  .map((sector) => {
  const extraRoutes: Record<string, readonly string[]> = {
    empresa: ["documentos", "treinamentos", "configuracoes"],
  };
  const extras = ERP_NAVIGATION_EXTRA.filter((item) =>
    extraRoutes[sector.id]?.includes(item.route ?? "")
  );
  // Keep every existing module reachable, but remove the nested
  // "Outras ferramentas" section: extras are now direct sector links.
  return extras.length ? { ...sector, items: [...sector.items, ...extras] } : sector;
});

const SECTOR_ICONS: Record<string, LucideIcon> = {
  operacional: LayoutDashboard,
  assinaturas: BadgeDollarSign,
  gestao: ScrollText,
  marketing: Tags,
  empresa: Building2,
  financeiro: WalletCards,
  inteligencia: Sparkles,
};

const MODULE_ICONS: Record<string, LucideIcon> = {
  dashboard: LayoutDashboard, agenda: CalendarDays, clientes: Users,
  caixa: ClipboardList, comandas: ReceiptText, estoque: PackageSearch,
  assinaturas: BadgeDollarSign, gerencial: LayoutDashboard, auditoria: ScrollText,
  relatorios: FileText, comissoes: ScrollText, promocoes: Tags, mensagens: MessageCircle,
  avaliacoes: Star, unidades: Building2, equipe: UserRoundCog, servicos: Store,
  documentos: FileText, treinamentos: BookOpenCheck, configuracoes: Settings2,
  plano: BadgeDollarSign, financeiro: WalletCards, alertas: BellRing, totem: Store,
  "gromma-nf": ReceiptText, "financeiro-gromma-nf": ReceiptText, "standalone-gromma-ia": Sparkles, "gromma-ia": Sparkles, skills: GraduationCap,
  performance: LineChart, precificacao: Calculator,
};

function itemIncludesNavId(node: ErpNavigationNode, id: string | undefined): boolean {
  return Boolean(id) && (node.id === id || Boolean(node.children?.some((child) => itemIncludesNavId(child, id))));
}


function routeFor(tenantCode: string, id: string) {
  const base = `/erp/${encodeURIComponent(tenantCode)}`;
  if (id === "dashboard") return base;
  return `${base}/${id}`;
}

export function ErpSidebar({
  business,
  tenantCode,
  city,
  state,
  units,
  users,
  planKey,
  planName,
  planPrice,
  email,
  viewerType,
  canManage,
  canViewPerformance,
  canViewPricing,
  isOwner,
  supportHref,
  logoutAction,
}: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const prefetchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  function cancelPrefetch() {
    if (prefetchTimer.current !== null) clearTimeout(prefetchTimer.current);
    prefetchTimer.current = null;
  }
  function prefetchOnIntent(href: string) {
    cancelPrefetch();
    if (href === pathname) return;
    prefetchTimer.current = setTimeout(() => {
      prefetchTimer.current = null;
      router.prefetch(href);
    }, 250);
  }
  useEffect(() => () => cancelPrefetch(), [pathname]);
  const [collapsed, setCollapsed] = useState(false);
  const navigation = useContext(MobileNavigationContext);
  const [legacyMobileOpen, setLegacyMobileOpen] = useState(false);
  const mobileOpen = navigation?.open ?? legacyMobileOpen;
  const setMobileOpen = navigation?.setOpen ?? setLegacyMobileOpen;
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
  const [expandedNodes, setExpandedNodes] = useState<Record<string, boolean>>({});

  const active = useMemo(() => {
    const base = `/erp/${encodeURIComponent(tenantCode)}`;
    if (pathname === base || pathname === `${base}/`) return "dashboard";
    const segment = pathname.slice(base.length).split("/").filter(Boolean)[0];
    return segment || "dashboard";
  }, [pathname, tenantCode]);

  const activeNavItemId = useMemo(() => primaryNavigationItemId(active), [active]);
  const activeGroup = NAV_GROUPS.find((group) =>
    group.items.some((item) => itemIncludesNavId(item, activeNavItemId))
  )?.id;

  const [lastActive,rememberActive]=useState("");
  if(active!==lastActive){
    rememberActive(active);
    // Keep the current section discoverable after navigating via search or links.
    if (activeGroup && !isFixedNavigationSector(activeGroup)) {
      setExpandedGroups((previous) => ({ ...previous, [activeGroup]: true }));
    }
  }

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = mobileOpen ? "hidden" : previousOverflow;
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [mobileOpen]);

  useEffect(() => {
    if (!mobileOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMobileOpen(false);
    };
    const desktop = window.matchMedia("(min-width: 851px)");
    const closeOnDesktop = () => { if (desktop.matches) setMobileOpen(false); };
    document.addEventListener("keydown", closeOnEscape);
    desktop.addEventListener("change", closeOnDesktop);
    return () => {
      document.removeEventListener("keydown", closeOnEscape);
      desktop.removeEventListener("change", closeOnDesktop);
    };
  }, [mobileOpen, setMobileOpen]);

  function goBack() {
    setMobileOpen(false);
    if (window.history.length > 1) router.back();
    else router.push("/login");
  }

  function renderNavItem(item: ErpNavigationNode, depth = 0): React.ReactNode {
    if (item.route==="precificacao"&&!(canViewPricing??isOwner)) return null;
    if ((item.adminOnly && !canManage) || (item.ownerOnly && !isOwner && item.route!=="precificacao")) return null;
    if (item.route === "performance" && !canViewPerformance) return null;

    // Profissionais e Serviços têm uma única entrada no menu. Cadastro,
    // edição e destaque continuam acessíveis dentro de suas páginas.
    const compactModule = item.id === "empresa-profissionais" || item.id === "empresa-servicos";
    const visibleChildren = compactModule ? [] :
      item.children?.filter((child) => (!child.adminOnly || canManage) && (!child.ownerOnly || isOwner)) ?? [];
    const hasChildren = visibleChildren.length > 0;
    const activeItem = item.id === activeNavItemId;
    const activeInside = hasChildren && visibleChildren.some((child) => itemIncludesNavId(child, activeNavItemId));
    const expanded = expandedNodes[item.id] ?? (activeInside || (activeItem && hasChildren));
    const isLocked = Boolean(item.proOnly && planKey !== "PRO");
    const Icon = MODULE_ICONS[item.route ?? item.id] ?? (hasChildren ? FolderOpen : FileText);
    const labelContent = <>
      <span className="erp-nav-icon" aria-hidden="true"><Icon size={16} strokeWidth={1.7} /></span>
      <span className="erp-sidebar-label">{item.label}</span>
    </>;

    const toggleChildren = () => setExpandedNodes((current) => ({ ...current, [item.id]: !expanded }));
    return <div className={["erp-nav-tree-item", depth ? "is-nested" : "", hasChildren ? "has-children" : "", expanded ? "is-expanded" : ""].join(" ")} key={item.id} data-nav-id={item.id}>
      <div className="erp-nav-tree-row" style={{ ["--erp-depth" as string]: depth }}>
        {item.route ? (
          <Link
            scroll={false}
            href={routeFor(tenantCode, isLocked ? "plano" : item.route)}
            prefetch={false}
            onMouseEnter={() => prefetchOnIntent(routeFor(tenantCode, isLocked ? "plano" : item.route!))}
            onFocus={() => prefetchOnIntent(routeFor(tenantCode, isLocked ? "plano" : item.route!))}
            onMouseLeave={cancelPrefetch}
            onBlur={cancelPrefetch}
            className={["erp-nav-item", activeItem ? "active" : "", activeInside ? "has-active-child" : "", isLocked ? "locked" : ""].join(" ")}
            onClick={() => { cancelPrefetch(); setMobileOpen(false); }}
            aria-current={activeItem ? "page" : undefined}
            title={collapsed ? item.label : undefined}
          >
            {labelContent}
            {isLocked ? <span className="erp-nav-plan-tag">PRO</span> : activeItem ? <span className="erp-nav-active-dot" /> : null}
          </Link>
        ) : hasChildren ? (
          <button type="button" className={["erp-nav-item", "erp-nav-parent-button", activeInside ? "has-active-child" : ""].join(" ")}
            aria-expanded={expanded} aria-controls={`erp-nav-children-${item.id}`}
            onClick={toggleChildren}>
            {labelContent}
          </button>
        ) : (
          <span className="erp-nav-item erp-nav-planned" title="Funcionalidade prevista para implementação">
            {labelContent}
            <span className="erp-nav-planned-tag">Previsto</span>
          </span>
        )}
        {hasChildren && item.route && (
          <button type="button" className="erp-nav-tree-toggle"
            aria-label={expanded ? `Recolher ${item.label}` : `Expandir ${item.label}`}
            aria-controls={`erp-nav-children-${item.id}`}
            aria-expanded={expanded}
            onClick={toggleChildren}><ChevronDown size={16} aria-hidden="true" /></button>
        )}
        {hasChildren && !item.route && (
          <ChevronDown className="erp-nav-tree-inline-chevron" size={15} aria-hidden="true" />
        )}
      </div>
      {hasChildren && expanded && (
        <div className="erp-nav-tree-children" id={`erp-nav-children-${item.id}`}>
          {visibleChildren.map((child) => renderNavItem(child, depth + 1))}
        </div>
      )}
    </div>;
  }

  return (
    <>
      {!navigation && <button
        className="erp-mobile-trigger"
        type="button"
        onClick={() => setMobileOpen(true)}
        aria-label="Abrir menu do ERP"
        aria-expanded={mobileOpen}
        aria-controls="erp-mobile-navigation"
      >
        <Menu size={20} />
        <span>Menu</span>
      </button>}

      {mobileOpen && (
        <button
          className="erp-sidebar-overlay"
          type="button"
          aria-label="Fechar menu"
          onClick={() => setMobileOpen(false)}
        />
      )}

      <aside
        id="erp-mobile-navigation"
        aria-label="Navegação do ERP"
        className={[
          "demo-sidebar",
          "erp-sidebar",
          collapsed ? "is-collapsed" : "",
          mobileOpen ? "is-mobile-open" : "",
        ].join(" ")}
      >
        <div className="erp-sidebar-head">
          <Link href="/" className="brand erp-brand gromma-platform-brand gromma-platform-brand--sidebar" title="GROMMA BARBER" aria-label="GROMMA BARBER - início">
            <GrommaLogo variant="horizontal" />
            <GrommaLogo variant="mark" />
          </Link>

          <button
            type="button"
            className="erp-mobile-close"
            onClick={() => setMobileOpen(false)}
            aria-label="Fechar menu"
          >
            <X size={19} />
          </button>

          <button
            type="button"
            className="erp-collapse"
            onClick={() => setCollapsed((value) => !value)}
            aria-label={collapsed ? "Expandir menu" : "Recolher menu"}
            title={collapsed ? "Expandir menu" : "Recolher menu"}
          >
            {collapsed ? <ChevronRight size={17} /> : <ChevronLeft size={17} />}
          </button>
        </div>

        <div className="gromma-sidebar-business">
          <span className="gromma-sidebar-monogram" aria-hidden="true">{business.slice(0,1).toUpperCase()}</span>
          <span className="gromma-sidebar-business-copy">
            <strong title={business}>{business}</strong>
            <small>{city}/{state} · {units} {units === 1 ? "filial" : "filiais"}</small>
          </span>
        </div>
        <div className="gromma-sidebar-quicklinks">
          <a href={supportHref} title="Suporte"><MessageCircle size={16}/><span className="erp-sidebar-label">Suporte</span></a>
          <button type="button" onClick={goBack} title="Voltar"><ChevronLeft size={16}/><span className="erp-sidebar-label">Voltar</span></button>
        </div>

        <nav className="erp-nav" aria-label="Módulos do ERP">
          {NAV_GROUPS.map((group) => {
            const alwaysVisible = isFixedNavigationSector(group.id);
            const expanded = !collapsed && (alwaysVisible || (expandedGroups[group.id] ?? group.id === activeGroup));
            const SectorIcon = SECTOR_ICONS[group.id] ?? LayoutDashboard;
            return <div className={["erp-nav-group", "erp-nav-sector", expanded ? "is-expanded" : "", activeGroup === group.id ? "has-active-module" : ""].join(" ")} key={group.id} data-sector={group.id}>
              {alwaysVisible ? (
                <div className="erp-nav-sector-heading erp-nav-sector-watermark" aria-label={`Seção ${group.label}`}>
                  <span className="erp-nav-sector-copy"><strong>{group.label}</strong></span>
                </div>
              ) : (
                <button
                  type="button"
                  className="erp-nav-sector-heading"
                  aria-controls={`erp-sector-${group.id}`}
                  aria-expanded={expanded}
                  onClick={() => {
                    if (collapsed) setCollapsed(false);
                    setExpandedGroups((previous) => ({ ...previous, [group.id]: !expanded }));
                  }}
                  title={group.label}
                >
                  <SectorIcon size={17} strokeWidth={1.8} aria-hidden="true" />
                  <span className="erp-nav-sector-copy">
                    <strong>{group.label}</strong>
                    <small>{group.description}</small>
                  </span>
                  <ChevronDown className="erp-nav-sector-chevron" size={16} aria-hidden="true" />
                </button>
              )}
              {expanded && <div className="erp-nav-sector-items" id={`erp-sector-${group.id}`}>
                {group.items.map((item) => renderNavItem(item, 0))}
              </div>}
            </div>;
          })}
          <Link className="erp-nav-item" href={`/erp/${encodeURIComponent(tenantCode)}/central`} prefetch={false}><LayoutDashboard size={17}/> Central Gromma</Link>
          <CentralFavorites base={`/erp/${encodeURIComponent(tenantCode)}`} email={email} owner={isOwner||viewerType==="ADMIN"} pro={planKey==="PRO"} account={viewerType==="TENANT"}/>
        </nav>

        <div className="erp-sidebar-bottom">
          <div className="erp-plan-summary">
            <div>
              <span className="erp-plan-kicker">Plano atual</span>
              <strong>{planName}</strong>
            </div>
            {planPrice ? <>
              <span className={planKey === "PRO" ? "erp-plan-badge pro" : "erp-plan-badge"}>{planKey}</span>
              <small>{planPrice}/mês</small>
            </> : <small>Contratação em breve</small>}
          </div>

          {!navigation && <div className="erp-user-card">
            <div className="erp-user-avatar">{email.slice(0, 1).toUpperCase()}</div>
            <div className="erp-user-copy">
              <strong>{viewerType === "ADMIN" ? "Administrador" : "Proprietário"}</strong>
              <span>{email}</span>
            </div>

            {viewerType === "TENANT" && logoutAction ? (
              <form action={logoutAction}>
                <button className="erp-logout" type="submit" title="Sair">
                  <LogOut size={17} />
                </button>
              </form>
            ) : (
              <Link className="erp-logout" href="/admin/barbearias" title="Voltar ao admin">
                <LogOut size={17} />
              </Link>
            )}
          </div>}
        </div>
      </aside>
    </>
  );
}
