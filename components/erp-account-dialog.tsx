"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, Eye, EyeOff, X } from "lucide-react";
import { changeMyPassword, saveMyProfile } from "@/app/erp/[tenant]/account-actions";
import type { AccountResult } from "@/lib/account-profile";

const INITIAL: AccountResult = { status: "idle", message: "" };
const LIMIT = 64 * 1024;
type Account = { tenantCode: string; phone: string; avatar: string };
type Props = { mode: "profile" | "password"; account: Account; name: string; email: string; onClose: () => void };

async function resizeAvatar(file: File) {
  if (!file.size || file.size > 15 * 1024 * 1024 ||
      (!file.type.startsWith("image/") && !/\.(heic|heif)$/i.test(file.name)) ||
      file.type === "image/svg+xml" || /\.svgz?$/i.test(file.name))
    throw Error("Selecione uma foto válida de até 15 MB.");
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    if (!img.naturalWidth || !img.naturalHeight) throw Error("Foto inválida.");
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 256;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw Error("Não foi possível processar a foto.");
    const crop = Math.min(img.naturalWidth, img.naturalHeight);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, 256, 256);
    ctx.drawImage(img, (img.naturalWidth - crop) / 2, (img.naturalHeight - crop) / 2, crop, crop, 0, 0, 256, 256);
    for (const quality of [0.85, 0.7, 0.5, 0.35]) {
      const result = canvas.toDataURL("image/jpeg", quality);
      if (result.startsWith("data:image/jpeg;base64,") && result.length <= "data:image/jpeg;base64,".length + Math.ceil(LIMIT / 3) * 4) return result;
    }
    throw Error("Não foi possível reduzir a foto. Experimente outra imagem.");
  } finally {
    URL.revokeObjectURL(url);
  }
}

function Result({ result }: { result: AccountResult }) {
  if (result.status === "idle") return null;
  return <p role={result.status === "error" ? "alert" : "status"}
    className={`erp-account-feedback ${result.status}`}>{result.message}</p>;
}

function ProfileForm({ account, name, email }: Pick<Props, "account" | "name" | "email">) {
  const router = useRouter();
  const [result, action, pending] = useActionState(saveMyProfile.bind(null, account.tenantCode), INITIAL);
  const [profileName, setName] = useState(name);
  const [phone, setPhone] = useState(account.phone);
  const [photo, setPhoto] = useState(account.avatar);
  const [photoMode, setPhotoMode] = useState<"keep" | "replace" | "remove">("keep");
  const [uploading, setUploading] = useState(false);
  const [photoError, setPhotoError] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const generation = useRef(0);
  useEffect(() => {
    if (result.status === "success") router.refresh();
  }, [result, router]);

  async function selectPhoto(file?: File) {
    if (!file) return;
    const request = ++generation.current;
    setPhotoError("");
    setUploading(true);
    try {
      const avatar = await resizeAvatar(file);
      if (request === generation.current) { setPhoto(avatar); setPhotoMode("replace"); }
    } catch {
      if (request === generation.current) setPhotoError("Não foi possível abrir a foto. Use JPG, PNG ou uma imagem compatível com seu celular.");
    } finally {
      if (request === generation.current) setUploading(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }
  function removePhoto() {
    generation.current++;
    setPhoto("");
    setPhotoMode("remove");
    setUploading(false);
    setPhotoError("");
  }
  return <form action={action} className="erp-account-dialog-form">
    <div className="erp-account-photo-edit">
      <span className="erp-account-avatar erp-account-avatar-large" aria-hidden="true">
        {photo ? <img src={photo} alt="" /> : (profileName.trim().slice(0, 1).toUpperCase() || "U")}
      </span>
      <div>
        <label className="erp-account-photo-button" htmlFor="account-avatar-file"><Camera size={17} /> Escolher foto</label>
        <input id="account-avatar-file" ref={fileInput} type="file" accept="image/*" className="erp-account-file-input"
          disabled={pending || uploading} onChange={event => void selectPhoto(event.currentTarget.files?.[0])} />
        {photo && <button type="button" className="erp-account-remove-photo" disabled={pending} onClick={removePhoto}>Remover foto</button>}
        {uploading && <small role="status">Preparando a foto...</small>}
      </div>
    </div>
    {photoError && <p className="erp-account-feedback error" role="alert">{photoError}</p>}
    <input type="hidden" name="photoMode" value={photoMode} />
    <input type="hidden" name="avatar" value={photoMode === "replace" ? photo : ""} />
    <label>Nome completo<input className="input" name="name" value={profileName} onChange={e => setName(e.target.value)} minLength={2} maxLength={120} required autoComplete="name" /></label>
    <label>Telefone<input className="input" name="phone" type="tel" inputMode="tel" value={phone} onChange={e => setPhone(e.target.value)} maxLength={30} autoComplete="tel" placeholder="(11) 99999-9999" /></label>
    <label>E-mail de acesso<input className="input" type="email" value={email} readOnly autoComplete="username" /><small>O e-mail de login não é alterado nesta tela.</small></label>
    <Result result={result} />
    <button className="btn" type="submit" disabled={pending || uploading}>{pending ? "Salvando..." : "Salvar perfil"}</button>
  </form>;
}
function PasswordForm({ account }: Pick<Props, "account">) {
  const [result, action, pending] = useActionState(changeMyPassword.bind(null, account.tenantCode), INITIAL);
  const [visible, setVisible] = useState(false);
  const type = visible ? "text" : "password";
  return <form action={action} className="erp-account-dialog-form">
    <label>Senha atual<input className="input" name="currentPassword" type={type} autoComplete="current-password" maxLength={128} required /></label>
    <label>Nova senha<input className="input" name="newPassword" type={type} autoComplete="new-password" minLength={10} maxLength={128} required /></label>
    <label>Confirmar nova senha<input className="input" name="confirmPassword" type={type} autoComplete="new-password" minLength={10} maxLength={128} required /></label>
    <button className="erp-account-password-toggle" type="button" aria-pressed={visible} onClick={() => setVisible(v => !v)}>
      {visible ? <EyeOff size={17} /> : <Eye size={17} />}{visible ? "Ocultar senhas" : "Mostrar senhas"}
    </button>
    <small>Use pelo menos 10 caracteres. Os outros dispositivos serão desconectados após a mudança.</small>
    <Result result={result} />
    <button className="btn" disabled={pending} type="submit">{pending ? "Alterando..." : "Alterar senha"}</button>
  </form>;
}
export function ErpAccountDialog({ mode, account, name, email, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => { if (dialog?.open) dialog.close(); };
  }, []);
  return <dialog ref={ref} className="erp-account-dialog" aria-labelledby="erp-account-dialog-title"
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <div className="erp-account-dialog-heading">
      <h2 id="erp-account-dialog-title">{mode === "profile" ? "Editar perfil" : "Alterar senha"}</h2>
      <button type="button" onClick={onClose} className="erp-account-dialog-close" aria-label="Fechar"><X size={22} /></button>
    </div>
    {mode === "profile" ? <ProfileForm account={account} name={name} email={email} /> : <PasswordForm account={account} />}
  </dialog>;
}
