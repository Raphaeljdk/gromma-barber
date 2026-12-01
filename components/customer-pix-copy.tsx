"use client";
import {useState} from "react";
export function CustomerPixCopy({pixKey}:{pixKey:string}){
 const [copied,setCopied]=useState(false);
 return <div style={{display:"flex",gap:8,flexWrap:"wrap",alignItems:"center"}}><input aria-label="Chave PIX CNPJ" readOnly value={pixKey} onFocus={e=>e.currentTarget.select()} style={{minWidth:180,padding:10,color:"#111",background:"#fff",borderRadius:8}}/><button type="button" onClick={async()=>{try{await navigator.clipboard.writeText(pixKey);setCopied(true);}catch{setCopied(false);}}} style={{background:"#168f76",color:"white",border:0,padding:10,borderRadius:8}}>{copied?"Chave copiada":"Copiar chave PIX"}</button></div>;
}
