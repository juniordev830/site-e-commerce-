type Item = {id:string;quantity:number};
type StorageLike = {getItem(key:string):string|null;setItem(key:string,value:string):void;removeItem(key:string):void};
export function checkoutAttempt(userId:string,items:Item[],storage:StorageLike,createId:()=>string=()=>crypto.randomUUID()) {
 const key="checkout-attempt-v1:"+userId;
 const fingerprint=JSON.stringify([...items].sort((a,b)=>a.id.localeCompare(b.id)));
 // A storage access failure is not evidence that the earlier attempt is absent.
 // Propagate it before creating a new key, so the caller avoids duplicate orders.
 const raw=storage.getItem(key);
 const clearIfCurrent=(expected:string)=>()=>{
  try {
   if(storage.getItem(key)===expected)storage.removeItem(key);
   return true;
  } catch {
   return false;
  }
 };
 try {
  const old=JSON.parse(raw||"null");
  if(raw!==null && old?.fingerprint===fingerprint && typeof old.id==="string" && /^[A-Za-z0-9._:-]{16,128}$/.test(old.id))return {id:old.id,clear:clearIfCurrent(raw)};
 } catch { /* Uma tentativa corrompida não deve ser reutilizada. */ }
 const id=createId();
 const record=JSON.stringify({id,fingerprint});
 storage.setItem(key,record);
 return {id,clear:clearIfCurrent(record)};
}
