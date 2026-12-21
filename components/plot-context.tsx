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
  { loading: ChartPlaceholder },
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
function useVisibleChart() {
  const ref = useRef<HTMLDivElement>(null);

  const [visible, set] = useState(false);
  useEffect(() => {
    if (!ref.current) return;
    if (typeof IntersectionObserver === "undefined") {
      const timer = window.setTimeout(() => set(true), 0);
      return () => window.clearTimeout(timer);
    }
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
  return { ref, visible };
}

function ChartPlaceholder() {
  return <div role="status" className="studio-chart-loading">Carregando gráfico…</div>;
}

const LazyGoal = dynamic(() => import("./performance-goal-chart").then(m => m.PerformanceGoalChart), { loading: ChartPlaceholder });
export function DeferredGoal(props: Parameters<typeof import("./performance-goal-chart").PerformanceGoalChart>[0]) {
  const { ref, visible } = useVisibleChart();
  return <div ref={ref} style={{ minWidth: 0 }}>{visible ? <LazyGoal {...props}/> : <ChartPlaceholder/>}</div>;
}

export function SalesPlot(props: Parameters<typeof Plot>[0]) {
  const { ref, visible } = useVisibleChart();
  const owner = useContext(Owner);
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
        <ChartPlaceholder/>
      )}
    </div>
  );
}
