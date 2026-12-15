"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

type FB = { init(options: Record<string,unknown>):void; login(callback:(response:{authResponse?:{code?:string}})=>void,options:Record<string,unknown>):void };
type Props = { tenantCode:string; appId:string; configId:string; version:string; connected:boolean; canEdit:boolean; hasConnection:boolean };
export function GrommaMetaSignupButton({tenantCode,appId,configId,version,connected,canEdit,hasConnection}:Props) {
  const router=useRouter();
  const [ready,setReady]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
  const flow=useRef<{nonce:string;code?:string;wabaId?:string;phoneNumberId?:string;submitting?:boolean}|null>(null);
  const sdk=()=> (window as Window & {FB?:FB}).FB;
  async function request(action:string, more:Record<string,unknown>={}) {
    const r=await fetch("/api/meta/embedded-signup/callback",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({tenantCode,action,...more})});
    const j=await r.json(); if(!r.ok) throw Error(j.message || "Não foi possível concluir.");
    return j;
  }
  async function finish() {
    const f=flow.current;
    if(!f||f.submitting||!f.code||!f.wabaId||!f.phoneNumberId)return;
    f.submitting=true;setBusy(true);
    try { const j=await request("finish",{nonce:f.nonce,code:f.code,wabaId:f.wabaId,phoneNumberId:f.phoneNumberId});setMessage(j.message);router.refresh(); }
    catch(e){setMessage(e instanceof Error?e.message:"Falha na autorização.");}
    finally{flow.current=null;setBusy(false);}
  }
  useEffect(()=>{
    if(!canEdit)return;
    let live=true;
    const listener=(e:MessageEvent)=>{
      if(!["https://www.facebook.com","https://web.facebook.com"].includes(e.origin)||!flow.current)return;
      try{
        const data=typeof e.data==="string"?JSON.parse(e.data):e.data;
        if(data?.type!=="WA_EMBEDDED_SIGNUP")return;
        if(["FINISH","FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING"].includes(data.event)){
          flow.current.wabaId=data.data?.waba_id;flow.current.phoneNumberId=data.data?.phone_number_id;void finish();
        }else if(data.event==="CANCEL"||data.event==="ERROR"){flow.current=null;setBusy(false);setMessage("Autorização não concluída. Tente novamente.");}
      }catch{/* ignore unsolicited events */}
    };
    window.addEventListener("message",listener);
    const init=()=>{if(!live||!sdk())return;sdk()?.init({appId,version,xfbml:false,cookie:false});setReady(true);};
    let script=document.getElementById("gromma-meta-sdk") as HTMLScriptElement|null;
    if(sdk())init();
    else {
      if(!script){script=document.createElement("script");script.id="gromma-meta-sdk";script.src="https://connect.facebook.net/pt_BR/sdk.js";script.async=true;document.head.appendChild(script);}
      script.addEventListener("load",init);
    }
    return ()=>{live=false;window.removeEventListener("message",listener);script?.removeEventListener("load",init);};
    // The callback uses stable props for this tenant; the ref carries the current handshake.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[appId,version,tenantCode,canEdit]);
  async function prepare(){
    setBusy(true);setMessage("");
    try{const j=await request("start");flow.current={nonce:j.nonce};setMessage("Tudo pronto. Clique novamente para abrir a Meta.");}
    catch(e){setMessage(e instanceof Error?e.message:"Não foi possível preparar a autorização.");}
    finally{setBusy(false);}
  }
  function launch(){
    if(!flow.current){void prepare();return;}
    setBusy(true);setMessage("Conclua a autorização na janela da Meta.");
    sdk()?.login(response=>{
      const code=response.authResponse?.code;
      if(!flow.current)return;
      if(!code){flow.current=null;setBusy(false);setMessage("Autorização cancelada. Tente novamente.");return;}
      flow.current.code=code;void finish();
    },{config_id:configId,response_type:"code",override_default_response_type:true,extras:{version:"v4",sessionInfoVersion:"3",featureType:"whatsapp_business_app_onboarding"}});
  }
  async function disconnect(){
    if(!window.confirm("Desconectar este número apenas desta barbearia?"))return;
    setBusy(true);try{const j=await request("disconnect");setMessage(j.message);router.refresh();}catch(e){setMessage(e instanceof Error?e.message:"Não foi possível desconectar.");}finally{setBusy(false);}
  }
  return <div>
    <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
      <button type="button" className="btn" disabled={!ready||busy||!canEdit} onClick={launch}>{connected?"Reconectar com a Meta":"Conectar com a Meta"}</button>
      {hasConnection&&<button type="button" className="btn" disabled={busy||!canEdit} onClick={disconnect}>Desconectar</button>}
      {busy&&<button type="button" className="btn" onClick={()=>{flow.current=null;setBusy(false);setMessage("Fluxo encerrado nesta tela.");}}>Cancelar</button>}
    </div>
    {message&&<p className="small muted" role="status">{message}</p>}
  </div>;
}
