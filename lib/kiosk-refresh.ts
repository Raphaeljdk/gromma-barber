import {createHmac,timingSafeEqual} from "node:crypto";

type Scope={id:string;customerId:string|null;appointmentId:string|null;barberShopId:string;unitId:string};
export function checkoutSignature(row:Scope,expires:number){
 const key=process.env.SESSION_SECRET;
 if(!key||key.length<32)return "";
 return createHmac("sha256",key).update(JSON.stringify(["checkout-read-v1",row.barberShopId,row.unitId,row.id,row.customerId,row.appointmentId,expires])).digest("hex");
}
export function validCheckoutRead(row:Scope,expires:number,signature:string){
 if(!Number.isSafeInteger(expires)||expires<=Date.now()||typeof signature!=="string"||!/^[a-f0-9]{64}$/.test(signature))return false;
 const expected=checkoutSignature(row,expires);
 return !!expected&&timingSafeEqual(Buffer.from(expected),Buffer.from(signature));
}
