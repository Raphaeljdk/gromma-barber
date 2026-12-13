"use client";
import { useEffect, useState } from "react";
type Message = { role: string; content: string };
type Conversation = { id: string; status: string; channel: string; customerPhone?: string; processing?:boolean; messages: Message[] };
export function GrommaAiSimulator({ tenantCode }: { tenantCode: string }) {
  const [conversationId, setConversationId] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [handoff, setHandoff] = useState(false);
  const [history, setHistory] = useState<Conversation[]>([]);
  const [humanDraft,setHumanDraft]=useState<Record<string,string>>({});
  const [humanBusy,setHumanBusy]=useState(false);
  const endpoint = "/api/erp/" + encodeURIComponent(tenantCode) + "/gromma-ai";
  const refresh = async () => {
    try { const r = await fetch(endpoint + "/history", { cache: "no-store" }); if (r.ok) setHistory((await r.json()).conversations); } catch {}
  };
  useEffect(() => { void refresh(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  async function manage(id:string,action:string){
    setHumanBusy(true);setError("");
    try{
      const r=await fetch(endpoint+"/history",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({id,action,message:humanDraft[id]})});
      const data=await r.json(); if(!r.ok) throw Error(data.error);
      if(action==="send") setHumanDraft(old=>({...old,[id]:""}));
      await refresh();
    }catch(e){setError(e instanceof Error?e.message:"Falha na operação");}finally{setHumanBusy(false);}
  }
  async function send(e: React.FormEvent) {
    e.preventDefault();
    const message = draft.trim();
    if (!message || loading || handoff) return;
    setDraft(""); setError(""); setLoading(true);
    setMessages(m => [...m, { role: "user", content: message }]);
    try {
      const r = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message, conversationId: conversationId || undefined }) });
      const data = await r.json();
      if (!r.ok) throw Error(data.error || "Falha na simulação");
      setConversationId(data.conversationId);
      setMessages(m => [...m, { role: "assistant", content: data.reply }]);
      setHandoff(Boolean(data.handoff));
      void refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Erro de conexão"); }
    finally { setLoading(false); }
  }
  return <article className="card erp-workspace-card" style={{ marginBottom: 18 }}>
    <div className="erp-card-title"><div><span>Gromma I.A. / Laboratório</span><strong>Simulador de atendimento</strong></div><span className="badge pending">Sem WhatsApp real</span></div>
    <p className="small muted">Teste a Groq com serviços e profissionais reais desta barbearia. Nenhuma mensagem é enviada ao WhatsApp. A confirmação explícita poderá criar um agendamento real na agenda e sua comanda. Use dados de teste autorizados.</p>
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 12 }}>
      <div style={{ minHeight: 170, maxHeight: 340, overflowY: "auto", border: "1px solid var(--border, #ddd)", borderRadius: 12, padding: 12 }} aria-live="polite">
        {messages.length === 0 && <p className="small muted">Digite uma pergunta sobre serviços, valores ou horários para começar.</p>}
        {messages.map((m,i) => <p key={i} style={{ margin: "8px 0", overflowWrap: "anywhere" }}><strong>{m.role === "user" ? "Cliente" : "Gromma I.A."}:</strong> {m.content}</p>)}
      </div>
      {handoff && <p className="notice erp-inline-notice">Atendimento encaminhado para a equipe. Inicie uma nova conversa para voltar ao simulador.</p>}
      {error && <p role="alert" className="notice erp-inline-notice error-notice">{error}</p>}
      <form onSubmit={send} style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        <input className="input" style={{ flex: "1 1 200px" }} aria-label="Mensagem de teste" value={draft} onChange={e => setDraft(e.target.value)} maxLength={1200} placeholder="Ex.: Quanto custa o corte?" disabled={loading || handoff} />
        <button className="btn" type="submit" disabled={!draft.trim() || loading || handoff}>{loading ? "Respondendo..." : "Enviar teste"}</button>
        <button className="btn btn-secondary" type="button" onClick={() => { setMessages([]); setConversationId(""); setHandoff(false); setError(""); }}>Nova conversa</button>
      </form>
      <details><summary style={{ cursor: "pointer", fontWeight: 700 }}>Histórico e atendimento humano ({history.length})</summary>
        <button className="btn btn-secondary" type="button" onClick={() => void refresh()}>Atualizar histórico</button>
        {history.map(c => <details key={c.id} style={{ padding: "8px 0" }}><summary>{c.channel === "WHATSAPP" ? "WhatsApp "+c.customerPhone : "Teste "+c.id.slice(0,8)} — {c.status} — {c.messages.length} mensagens</summary>
          {c.messages.map((m,i) => <p className="small" key={i}><strong>{m.role === "user" ? "Cliente" : m.role==="human"?"Atendente":m.role==="system"?"Sistema":"IA"}:</strong> {m.content}</p>)}
          {c.channel==="WHATSAPP" && <div style={{display:"flex",flexWrap:"wrap",gap:8}}>
            <button className="btn btn-secondary" type="button" disabled={humanBusy||c.processing} onClick={()=>void manage(c.id,c.status==="HUMAN"?"resume":"take")}>{c.status==="HUMAN"?"Reativar IA":"Assumir conversa"}</button>
            {c.status==="HUMAN" && <><input className="input" aria-label="Resposta do atendente" maxLength={1200} value={humanDraft[c.id]||""} onChange={e=>setHumanDraft(old=>({...old,[c.id]:e.target.value}))}/><button className="btn" type="button" disabled={humanBusy||c.processing||!humanDraft[c.id]?.trim()} onClick={()=>void manage(c.id,"send")}>Enviar resposta</button></>}
          </div>}
        </details>)}
      </details>
    </div>
  </article>;
}
