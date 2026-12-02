"use client";
import {useState} from "react";
export function TotemLink({path}:{path:string}){
 const [message,setMessage]=useState("");
 return <div className="actions"><input className="input" readOnly value={path} aria-label="Caminho do totem" onFocus={e=>e.currentTarget.select()}/><button type="button" className="btn secondary" onClick={async()=>{try{await navigator.clipboard.writeText(new URL(path,window.location.origin).href);setMessage("Link copiado.");}catch{setMessage("Abra o link e copie o endereço do navegador.");}}}>Copiar link completo</button><a className="btn" href={path} target="_blank" rel="noreferrer">Abrir totem</a><span role="status">{message}</span></div>;
}
