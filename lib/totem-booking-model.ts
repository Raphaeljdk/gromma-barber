export function validCpf(cpf:string){if(!/^\d{11}$/.test(cpf)||/^(\d)\1{10}$/.test(cpf))return false;for(const len of [9,10]){let sum=0;for(let i=0;i<len;i++)sum+=Number(cpf[i])*(len+1-i);const n=sum*10%11;if(Number(cpf[len])!==(n===10?0:n))return false;}return true;}
export const digits=(s:string)=>s.replace(/\D/g,"");
export const normalizedName=(s:string)=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().replace(/\s+/g," ").toLowerCase();
export const timeLabel=(m:number)=>String(Math.floor(m/60)).padStart(2,"0")+":"+String(m%60).padStart(2,"0");
export function contrastText(hex:string){const c=hex.slice(1).match(/.{2}/g)?.map(x=>parseInt(x,16)/255)??[0,0,0];const l=c.map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);return .2126*l[0]+.7152*l[1]+.0722*l[2]>.179?"#101820":"#ffffff";}
export const overlap=(start:Date,end:Date,other:{startsAt:Date;endsAt:Date|null})=>other.startsAt<end&&(!other.endsAt||other.endsAt>start);
