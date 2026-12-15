"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import type { InventoryNotice } from "@/lib/inventory-notifications";

type RecentNotice = Pick<InventoryNotice, "id" | "kind" | "title" | "description" | "href" | "read" | "unitName">;
type Summary = { unread: number; pendingPurchases: number; recent: RecentNotice[] };
type State = { summary: Summary | null; error: boolean; refresh: () => void };
const Context = createContext<State>({ summary: null, error: false, refresh: () => {} });

export function InventoryNotificationProvider({ tenantCode, enabled, children }: {
  tenantCode: string; enabled: boolean; children: ReactNode;
}) {
  const pathname = usePathname();
  const [summary, setSummary] = useState<Summary | null>(null);
  const [error, setError] = useState(false);
  const [generation, setGeneration] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    let inFlight = false;
    const update = async () => {
      if (inFlight || document.visibilityState !== "visible" || controller.signal.aborted) return;
      inFlight = true;
      try {
        const response = await fetch(`/erp/${encodeURIComponent(tenantCode)}/api/inventory-notifications`, {
          cache: "no-store", signal: controller.signal,
        });
        if (!response.ok) {
          if ([401, 403, 404].includes(response.status) && !controller.signal.aborted) setSummary(null);
          throw Error("Notificações indisponíveis");
        }
        const data: Summary = await response.json();
        if (!controller.signal.aborted) { setSummary(data); setError(false); }
      } catch {
        if (!controller.signal.aborted) setError(true);
      } finally { inFlight = false; }
    };
    // The ERP can render and accept input before the separate notifications request.
    const initial = window.setTimeout(update, 400);
    const timer = window.setInterval(update, 60000);
    document.addEventListener("visibilitychange", update);
    return () => {
      controller.abort();
      window.clearTimeout(initial);
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, [tenantCode, enabled, pathname, generation]);

  return <Context.Provider value={{ summary: enabled ? summary : null, error, refresh: () => setGeneration(value => value + 1) }}>{children}</Context.Provider>;
}

export function useInventoryNotificationSummary() { return useContext(Context); }

export function InventoryPurchaseSummary() {
  const { summary, error } = useInventoryNotificationSummary();
  return <strong>{summary ? `${summary.pendingPurchases} pendente(s) · ${summary.unread} notificação(ões) nova(s)` : error ? "Não foi possível consultar" : "Consultando notificações…"}</strong>;
}
