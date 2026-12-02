import {totemAppearance,totemBackground,type TotemConfig} from "@/lib/totem-config";
import {contrastText} from "@/lib/totem-booking-model";
import type {CSSProperties} from "react";
export function totemStyle(value:Partial<TotemConfig>):CSSProperties{
 const t=totemAppearance(value);
 return {"--kiosk-bg":t.background,"--kiosk-wallpaper":totemBackground(t),"--kiosk-surface":t.surface,"--kiosk-text":t.text,"--kiosk-accent":t.accent,"--kiosk-on-accent":t.buttonText||contrastText(t.accent),colorScheme:contrastText(t.surface)==="#ffffff"?"dark":"light"} as CSSProperties;
}
const luminance=(hex:string)=>{const rgb=hex.slice(1).match(/../g)!.map(v=>parseInt(v,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];};
export function contrastRatio(a:string,b:string){const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);}
