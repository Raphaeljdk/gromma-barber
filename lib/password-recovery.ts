import { createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";

export type RecoveryChannel="email"|"sms";
export type RecoveryState={stage:"request"|"verify"|"done";message:string;challenge:string;error?:boolean};
export const RESET_TTL=10*60_000;
export const RESET_ATTEMPTS=5;
export const RESET_KIND="owner-password-recovery";
export const RESET_RATE_KIND="owner-password-recovery-rate";
export type ResetRecord={challenge:string;digest:string;binding:string;expires:number;attempts:number;delivered:boolean;windowStart:number;requests:number;lastRequested:number};

export function resetSecret(env=process.env) {
  const secret=env.GROMMA_PASSWORD_RESET_SECRET;
  return env.GROMMA_PASSWORD_RESET_ENABLED==="true" && secret && secret.length>=32 ? secret : "";
}
export function recoveryChannels(env=process.env) {
  const ready=Boolean(resetSecret(env));
  return {email:ready && Boolean(env.GROMMA_RESET_RESEND_KEY && env.GROMMA_RESET_FROM),
    sms:ready && Boolean(/^AC[a-f0-9]{32}$/i.test(env.GROMMA_RESET_TWILIO_ACCOUNT||"") &&
      env.GROMMA_RESET_TWILIO_TOKEN && /^MG[a-f0-9]{32}$/i.test(env.GROMMA_RESET_TWILIO_SERVICE||""))};
}
export function mobileDestination(value:string|null|undefined){
  const digits=(value||"").replace(/\D/g,"");
  const local=digits.length===13&&digits.startsWith("55")?digits.slice(2):digits;
  return /^\d{2}9\d{8}$/.test(local)?"+55"+local:"";
}
export function parseRecoveryIdentity(form:FormData){
  const email=String(form.get("email")??"").trim().toLowerCase();
  const document=String(form.get("document")??"").replace(/\D/g,"");
  const channel=String(form.get("channel")??"");
  if(email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||
    ![11,14].includes(document.length)||!["email","sms"].includes(channel))return null;
  return {email,document,channel:channel as RecoveryChannel};
}
export function parseResetPassword(form:FormData){
  const password=form.get("password"),confirmation=form.get("confirmation"),code=String(form.get("code")??"");
  const challenge=String(form.get("challenge")??"");
  if(typeof password!=="string"||password.length<10||password.length>128||!(/\S/.test(password))||password!==confirmation||
    !/^\d{6}$/.test(code)||!/^[a-f0-9]{48}$/.test(challenge))return null;
  return {password,code,challenge};
}
export function digest(secret:string,...parts:string[]){
  return createHmac("sha256",secret).update(JSON.stringify(parts)).digest("hex");
}
export function secureEqual(a:string,b:string){
  const left=Buffer.from(a,"hex"),right=Buffer.from(b,"hex");
  return left.length===32&&right.length===32&&timingSafeEqual(left,right);
}
export function newChallenge(){return randomBytes(24).toString("hex");}
export function newCode(){return randomInt(0,1_000_000).toString().padStart(6,"0");}
export function parseResetRecord(raw:string|undefined|null):ResetRecord|null{
  try{
    const o=JSON.parse(raw||"null");
    if(!o||typeof o.challenge!=="string"||typeof o.digest!=="string"||typeof o.binding!=="string"||
      ![o.expires,o.attempts,o.windowStart,o.requests,o.lastRequested].every(Number.isFinite))return null;
    return {...o,delivered:o.delivered===true};
  }catch{return null}
}
export function permitRequest(previous:ResetRecord|null,now:number){
  if(previous&&now-previous.lastRequested<90_000)return false;
  return !previous||now-previous.windowStart>=3_600_000||previous.requests<5;
}
export function makeResetRecord(secret:string,challenge:string,code:string,binding:string,previous:ResetRecord|null,now:number):ResetRecord{
  const same=Boolean(previous&&now-previous.windowStart<3_600_000);
  return {challenge,digest:digest(secret,"code",challenge,binding,code),binding,expires:now+RESET_TTL,attempts:0,delivered:false,
    windowStart:same?previous!.windowStart:now,requests:same?previous!.requests+1:1,lastRequested:now};
}
export function validProof(record:ResetRecord,secret:string,binding:string,challenge:string,code:string,now:number){
  return record.delivered&&record.expires>now&&record.attempts<RESET_ATTEMPTS&&record.challenge===challenge&&
    secureEqual(record.binding,binding)&&secureEqual(record.digest,digest(secret,"code",challenge,binding,code));
}
/** Accepts only destinations resolved server-side from the original company registration. */
export async function sendRecoveryCode(channel:RecoveryChannel,to:string,code:string,challenge:string,env=process.env){
  const channels=recoveryChannels(env);
  if(!channels[channel])return false;
  const body="Seu código de recuperação Gromma Barber é "+code+". Válido por 10 minutos. Não compartilhe este código.";
  try{
    const response=channel==="email"
      ?await fetch("https://api.resend.com/emails",{method:"POST",headers:{
        Authorization:"Bearer "+env.GROMMA_RESET_RESEND_KEY,"Content-Type":"application/json","Idempotency-Key":"gromma-reset-"+challenge,
      },body:JSON.stringify({from:env.GROMMA_RESET_FROM,to:[to],subject:"Código de recuperação GROMMA",text:body}),
      signal:AbortSignal.timeout(8000),cache:"no-store"})
      :await fetch("https://api.twilio.com/2010-04-01/Accounts/"+env.GROMMA_RESET_TWILIO_ACCOUNT+"/Messages.json",{
        method:"POST",headers:{Authorization:"Basic "+Buffer.from(env.GROMMA_RESET_TWILIO_ACCOUNT+":"+env.GROMMA_RESET_TWILIO_TOKEN).toString("base64"),
          "Content-Type":"application/x-www-form-urlencoded"},
        body:new URLSearchParams({To:to,MessagingServiceSid:env.GROMMA_RESET_TWILIO_SERVICE!,Body:body}),
        signal:AbortSignal.timeout(8000),cache:"no-store"});
    return response.ok;
  }catch{return false}
}
