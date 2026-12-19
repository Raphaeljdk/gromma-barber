"use client";
import {useState,useEffect,useRef} from "react";
import {useRouter} from "next/navigation";
import {Palette,ImageIcon,Monitor,TabletSmartphone,Scissors,Check,RotateCcw,AlignLeft,AlignCenter,AlignRight} from "lucide-react";
import {saveTotemEditor} from "@/app/erp/[tenant]/totem-settings-actions";
import {totemAppearance,color,type TotemConfig} from "@/lib/totem-config";
import {totemStyle,contrastRatio} from "@/lib/totem-theme";
import {contrastText} from "@/lib/totem-booking-model";
import {modules} from "./totem-modules";
type Initial=Omit<TotemConfig,"token">;
const defaults=totemAppearance({});
const presets=[
 {name:"Grafite",background:"#111827",backgroundEnd:"#334155",surface:"#202c3d",text:"#f8fafc",accent:"#8bc5d1"},
 {name:"Oceano",background:"#082f49",backgroundEnd:"#115e59",surface:"#164e63",text:"#f0fdfa",accent:"#5eead4"},
 {name:"Minimal",background:"#f8fafc",backgroundEnd:"#e2e8f0",surface:"#ffffff",text:"#172033",accent:"#174858"},
 {name:"Vinho",background:"#300e23",backgroundEnd:"#681d43",surface:"#45172f",text:"#fff1f5",accent:"#f3a8bd"},
 {name:"Verde",background:"#112d25",backgroundEnd:"#28594b",surface:"#1c4035",text:"#f1fdf7",accent:"#a7e3c0"},
];
function ColorField({name,label,value,onChange}:{name:string;label:string;value:string;onChange:(v:string)=>void}){
 const [draft,D]=useState(value);
 const [previous,remember]=useState(value);
 if(previous!==value){remember(value);D(value);}
 return <div className="ta-color-field"><label htmlFor={"totem-"+name}>{label}</label><div><input type="color" aria-label={label} value={value} onChange={e=>onChange(e.target.value)}/><input className="input" id={"totem-"+name} name={name} value={draft} maxLength={7} pattern="#[0-9a-fA-F]{6}" required onChange={e=>{const v=e.target.value;D(v);if(color(v,""))onChange(v);}} onBlur={()=>D(value)}/></div></div>;
}
function SaveButton({pending}:{pending:boolean}){return <button type="submit" className="btn ta-save" disabled={pending}><Check size={17}/>{pending?"Salvando…":"Salvar personalização"}</button>;}
async function optimizeLogo(file:File):Promise<File>{
 if(!["image/png","image/jpeg","image/webp"].includes(file.type)||file.size>15*1024*1024)throw Error("Selecione PNG, JPEG ou WebP de até 15 MB.");
 if(file.size<=190*1024)return file;
 const url=URL.createObjectURL(file);
 try{
  const img=new Image();img.src=url;await img.decode();
  const canvas=document.createElement("canvas"),ctx=canvas.getContext("2d");if(!ctx)throw Error("Não foi possível otimizar a imagem.");
  for(const max of [900,700,500,350,250]){
   const scale=Math.min(1,max/Math.max(img.naturalWidth,img.naturalHeight));
   canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
   ctx.clearRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
   for(const quality of [.92,.8,.65]){
    const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,"image/webp",quality));
    if(blob&&blob.size<=190*1024)return new File([blob],"logotipo."+ (blob.type==="image/png"?"png":blob.type==="image/jpeg"?"jpg":"webp"),{type:blob.type});
   }
  }
  throw Error("Não foi possível reduzir o logotipo. Tente uma imagem menor.");
 }finally{URL.revokeObjectURL(url);}
}
export function TotemAppearanceEditor({tenantCode,unitId,branch,initial}:{tenantCode:string;unitId:string;branch:string;initial:Initial}){
 const [draft,D]=useState(()=>({...initial,...totemAppearance(initial),logoPosition:initial.logoPosition??"center",logoSize:initial.logoSize??100})),[newLogo,L]=useState(""),[remove,R]=useState(false),[device,V]=useState("tablet"),[pending,P]=useState(false),[message,M]=useState<{ok:boolean;text:string}|null>(null);
 const router=useRouter(),saving=useRef(false),fileInput=useRef<HTMLInputElement>(null);
 const initialVersion=JSON.stringify(initial);
 const [previousVersion,rememberVersion]=useState(initialVersion);
 if(previousVersion!==initialVersion){rememberVersion(initialVersion);if(!saving.current){D({...initial,...totemAppearance(initial),logoPosition:initial.logoPosition??"center",logoSize:initial.logoSize??100});}}
 useEffect(()=>()=>{if(newLogo)URL.revokeObjectURL(newLogo);},[newLogo]);
 const set=(key:string,value:string|number|boolean)=>{M(null);D(old=>({...old,[key]:value}));};
 const colors=totemAppearance(draft),logo=remove?"":newLogo||draft.logo,ratio=Math.min(contrastRatio(colors.text,colors.background),contrastRatio(colors.text,colors.surface),colors.backgroundMode==="gradient"?contrastRatio(colors.text,colors.backgroundEnd):21,contrastRatio(colors.buttonText||contrastText(colors.accent),colors.accent));
 async function submit(event:React.FormEvent<HTMLFormElement>){
  event.preventDefault();if(saving.current)return;const data=new FormData(event.currentTarget);
  // Send canonical values from state, not transient text input drafts.
  for(const [key,value] of Object.entries({...colors,name:draft.name,welcome:draft.welcome,logoPosition:draft.logoPosition,logoSize:draft.logoSize,buttonTextMode:draft.buttonText?"custom":"auto"}))data.set(key,String(value));
  saving.current=true;P(true);M(null);
  try{
   const file=fileInput.current?.files?.[0];
   if(file&&!remove)data.set("logoFile",await optimizeLogo(file));else data.delete("logoFile");
   const result=await saveTotemEditor(data);
   if(!result.ok){M({ok:false,text:result.error});return;}
   D({...result.config,...totemAppearance(result.config),logoPosition:result.config.logoPosition??"center",logoSize:result.config.logoSize??100});
   if(fileInput.current)fileInput.current.value="";L("");R(false);M({ok:true,text:"Personalização salva com sucesso. O link do totem está atualizado."});router.refresh();
  }catch(err){M({ok:false,text:err instanceof Error?err.message:"Não foi possível salvar. Tente novamente."});}finally{saving.current=false;P(false);}
 }
 return <form onSubmit={submit} className="ta-editor">
 <input type="hidden" name="tenantCode" value={tenantCode}/><input type="hidden" name="unitId" value={unitId}/><input type="hidden" name="mode" value="save"/>
 <fieldset className="ta-controls" disabled={pending}>
 <section className="card ta-section"><div className="ta-section-title"><ImageIcon size={20}/><div><h3>Identidade visual</h3><p>Nome, mensagem e marca da filial.</p></div></div>
 <label>Nome exibido<input className="input" name="name" maxLength={100} required value={draft.name} onChange={e=>set("name",e.target.value)}/></label>
 <label>Mensagem de boas-vindas<textarea className="input" name="welcome" rows={3} maxLength={400} value={draft.welcome} onChange={e=>set("welcome",e.target.value)}/></label>
 <label>Logotipo<input ref={fileInput} type="file" className="input" name="logoFile" accept="image/png,image/jpeg,image/webp" onChange={e=>{L(e.target.files?.[0]?URL.createObjectURL(e.target.files[0]):"");R(false);}}/></label>
 <small className="muted">PNG, JPEG ou WebP até 15 MB. A imagem é otimizada automaticamente antes de salvar, preservando a transparência.</small>
 {draft.logo&&<label className="ta-check"><input type="checkbox" name="removeLogo" checked={remove} onChange={e=>R(e.target.checked)}/> Remover logo</label>}
 <label>Posição do logotipo</label><input type="hidden" name="logoPosition" value={draft.logoPosition}/><div className="ta-segments">{([{id:"left",label:"Esquerda",Icon:AlignLeft},{id:"center",label:"Centro",Icon:AlignCenter},{id:"right",label:"Direita",Icon:AlignRight}] as const).map(x=><button key={x.id} type="button" aria-pressed={draft.logoPosition===x.id} onClick={()=>set("logoPosition",x.id)}><x.Icon size={16}/>{x.label}</button>)}</div>
 <label>Tamanho do logotipo · {draft.logoSize} px<input type="range" name="logoSize" min={48} max={200} value={draft.logoSize} onChange={e=>set("logoSize",Number(e.target.value))}/></label></section>
 <section className="card ta-section"><div className="ta-section-title"><Palette size={20}/><div><h3>Cores e gradiente</h3><p>Escolha uma paleta ou defina suas próprias cores.</p></div></div>
 <div className="ta-palettes">{presets.map(p=><button type="button" key={p.name} onClick={()=>D(old=>({...old,...p, name:old.name,backgroundMode:"gradient",gradientAngle:135,buttonText:""}))}><span style={{background:"linear-gradient(135deg,"+p.background+","+p.backgroundEnd+")",borderColor:p.accent}}/><small>{p.name}</small></button>)}</div>
 <label>Estilo do fundo</label><input type="hidden" name="backgroundMode" value={draft.backgroundMode}/><div className="ta-segments"><button type="button" aria-pressed={draft.backgroundMode==="solid"} onClick={()=>set("backgroundMode","solid")}>Cor sólida</button><button type="button" aria-pressed={draft.backgroundMode==="gradient"} onClick={()=>set("backgroundMode","gradient")}>Gradiente</button></div>
 <div className="ta-color-grid"><ColorField name="background" label={draft.backgroundMode==="gradient"?"Cor inicial":"Cor do fundo"} value={draft.background} onChange={v=>set("background",v)}/>{draft.backgroundMode==="gradient"?<ColorField name="backgroundEnd" label="Cor final" value={draft.backgroundEnd} onChange={v=>set("backgroundEnd",v)}/>:<input type="hidden" name="backgroundEnd" value={draft.backgroundEnd}/>}</div>
 {draft.backgroundMode==="gradient"?<label>Direção do gradiente · {draft.gradientAngle}°<input type="range" name="gradientAngle" min={0} max={360} step={5} value={draft.gradientAngle} onChange={e=>set("gradientAngle",Number(e.target.value))}/></label>:<input type="hidden" name="gradientAngle" value={draft.gradientAngle}/>}
 <div className="ta-color-grid"><ColorField name="surface" label="Fundo dos módulos e campos" value={draft.surface} onChange={v=>set("surface",v)}/><ColorField name="text" label="Texto" value={draft.text} onChange={v=>set("text",v)}/><ColorField name="accent" label="Botões, ícones e bordas" value={draft.accent} onChange={v=>set("accent",v)}/><div><label className="ta-check"><input type="checkbox" checked={!!draft.buttonText} onChange={e=>set("buttonText",e.target.checked?contrastText(draft.accent):"")}/> Cor do texto dos botões</label><input type="hidden" name="buttonTextMode" value={draft.buttonText?"custom":"auto"}/>{draft.buttonText?<ColorField name="buttonText" label="Texto dos botões" value={draft.buttonText} onChange={v=>set("buttonText",v)}/>:<small className="muted">Contraste automático</small>}</div></div>
 <button type="button" className="btn secondary" onClick={()=>D(old=>({...old,...defaults}))}><RotateCcw size={15}/> Restaurar cores padrão</button>
 {ratio<4.5&&<p className="ta-warning" role="status">Atenção: há combinações de texto e fundo com contraste baixo. Ajuste as cores para facilitar a leitura.</p>}
 </section>
 <section className="card ta-section"><label className="ta-check"><input type="checkbox" name="enabled" checked={draft.enabled} onChange={e=>set("enabled",e.target.checked)}/> Ativar link de agendamento coletivo</label><SaveButton pending={pending}/>{message&&<p role={message.ok?"status":"alert"} className={message.ok?"ta-saved":"ta-warning"}>{message.text}</p>}</section>
 </fieldset>
 <aside className="card ta-preview-panel"><div className="ta-section-title"><Monitor size={20}/><div><h3>Prévia em tempo real</h3><p>As mudanças abaixo são salvas ao confirmar.</p></div></div><div className="ta-segments"><button type="button" aria-pressed={device==="tablet"} onClick={()=>V("tablet")}><TabletSmartphone size={16}/> Tablet</button><button type="button" aria-pressed={device==="desktop"} onClick={()=>V("desktop")}><Monitor size={16}/> Computador</button></div>
 <div className={"ta-preview-frame "+device}><div data-totem-brand className="gromma-kiosk ta-live-preview" style={totemStyle(draft)}><div className="kiosk-shell"><header><div className="kiosk-logo" style={{justifyContent:draft.logoPosition==="left"?"flex-start":draft.logoPosition==="right"?"flex-end":"center"}}>{logo?<img src={logo} alt="Logotipo" style={{width:draft.logoSize,height:draft.logoSize}}/>:<Scissors size={42}/>}</div><p>{branch}</p><h1>{draft.name||"Sua barbearia"}</h1><p>{draft.welcome}</p></header><h2>Como podemos ajudar?</h2><div className="kiosk-modules">{modules.map(m=><button type="button" key={m.id} tabIndex={-1} aria-disabled="true"><m.icon size={28}/><strong>{m.title}</strong><span>{m.description}</span></button>)}</div><footer>Autoatendimento · Gromma Barber</footer></div></div></div>
 <small className="muted">Prévia visual, sem realizar agendamentos. O link mantém a última configuração salva.</small></aside></form>;
}
