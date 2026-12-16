"use client";

import { useState } from "react";

export function AccountAvatar({ initials, src, onStatus }: { initials: string; src: string | null; onStatus?: (loaded: boolean) => void }) {
  const [loadedSource, setLoadedSource] = useState<string | null>(null);
  const loaded = Boolean(src && src === loadedSource);
  return <span className="erp-account-avatar" aria-hidden="true">
    {initials}
    {src && /* eslint-disable-next-line @next/next/no-img-element */
      <img src={src} alt="" className={loaded ? "is-loaded" : ""} onLoad={() => { setLoadedSource(src); onStatus?.(true); }}
        onError={() => { setLoadedSource(null); onStatus?.(false); }} />}
  </span>;
}

/** Resize in the browser to limit transfer and storage, and strip photo metadata. */
export async function prepareAccountPhoto(file: File): Promise<Blob> {
  if (!file.type.startsWith("image/") || file.size === 0 || file.size > 20 * 1024 * 1024)
    throw new Error("Selecione uma imagem de até 20 MB.");
  const objectUrl = URL.createObjectURL(file);
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("Não foi possível abrir a imagem. Experimente JPG, PNG ou WebP."));
      image.src = objectUrl;
    });
    const width = image.naturalWidth, height = image.naturalHeight;
    if (!width || !height) throw new Error("Imagem inválida.");
    const side = Math.min(width, height);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = Math.min(512, side);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Não foi possível preparar a foto.");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, (width - side) / 2, (height - side) / 2, side, side, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(
      value => value ? resolve(value) : reject(new Error("Não foi possível preparar a foto.")), "image/jpeg", 0.88));
    if (blob.size > 1024 * 1024) throw new Error("A foto ficou muito grande.");
    return blob;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
