import Link from "next/link";
import {contrastText} from "@/lib/totem-booking-model";
import {readTotems,totemPath} from "@/lib/totem-config";
import {saveTotem} from "@/app/erp/[tenant]/totem-settings-actions";
import {TotemLink} from "./totem-link";
export function TotemSettings({tenantCode,tradeName,units,features,query,isPro,canManage}:{tenantCode:string;tradeName:string;units:{id:string;name:string;active:boolean}[];features:unknown;query:Record<string,string|string[]|undefined>;isPro:boolean;canManage:boolean}){
 const available=units.filter(u=>u.active),unit=available.find(u=>u.id===query.filial)??available[0];
 if(!isPro)return <section className="card" style={{padding:20}}><h2>Totem / Check-in · Pro</h2><p>Disponível no plano Pro. O link só funciona enquanto o plano e a filial estiverem ativos.</p><Link className="btn" href={"/erp/"+encodeURIComponent(tenantCode)+"/plano"}>Ver plano</Link></section>;
 if(!canManage||!unit)return <p className="notice">Sem permissão ou filial ativa.</p>;
 const cfg=readTotems(features)[unit.id],path=cfg?totemPath(tenantCode,unit.id,cfg.token):"";
 const hidden=<><input type="hidden" name="tenantCode" value={tenantCode}/><input type="hidden" name="unitId" value={unit.id}/></>;
 return <section className="gromma-totem-settings"><div className="card"><h2>Personalização do totem</h2><p className="muted">Configure a tela de autoatendimento separadamente para cada filial.</p><form method="get" className="actions"><label>Filial <select className="select" name="filial" defaultValue={unit.id}>{available.map(u=><option key={u.id} value={u.id}>{u.name}</option>)}</select></label><button className="btn secondary">Selecionar</button></form></div>
 {query.okTotem==="1"&&<p className="notice success">Configuração salva.</p>}{typeof query.erroTotem==="string"&&<p role="alert" className="notice error-notice">{query.erroTotem}</p>}
 <div className="gromma-totem-columns"><form action={saveTotem} className="card gromma-totem-form">{hidden}<input type="hidden" name="mode" value="save"/><h3>Identidade visual</h3>
 <label>Nome exibido<input className="input" name="name" maxLength={100} required defaultValue={cfg?.name||tradeName}/></label>
 <label>Mensagem de boas-vindas<textarea className="input" name="welcome" maxLength={400} rows={3} defaultValue={cfg?.welcome??"Bem-vindo! Escolha seu atendimento."}/></label>
 <label>Logotipo<input className="input" type="file" name="logoFile" accept="image/png,image/jpeg,image/webp"/></label><small className="muted">PNG, JPEG ou WebP. Até 2 MB com armazenamento configurado, ou 200 KB sem ele.</small>
 {cfg?.logo&&<label><input type="checkbox" name="removeLogo"/> Remover logo</label>}
 <label>Posição do logotipo<select className="select" name="logoPosition" defaultValue={cfg?.logoPosition??"center"}><option value="left">Esquerda</option><option value="center">Centro</option><option value="right">Direita</option></select></label><label>Tamanho do logotipo (px)<input className="input" name="logoSize" type="number" min={48} max={200} defaultValue={cfg?.logoSize??100}/></label>
 <div className="gromma-totem-colors">{[["accent","Destaque",cfg?.accent??"#174858"],["background","Fundo",cfg?.background??"#f2f5f7"],["text","Texto",cfg?.text??"#182330"]].map(([key,label,value])=><label key={key}>{label}<input type="color" name={key} defaultValue={value}/></label>)}</div>
 <label><input type="checkbox" name="enabled" defaultChecked={cfg?.enabled??false}/> Ativar link de agendamento coletivo</label><button className="btn">Salvar personalização</button></form>
 <div className="card"><h3>Prévia salva</h3><div className="gromma-totem-preview" style={{background:cfg?.background??"#f2f5f7",color:cfg?.text??"#182330"}}>{cfg?.logo&&<img src={cfg.logo} alt="Logotipo" style={{alignSelf:cfg.logoPosition==="left"?"flex-start":cfg.logoPosition==="right"?"flex-end":"center",width:cfg.logoSize??100,height:cfg.logoSize??100}}/>}<h2>{cfg?.name||tradeName}</h2><p>{cfg?.welcome??"Bem-vindo! Escolha seu atendimento."}</p><span style={{background:cfg?.accent??"#174858",color:contrastText(cfg?.accent??"#174858"),padding:12,borderRadius:8}}>Novo agendamento</span></div></div></div>
 <div className="card"><h3>Link para tablet ou computador</h3><p>Abra no navegador e adicione à tela inicial do tablet. Não precisa da senha do gerente. Compartilhe apenas com quem deve utilizar o totem.</p>
 {cfg?.enabled?<TotemLink path={path}/>:<p className="muted">Salve e ative o link para liberar o acesso.</p>}
 {cfg&&<div className="actions"><form action={saveTotem}>{hidden}<button className="btn secondary" name="mode" value="rotate">Gerar novo link (invalida o anterior)</button></form><form action={saveTotem}>{hidden}<button className="btn secondary" name="mode" value="disable">Desativar link</button></form></div>}
 <p className="muted">O totem apresenta horários disponíveis e confirma o agendamento diretamente na agenda.</p><Link href={"/erp/"+encodeURIComponent(tenantCode)+"/agenda"}>Abrir agenda →</Link></div></section>;
}
