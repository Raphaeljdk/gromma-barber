"use client";

import { Moon, Sun } from "lucide-react";
import { useEffect, useSyncExternalStore } from "react";

type Theme = "dark" | "light";

function preferredTheme(): Theme {
  if (typeof window === "undefined") return "dark";
  const saved = window.localStorage.getItem("gromma-theme");
  if (saved === "light" || saved === "dark") return saved;
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

function subscribeTheme(update:()=>void){
  window.addEventListener("storage",update);
  window.addEventListener("gromma-theme",update);
  return ()=>{window.removeEventListener("storage",update);window.removeEventListener("gromma-theme",update)};
}

export function ThemeToggle() {
  const theme=useSyncExternalStore<Theme|null>(subscribeTheme,preferredTheme,()=>null);
  useEffect(()=>{if(theme)document.documentElement.dataset.theme=theme},[theme]);
  function toggleTheme() {
    const next: Theme = theme === "dark" ? "light" : "dark";

    document.documentElement.dataset.theme = next;
    window.localStorage.setItem("gromma-theme", next);
    window.dispatchEvent(new Event("gromma-theme"));
  }

  const isLight = theme === "light";

  return (
    <button
      className="theme-toggle"
      type="button"
      onClick={toggleTheme}
      aria-label={isLight ? "Ativar tema escuro" : "Ativar tema claro"}
      title={isLight ? "Tema escuro" : "Tema claro"}
    >
      {isLight ? <Moon size={16} /> : <Sun size={16} />}
      <span>{isLight ? "Escuro" : "Claro"}</span>
    </button>
  );
}
