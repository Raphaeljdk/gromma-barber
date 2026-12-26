"use client";

import Link from "next/link";
import { Camera, ChevronDown, LogOut, MessageCircle, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { BackButton } from "@/components/back-button";
import { ErpLanguagePicker } from "@/components/erp-language-picker";
import { ThemeToggle } from "@/components/theme-toggle";
import { AccountAvatar, prepareAccountPhoto } from "@/components/erp-account-photo";

const ROLE_LABELS: Record<string, string> = {
  ADMIN: "Administrador", OWNER: "Proprietário", MANAGER: "Gerente",
  RECEPTIONIST: "Recepção", BARBER: "Barbeiro", ACCOUNTANT: "Contabilidade",
};

type Props = {
  name: string;
  email: string;
  role: string;
  supportHref: string;
  photoEndpoint?: string;
  logoutAction?: () => Promise<void>;
};

export function ErpAccountMenu({ name, email, role, supportHref, logoutAction, photoEndpoint }: Props) {
  const [open, setOpen] = useState(false);
  const [photoSrc, setPhotoSrc] = useState<string | null>(photoEndpoint ?? null);
  const [hasPhoto, setHasPhoto] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoStatus, setPhotoStatus] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);

  async function changePhoto(file: File | undefined) {
    if (!photoEndpoint || !file || photoBusy) return;
    setPhotoBusy(true); setPhotoStatus("");
    try {
      const photo = await prepareAccountPhoto(file);
      const form = new FormData();
      form.append("photo", photo, "perfil.jpg");
      const response = await fetch(photoEndpoint, { method: "POST", body: form });
      if (!response.ok || response.redirected) throw new Error("Não foi possível salvar a foto.");
      setHasPhoto(true);
      setPhotoSrc(photoEndpoint + "?v=" + Date.now());
      setPhotoStatus("Foto atualizada.");
    } catch (error) {
      setPhotoStatus(error instanceof Error ? error.message : "Não foi possível salvar a foto.");
    } finally { setPhotoBusy(false); }
  }

  async function removePhoto() {
    if (!photoEndpoint || photoBusy) return;
    setPhotoBusy(true); setPhotoStatus("");
    try {
      const response = await fetch(photoEndpoint, { method: "DELETE" });
      if (!response.ok || response.redirected) throw new Error("Não foi possível remover a foto.");
      setPhotoSrc(null); setHasPhoto(false); setPhotoStatus("Foto removida.");
    } catch (error) {
      setPhotoStatus(error instanceof Error ? error.message : "Não foi possível remover a foto.");
    } finally { setPhotoBusy(false); }
  }
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const pathname = usePathname();
  const roleLabel = ROLE_LABELS[role] ?? "Usuário";
  const initials = name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0].toUpperCase()).join("") || "U";

  const [previousPath,rememberPath]=useState(pathname);
  if(previousPath!==pathname){rememberPath(pathname);setOpen(false);}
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
      <AccountAvatar initials={initials} src={photoSrc} onStatus={setHasPhoto} />
      <span className="erp-account-trigger-name" title={name}>{name}</span>
      <ChevronDown className="erp-account-chevron" size={15} aria-hidden="true" />
    </button>
    {/* Keep preferences mounted so the persisted language and theme still initialize. */}
    <div className="erp-account-panel" id="erp-account-panel" hidden={!open} role="region" aria-label="Minha conta">
      <div className="erp-account-identity">
        <AccountAvatar initials={initials} src={photoSrc} />
        <div><strong>{name}</strong><span>{email}</span><small>{roleLabel}</small></div>
      </div>
      {photoEndpoint && <div className="erp-account-photo-controls">
        <input ref={fileInput} type="file" accept="image/*" hidden aria-label="Escolher foto de perfil"
          onChange={event => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ""; void changePhoto(file); }} />
        <button type="button" disabled={photoBusy} onClick={() => fileInput.current?.click()}>
          <Camera size={17} aria-hidden="true" />{photoBusy ? "Salvando..." : hasPhoto ? "Alterar foto" : "Adicionar foto"}
        </button>
        {hasPhoto && <button type="button" className="erp-account-photo-remove" disabled={photoBusy} onClick={removePhoto}>
          <Trash2 size={16} aria-hidden="true" />Remover
        </button>}
        {photoStatus && <p role="status">{photoStatus}</p>}
      </div>}
      <div className="erp-account-preferences">
        <div className="erp-account-preference"><span>Idioma</span><ErpLanguagePicker /></div>
        <div className="erp-account-preference"><span>Aparência</span><ThemeToggle /></div>
      </div>
      <div className="erp-account-links">
        <a href={supportHref} onClick={() => setOpen(false)}><MessageCircle size={17} aria-hidden="true" />Suporte</a>
        <BackButton fallback="/login" label="Voltar" />
        {logoutAction ? <form action={logoutAction}>
          <button type="submit" className="erp-account-logout"><LogOut size={17} aria-hidden="true" />Sair da conta</button>
        </form> : <Link href="/admin/barbearias" onClick={() => setOpen(false)}><LogOut size={17} aria-hidden="true" />Voltar ao admin</Link>}
      </div>
    </div>
  </div>;
}
