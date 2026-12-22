"use client";
import { useState, useEffect, useMemo, useRef } from "react";
import { useRouter } from "next/navigation";
import type { Display } from "@/lib/central-model";
import { qrcodegen } from "@/lib/vendor/qrcodegen";

export function QR({ value, label }: { value: string; label: string }) {
  const path = useMemo(() => {
    const code = qrcodegen.QrCode.encodeText(value, qrcodegen.QrCode.Ecc.MEDIUM);
    let d = "";
    for (let y = 0; y < code.size; y++)
      for (let x = 0; x < code.size; x++) if (code.getModule(x, y)) d += "M" + x + " " + y + "h1v1h-1z";
    return { d, size: code.size + 8 };
  }, [value]);
  return (
    <figure style={{ margin: 0, textAlign: "center" }}>
      <svg
        role="img"
        aria-label={label}
        width="170"
        style={{ background: "white", maxWidth: "100%" }}
        viewBox={"-4 -4 " + path.size + " " + path.size}
      >
        <path fill="black" d={path.d} />
      </svg>
      <figcaption>{label}</figcaption>
    </figure>
  );
}
export function Screen({
  display,
  idle = false,
  call = "",
}: {
  display: Display;
  idle?: boolean;
  call?: string;
}) {
  const [show, set] = useState(!idle),
    [i, index] = useState(0),
    [sound, toggle] = useState(false);
  const last = useRef("");
  const router = useRouter();
  useEffect(() => {
    if (idle) {
      let timer: ReturnType<typeof setTimeout>;
      function reset() {
        clearTimeout(timer);
        timer = setTimeout(() => set(true), 45000);
      }
      reset();
      window.addEventListener("pointerdown", reset);
      window.addEventListener("keydown", reset);
      return () => {
        clearTimeout(timer);
        window.removeEventListener("pointerdown", reset);
        window.removeEventListener("keydown", reset);
      };
    }
    const timer = setInterval(() => router.refresh(), 10000);
    return () => clearInterval(timer);
  }, [idle, router]);
  useEffect(() => {
    if (!show || display.media.length < 2) return;
    const t = setInterval(() => index((n) => n + 1), 15000);
    return () => clearInterval(t);
  }, [show, display.media.length]);
  useEffect(() => {
    if (sound && call && last.current !== call && "speechSynthesis" in window) {
      const u = new SpeechSynthesisUtterance("Senha " + call.split("").join(" "));
      u.lang = "pt-BR";
      speechSynthesis.speak(u);
    }
    last.current = sound ? call : "";
  }, [call, sound]);
  if (!show) return null;
  const src = display.media[i % display.media.length];
  const content = (
    <>
      {src &&
        (/\.(mp4|webm)(\?|$)/i.test(src) ? (
          <video
            muted
            autoPlay
            playsInline
            loop
            src={src}
            style={{ width: "100%", maxHeight: "45vh", objectFit: "contain" }}
          />
        ) : (
          <img
            src={src}
            alt=""
            referrerPolicy="no-referrer"
            style={{ width: "100%", maxHeight: "45vh", objectFit: "contain" }}
          />
        ))}
      <h2>{display.headline}</h2>
    </>
  );
  return idle ? (
    <button
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 100,
        width: "100%",
        height: "100%",
        background: "inherit",
        backgroundColor: "Canvas",
        color: "CanvasText",
        fontFamily: display.font,
      }}
      onClick={() => set(false)}
    >
      {content}Toque para começar
    </button>
  ) : (
    <div>
      {content}
      <button className="btn secondary" onClick={() => toggle(!sound)}>
        {sound ? "Silenciar" : "Ativar chamadas por voz"}
      </button>
    </div>
  );
}
export function CheckinQR() {
  const [url, set] = useState("");
  useEffect(() => {
    set(location.origin + location.pathname.replace(/\/tv\/?$/, "") + "?inicio=checkin");
  }, []);
  return url ? <QR label="Check-in pelo celular" value={url} /> : null;
}
