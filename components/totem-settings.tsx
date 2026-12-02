import Link from "next/link";
import {createHash} from "node:crypto";
import {TotemAppearanceEditor} from "./totem-appearance-editor";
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
 <TotemAppearanceEditor key={unit.id+createHash("sha256").update(JSON.stringify(cfg??{})).digest("hex")} tenantCode={tenantCode} unitId={unit.id} branch={unit.name} initial={cfg?{name:cfg.name,welcome:cfg.welcome,logo:cfg.logo,enabled:cfg.enabled,accent:cfg.accent,background:cfg.background,text:cfg.text,logoPosition:cfg.logoPosition,logoSize:cfg.logoSize,backgroundMode:cfg.backgroundMode,backgroundEnd:cfg.backgroundEnd,gradientAngle:cfg.gradientAngle,surface:cfg.surface,buttonText:cfg.buttonText}:{name:tradeName,welcome:"Bem-vindo! Escolha seu atendimento.",logo:"",enabled:false,accent:"#174858",background:"#f2f5f7",text:"#182330"}}/>
 <div className="card"><h3>Link para tablet ou computador</h3><p>Abra no navegador e adicione à tela inicial do tablet. Não precisa da senha do gerente. Compartilhe apenas com quem deve utilizar o totem.</p>
 {cfg?.enabled?<TotemLink path={path}/>:<p className="muted">Salve e ative o link para liberar o acesso.</p>}
 {cfg&&<div className="actions"><form action={saveTotem}>{hidden}<button className="btn secondary" name="mode" value="rotate">Gerar novo link (invalida o anterior)</button></form><form action={saveTotem}>{hidden}<button className="btn secondary" name="mode" value="disable">Desativar link</button></form></div>}
 <p className="muted">O totem apresenta horários disponíveis e confirma o agendamento diretamente na agenda.</p><Link href={"/erp/"+encodeURIComponent(tenantCode)+"/agenda"}>Abrir agenda →</Link></div></section>;
}
