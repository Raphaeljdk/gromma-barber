"use client";
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import dynamic from "next/dynamic";
import type { SalesPlot as Plot } from "./sales-plot";
const LazyPlot = dynamic(
  () => import("./sales-plot").then((m) => m.SalesPlot),
  { loading: () => <p>Carregando gráfico…</p> },
);
const Owner = createContext("");
export function PlotContext({
  owner,
  children,
}: {
  owner: string;
  children: ReactNode;
}) {
  return <Owner.Provider value={owner}>{children}</Owner.Provider>;
}
export function SalesPlot(props: Parameters<typeof Plot>[0]) {
  const ref = useRef<HTMLDivElement>(null);
  const owner = useContext(Owner);
  const [visible, set] = useState(false);
  useEffect(() => {
    if (!ref.current) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          set(true);
          observer.disconnect();
        }
      },
      { rootMargin: "150px" },
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  const pref = owner
    ? "gromma.plot." +
      owner +
      "." +
      (props.categories
        ? "category"
        : props.compare
          ? "compare"
          : props.rows[0]?.id === "single"
            ? props.rows[0].name
            : "overview")
    : "";
  return (
    <div ref={ref} style={{ minHeight: 60, minWidth: 0 }}>
      {visible ? (
        <LazyPlot key={pref + props.months.join()} {...props} pref={pref} />
      ) : (
        <p>Carregando gráfico…</p>
      )}
    </div>
  );
}
