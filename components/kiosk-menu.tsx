import { ArrowUpRight, MapPin } from "lucide-react";
import { modules } from "./totem-modules";

type Choice = typeof modules[number]["id"];

// The pictograms use the branch accent, including in the appearance editor.
function KioskSymbol({ kind }: { kind: Choice }) {
  return <svg className="kiosk-symbol" viewBox="0 0 136 100" fill="none" stroke="currentColor"
    strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M14 91h108" opacity=".28" />
    {kind === "booking" ? <>
      <rect x="27" y="17" width="79" height="67" rx="8" />
      <path d="M27 36h79M44 10v15m45-15v15M63 10v15" strokeWidth="4" />
      <path d="M27 35V23q0-6 7-6h65q7 0 7 7v11Z" fill="currentColor" opacity=".12" />
      {[44,61,78,94].map(x=><path key={x} d={`M${x} 49h1m-1 12h1m-1 12h1`} strokeWidth="5" opacity=".5" />)}
      <circle cx="96" cy="71" r="20" fill="var(--kiosk-surface)" />
      <path d="M96 62v10l7 4" strokeWidth="3" />
    </> : kind === "checkin" ? <>
      <path d="M31 25l7-2 10 34-8 1zM31 23l-3-9m0 0-7 2-2-8 16-4 2 8-9 2" />
      <path d="M37 20q5-2 7 5l9 28H41l-9-31zM42 53h44q8 0 8 9H44z" fill="currentColor" opacity=".25"/>
      <path d="M34 20q8-3 10 5l9 28H41l-9-31zM42 53h44q8 0 8 9H44zM49 62l6 7h24l7-7M58 69v11m14-11v11M51 81h28l7 6H44z"/>
      <rect x="44" y="35" width="43" height="7" rx="3"/>
      <path d="M51 42v11m28-11v11m12 2 12 21h15v5h-19L87 62M61 72h8M82 73h8m-5-4v8" />
      <path d="M80 19l6 6 12-13" strokeWidth="3"/>
    </> : <>
      <path d="M43 65H32a5 5 0 0 1-5-5V25a5 5 0 0 1 5-5h11m50 0h10a5 5 0 0 1 5 5v35a5 5 0 0 1-5 5H93" />
      <path d="M43 33V8h50v25M36 33h64M43 33v52l6-4 6 4 6-4 7 4 7-4 6 4 6-4 6 4V33" />
      <path d="M44 34h48v7H44z" fill="currentColor" opacity=".14"/>
      <path d="M54 18h28M54 24h17M54 49h12m10 0h6M54 56h12m10 0h6M54 63h28" opacity=".65"/>
      <path d="M70 71h12" strokeWidth="4"/>
    </>}
  </svg>;
}

export function KioskMenu({ onChoose }: { onChoose?: (id: Choice) => void }) {
  return <div className="kiosk-modules">
    {modules.map((m,index)=><button type="button" key={m.id} tabIndex={onChoose ? 0 : -1}
      aria-disabled={!onChoose} onClick={()=>onChoose?.(m.id)}>
      <span className="kiosk-index" aria-hidden="true">0{index+1}</span>
      <KioskSymbol kind={m.id} />
      <strong>{m.title}</strong>
      <span className="kiosk-caption">{m.description}</span>
      <span className="kiosk-go"><ArrowUpRight size={22} aria-hidden="true"/></span>
    </button>)}
  </div>;
}

export function KioskWelcome({branch,name,welcome}:{branch:string;name:string;welcome:string}) {
  return <>
    <p className="kiosk-branch"><MapPin size={15} aria-hidden="true"/>{branch}</p>
    <h1>{name}</h1>
    <p className="kiosk-welcome">{welcome || "Bem-vindo! Escolha seu atendimento."}</p>
  </>;
}
