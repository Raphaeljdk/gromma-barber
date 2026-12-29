"use client";

import Link from "next/link";
import { ChevronDown, KeyRound, LogOut, MessageCircle, UserRound } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { BackButton } from "@/components/back-button";
import { ErpLanguagePicker } from "@/components/erp-language-picker";
import { ThemeToggle } from "@/components/theme-toggle";
import { ErpAccountDialog } from "@/components/erp-account-dialog";

const ROLE_LABELS: Record<string, string> = {
  ADMIN: "Administrador", OWNER: "Proprietário", MANAGER: "Gerente",
  RECEPTIONIST: "Recepção", BARBER: "Barbeiro", ACCOUNTANT: "Contabilidade",
};

type Props = {
  name: string;
  email: string;
  role: string;
  supportHref: string;
  logoutAction?: () => Promise<void>;
  account?: { tenantCode: string; phone: string; avatar: string };
};

export function ErpAccountMenu({ name, email, role, supportHref, logoutAction, account }: Props) {
  const [open, setOpen] = useState(false);
  const [dialog, setDialog] = useState<"profile" | "password" | null>(null);
  const closeDialog = () => { setDialog(null); trigger.current?.focus(); };
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const pathname = usePathname();
  const roleLabel = ROLE_LABELS[role] ?? "Usuário";
  const initials = name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0].toUpperCase()).join("") || "U";

  const [previousPath,rememberPath]=useState(pathname);
  if(previousPath!==pathname){rememberPath(pathname);setOpen(false);setDialog(null);}
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        trigger.current?.focus();
      }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  return <div className="erp-account" ref={root}>
    <button ref={trigger} type="button" className="erp-account-trigger"
      aria-label="Abrir menu do perfil" aria-expanded={open} aria-controls="erp-account-panel"
      onClick={() => setOpen(value => !value)}>
      <span className="erp-account-avatar" aria-hidden="true">{account?.avatar ? <img src={account.avatar} alt="" /> : initials}</span>
      <span className="erp-account-trigger-name" title={name}>{name}</span>
      <ChevronDown className="erp-account-chevron" size={15} aria-hidden="true" />
    </button>
    {/* Keep preferences mounted so the persisted language and theme still initialize. */}
    <div className="erp-account-panel" id="erp-account-panel" hidden={!open} role="region" aria-label="Minha conta">
      <div className="erp-account-identity">
        <span className="erp-account-avatar" aria-hidden="true">{account?.avatar ? <img src={account.avatar} alt="" /> : initials}</span>
        <div><strong>{name}</strong><span>{email}</span><small>{roleLabel}</small></div>
      </div>
      <div className="erp-account-preferences">
        <div className="erp-account-preference"><span>Idioma</span><ErpLanguagePicker /></div>
        <div className="erp-account-preference"><span>Aparência</span><ThemeToggle /></div>
      </div>
      <div className="erp-account-links">
        {account && <>
          <button type="button" className="erp-account-link" onClick={() => { setOpen(false); setDialog("profile"); }}><UserRoundPen size={17} aria-hidden="true" />Editar perfil</button>
          <button type="button" className="erp-account-link" onClick={() => { setOpen(false); setDialog("password"); }}><KeyRound size={17} aria-hidden="true" />Alterar senha</button>
        </>}
        <a href={supportHref} onClick={() => setOpen(false)}><MessageCircle size={17} aria-hidden="true" />Suporte</a>
        <BackButton fallback="/login" label="Voltar" />
        {logoutAction ? <form action={logoutAction}>
          <button type="submit" className="erp-account-logout"><LogOut size={17} aria-hidden="true" />Sair da conta</button>
        </form> : <Link href="/admin/barbearias" onClick={() => setOpen(false)}><LogOut size={17} aria-hidden="true" />Voltar ao admin</Link>}
      </div>
    </div>
    {account && dialog && <ErpAccountDialog mode={dialog} account={account} name={name} email={email} onClose={closeDialog} />}
  </div>;
}
