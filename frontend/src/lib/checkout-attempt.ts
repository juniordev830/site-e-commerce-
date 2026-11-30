type Item = {id:string;quantity:number};
type StorageLike = {getItem(key:string):string|null;setItem(key:string,value:string):void;removeItem(key:string):void};
export function checkoutAttempt(userId:string,items:Item[],storage:StorageLike,createId:()=>string=()=>crypto.randomUUID()) {
 const key="checkout-attempt-v1:"+userId;
 const fingerprint=JSON.stringify([...items].sort((a,b)=>a.id.localeCompare(b.id)));
 try {
  const old=JSON.parse(storage.getItem(key)||"null");
  if(old?.fingerprint===fingerprint && typeof old.id==="string" && /^[A-Za-z0-9._:-]{16,128}$/.test(old.id))return {id:old.id,clear:()=>storage.removeItem(key)};
 } catch { /* Uma tentativa corrompida não deve ser reutilizada. */ }
 const id=createId();
 storage.setItem(key,JSON.stringify({id,fingerprint}));
 return {id,clear:()=>storage.removeItem(key)};
}
