"use client";
import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { factor } from "./actions";
import { money, reconcile, split } from "@/lib/central-model";
export function Codes({ tenant, required }: { tenant: string; required: boolean }) {
  const [codes, set] = useState<string[]>(),
    [notice, msg] = useState(""),
    [busy, wait] = useState(false);
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const f = e.currentTarget,
          form = new FormData(f),
          enable = form.get("mode") === "on";
        if (
          !confirm(
            enable
              ? "Guardar os novos códigos será necessário para entrar. Os códigos anteriores serão invalidados e os outros dispositivos desconectados."
              : "Desativar verificação e desconectar os outros dispositivos?",
          )
        )
          return;
        wait(true);
        msg("");
        set(undefined);
        try {
          const result = await factor(
            tenant,
            String(form.get("password")),
            enable,
            String(form.get("current") || ""),
          );
          f.reset();
          if (result) {
            set(result);
            msg(
              enable
                ? "Salve os códigos agora em local seguro. Cada código vale uma vez."
                : "Verificação desativada.",
            );
          } else msg("Confira sua senha.");
        } catch {
          msg("Não foi possível atualizar a proteção. Confira o código de uso único.");
        } finally {
          wait(false);
        }
      }}
    >
      <label>
        Senha atual
        <input name="password" type="password" required autoComplete="current-password" />
      </label>
      {required && (
        <label>
          Código de uso único atual
          <input name="current" required autoComplete="one-time-code" />
        </label>
      )}
      <select name="mode" aria-label="Ação de segurança">
        <option value="on">Ativar ou renovar códigos</option>
        <option value="off">Desativar</option>
      </select>
      <button disabled={busy}>Confirmar</button>
      <p role="status">{notice}</p>
      {!!codes?.length && (
        <>
          <textarea readOnly rows={10} aria-label="Códigos de uso único" value={codes.join("\n")} />
          <button type="button" onClick={() => set(undefined)}>
            Já guardei os códigos
          </button>
        </>
      )}
    </form>
  );
}
export function Sim({ ledger = [] }: { ledger?: { day: string; value: number }[] }) {
  const [v, set] = useState([0, 0, 1, 0, 0, 0, 1]),
    [csv, write] = useState("");
  const [fixed, variable, chairs, price, change, percent, count] = v;
  const total = price * (1 + change / 100),
    [share, left] = split(total, percent);
  const contribution = left - variable * count;
  return (
    <>
      <section>
        <h2>Simulador · serviço ou plano</h2>
        {[
          "Custos fixos por mês (R$)",
          "Custo por visita (R$)",
          "Cadeiras",
          "Preço atual (R$)",
          "Reajuste (%)",
          "Repasse (%)",
          "Visitas incluídas",
        ].map((label, i) => (
          <label key={label}>
            {label}
            <input
              type="number"
              step={i === 2 || i === 6 ? 1 : 0.01}
              value={v[i] || ""}
              placeholder="0"
              onChange={(e) =>
                set(
                  v.map((x, j) =>
                    i === j
                      ? Math.min(
                          i === 5 ? 100 : 1e8,
                          Math.max(i === 4 ? -100 : i === 2 || i === 6 ? 1 : 0, +e.target.value),
                        )
                      : x,
                  ),
                )
              }
            />
          </label>
        ))}
        <p>
          Preço ajustado · {money(total)}
          <br />
          Profissional · {money(share)}
          <br />
          Casa · {money(left)}
          <br />
          Margem de contribuição · {money(contribution)}
          <br />
          Custo fixo por cadeira · {money(fixed / chairs)}
          <br />
          Ponto de equilíbrio ·{" "}
          {contribution > 0 ? Math.ceil(fixed / contribution) + " vendas" : "Sem margem positiva"}
        </p>
      </section>
      <section>
        <h2>Conferir extrato</h2>
        <p>
          Cole uma linha por lançamento dos últimos 30 dias. Use sinal negativo nas saídas. Apenas
          conferência local.
        </p>
        <textarea
          rows={5}
          aria-label="Extrato"
          placeholder="2026-12-20;45,00"
          value={csv}
          onChange={(e) => write(e.target.value.slice(0, 30000))}
        />
        {csv.trim() &&
          reconcile(ledger, csv).map((m, i) => (
            <p key={i}>
              Linha {i + 1} · {m}
            </p>
          ))}
      </section>
    </>
  );
}
type Recognition = {
  lang: string;
  start: () => void;
  onresult: (e: { results: { transcript: string }[][] }) => void;
  onerror: () => void;
};
export function Ask({
  periods,
  forecast,
  risk,
  quiet,
}: {
  periods: Record<"hoje" | "ontem" | "semana" | "mes", { incoming: number; outgoing: number }>;
  forecast: number;
  risk: number;
  quiet: string;
}) {
  const [q, set] = useState(""),
    [a, reply] = useState("");
  function ask(s: string) {
    set(s);
    const text = s
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
    if (/risco|cancel|inadimpl/.test(text))
      return reply(risk + " assinaturas com atraso ou cancelamento solicitado.");
    if (/promo|ocios|menos movimento/.test(text)) return reply(quiet);
    if (/previs|proje|proxim/.test(text)) {
      const days = /90/.test(text) ? 90 : /60/.test(text) ? 60 : 30;
      return reply(
        "Entradas estimadas em " +
          days +
          " dias · " +
          money((forecast * days) / 30) +
          ". Base nos últimos 30 dias.",
      );
    }
    if (/ano|passad|anterior|amanha|trimestre|\d+\//.test(text))
      return reply("Posso consultar hoje, ontem, esta semana e o mês atual.");
    const period = /ontem/.test(text)
      ? "ontem"
      : /semana/.test(text)
        ? "semana"
        : /mes|mensal/.test(text)
          ? "mes"
          : "hoje";
    const label = { hoje: "hoje", ontem: "ontem", semana: "desde segunda", mes: "desde o início do mês" }[
      period
    ];
    const { incoming, outgoing } = periods[period];
    if (/lucr|saldo|result|sobrou/.test(text))
      return reply(
        "Saldo de caixa " +
          label +
          " · " +
          money(incoming - outgoing) +
          ". Entradas de " +
          money(incoming) +
          " e saídas de " +
          money(outgoing) +
          ".",
      );
    if (/pague|despes|saida|gasto|gastei/.test(text))
      return reply("Saídas " + label + " · " + money(outgoing));
    if (/receb|entrou|entrada|fatur|vendi/.test(text))
      return reply("Entradas pagas " + label + " · " + money(incoming));
    reply("Pergunte sobre recebimentos, gastos, saldo, previsão, cancelamentos ou promoções.");
  }
  return (
    <section>
      <h2>Consulta rápida</h2>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          ask(q);
        }}
      >
        <input
          aria-label="Pergunta"
          placeholder="Quanto recebi hoje?"
          value={q}
          onChange={(e) => set(e.target.value)}
        />
        <button>Consultar</button>
        <button
          type="button"
          onClick={() => {
            const w = window as unknown as Record<string, new () => Recognition>,
              R = w.SpeechRecognition || w.webkitSpeechRecognition;
            if (!R) return reply("Voz indisponível neste navegador. Digite sua pergunta.");
            const r = new R();
            r.lang = "pt-BR";
            r.onresult = (e) => ask(e.results[0][0].transcript);
            r.onerror = () => reply("Não consegui ouvir. Confira a permissão do microfone.");
            r.start();
          }}
        >
          Falar
        </button>
      </form>
      <p aria-live="polite">{a}</p>
      {a && (
        <button
          onClick={() => {
            if ("speechSynthesis" in window) {
              speechSynthesis.cancel();
              const voice = new SpeechSynthesisUtterance(a);
              voice.lang = "pt-BR";
              speechSynthesis.speak(voice);
            } else reply("Leitura em voz alta indisponível.");
          }}
        >
          Ouvir resposta
        </button>
      )}
      <small>A voz usa o serviço de reconhecimento do navegador.</small>
    </section>
  );
}
export function Refresh({ ids }: { ids: string[] }) {
  const router = useRouter(),
    previous = useRef(ids),
    [msg, set] = useState("");
  useEffect(() => {
    if (ids.some((id) => !previous.current.includes(id))) {
      set("Novo agendamento recebido.");
      if ("Notification" in window && Notification.permission === "granted") {
        try {
          new Notification("Gromma · Novo agendamento", {
            body: "Confira sua agenda na Central.",
            tag: "gromma-agenda",
          });
        } catch {}
      }
    }
    previous.current = ids;
  }, [ids]);
  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden) router.refresh();
    }, 45000);
    return () => clearInterval(timer);
  }, [router]);
  return (
    <>
      <p role="status">{msg}</p>
      <button
        onClick={async () => {
          try {
            set(
              "Notification" in window && (await Notification.requestPermission()) === "granted"
                ? "Avisos ativos enquanto a tela estiver aberta."
                : "Avisos disponíveis apenas no painel.",
            );
          } catch {
            set("Use os avisos do painel.");
          }
        }}
      >
        Ativar avisos de agenda
      </button>
    </>
  );
}
export function Print() {
  return <button onClick={() => window.print()}>Imprimir certificado</button>;
}
export function Shortcuts({
  base,
  user,
  tabs,
  area,
  hiddenInitially,
}: {
  hiddenInitially: boolean;
  base: string;
  user: string;
  tabs: string[][];
  area: string;
}) {
  const key = base + user + "-favoritos",
    router = useRouter();
  const [fav, set] = useState<string[]>([]),
    [hidden, hide] = useState(hiddenInitially),
    [step, walk] = useState(0);
  useEffect(() => {
    try {
      set(tabs.map((t) => t[0]).filter((id) => JSON.parse(localStorage.getItem(key) || "[]").includes(id)));
    } catch {}
  }, [key, tabs]);
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (
        !e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      )
        return;
      const tab = tabs[Number(e.key) - 1];
      if (tab) {
        e.preventDefault();
        router.push(base + "/central?area=" + tab[0]);
      }
    }
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [tabs, router, base]);
  return (
    <>
      <nav>
        {[...tabs]
          .sort((a, b) => Number(fav.includes(b[0])) - Number(fav.includes(a[0])))
          .map(([id, label]) => (
            <a key={id} aria-current={id === area ? "page" : undefined} href={"?area=" + id}>
              {fav.includes(id) ? "★ " : ""}
              {label}
            </a>
          ))}
      </nav>
      <nav>
        <button
          onClick={() => {
            const next = fav.includes(area) ? fav.filter((id) => id !== area) : [...fav, area];
            set(next);
            localStorage.setItem(key, JSON.stringify(next));
          }}
        >
          {fav.includes(area) ? "Desfavoritar" : "Favoritar"}
        </button>
        <button
          onClick={(e) => {
            e.currentTarget.closest("main")?.toggleAttribute("data-private", !hidden);
            hide(!hidden);
          }}
        >
          {hidden ? "Exibir valores" : "Ocultar valores"}
        </button>
        <button onClick={() => walk(step ? 0 : 1)}>{step ? "Encerrar guia" : "Conhecer a Central"}</button>
        <details>
          <summary>Ajuda</summary>
          <p>
            Use Alt + 1 a 9 na ordem original, ou marque favoritos para trazê-los ao início neste navegador.
          </p>
        </details>
      </nav>
      {step > 0 && (
        <section aria-live="polite">
          <h2>Guia · {step}/3</h2>
          <p>
            {
              [
                "Escolha uma área e pressione Favoritar para adicioná-la ao menu lateral neste navegador.",
                "Use Avisos para acompanhar novas reservas, solicitações e alertas de acesso.",
                "Em Segurança, revise seus dispositivos e guarde os códigos de uso único antes de sair.",
              ][step - 1]
            }
          </p>
          <button onClick={() => walk(step === 3 ? 0 : step + 1)}>
            {step === 3 ? "Concluir" : "Próximo"}
          </button>
        </section>
      )}
    </>
  );
}

export function Daily({ summary }: { summary: string }) {
  const [notice, set] = useState("");
  return (
    <details>
      <summary>Relatório do dia</summary>
      <textarea aria-label="Resumo para compartilhar" readOnly rows={8} value={summary} />
      <small>Contém valores internos. Confira o destinatário antes de enviar.</small>
      <nav>
        <button
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(summary);
              set("Copiado.");
            } catch {
              set("Selecione o texto acima para copiar.");
            }
          }}
        >
          Copiar
        </button>
        <button
          onClick={async () => {
            if (!navigator.share) return set("Compartilhamento indisponível. Use Copiar.");
            try {
              await navigator.share({ title: "Relatório do dia", text: summary });
            } catch {
              set("Compartilhamento cancelado.");
            }
          }}
        >
          Compartilhar
        </button>
      </nav>
      <p role="status">{notice}</p>
    </details>
  );
}
