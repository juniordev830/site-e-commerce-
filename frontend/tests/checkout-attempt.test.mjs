import test from 'node:test';
import assert from 'node:assert/strict';
import {checkoutAttempt} from '../src/lib/checkout-attempt.ts';
function storage(){const map=new Map();return {getItem:k=>map.get(k)||null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)}}
test('repetição após falha de rede ou recarregamento conserva a chave',()=>{
 const db=storage();const first=checkoutAttempt('alice',[{id:'a',quantity:1}],db,()=> 'attempt-one-123456');
 const retry=checkoutAttempt('alice',[{id:'a',quantity:1}],db,()=> 'attempt-two-123456');
 assert.equal(first.id,retry.id);first.clear();
 assert.equal(checkoutAttempt('alice',[{id:'a',quantity:1}],db,()=> 'attempt-two-123456').id,'attempt-two-123456');
});
test('outra conta ou conteúdo usa outra tentativa',()=>{
 const db=storage();checkoutAttempt('alice',[{id:'a',quantity:1}],db,()=> 'attempt-one-123456');
 assert.equal(checkoutAttempt('alice',[{id:'a',quantity:2}],db,()=> 'attempt-two-123456').id,'attempt-two-123456');
 assert.equal(checkoutAttempt('bob',[{id:'a',quantity:1}],db,()=> 'attempt-three-123456').id,'attempt-three-123456');
});

test('falha de leitura da sessão não gera nova chave nem envia nova tentativa',()=>{
 const db=storage();const prior=checkoutAttempt('alice',[{id:'a',quantity:1}],db,()=> 'attempt-one-123456');
 const unavailable={...db,getItem(){throw new Error('storage unavailable')}};
 let created=false;
 assert.throws(()=>checkoutAttempt('alice',[{id:'a',quantity:1}],unavailable,()=>{created=true;return 'attempt-two-123456'}), /storage unavailable/);
 assert.equal(created,false);
 assert.equal(checkoutAttempt('alice',[{id:'a',quantity:1}],db,()=> 'attempt-two-123456').id,prior.id);
});

test('encerrar uma tentativa antiga não apaga a tentativa mais recente',()=>{
 const db=storage();const first=checkoutAttempt('alice',[{id:'a',quantity:1}],db,()=> 'attempt-one-123456');
 const next=checkoutAttempt('alice',[{id:'a',quantity:2}],db,()=> 'attempt-two-123456');
 first.clear();
 assert.equal(checkoutAttempt('alice',[{id:'a',quantity:2}],db,()=> 'attempt-three-123456').id,next.id);
 next.clear();
 assert.equal(checkoutAttempt('alice',[{id:'a',quantity:2}],db,()=> 'attempt-three-123456').id,'attempt-three-123456');
});

test('falha ao limpar armazenamento é explicitamente sinalizada sem descartar a chave',()=>{
 const db=storage();let readable=true;let removable=true;
 const unreliable={...db,getItem(k){if(!readable)throw new Error('read failed');return db.getItem(k)},removeItem(k){if(!removable)throw new Error('remove failed');return db.removeItem(k)}};
 const first=checkoutAttempt('alice',[{id:'a',quantity:1}],unreliable,()=> 'attempt-one-123456');
 readable=false;
 assert.equal(first.clear(),false);
 readable=true;removable=false;
 assert.equal(first.clear(),false);
 assert.equal(checkoutAttempt('alice',[{id:'a',quantity:1}],db,()=> 'attempt-two-123456').id,first.id);
 removable=true;
 assert.equal(first.clear(),true);
 assert.equal(checkoutAttempt('alice',[{id:'a',quantity:1}],db,()=> 'attempt-two-123456').id,'attempt-two-123456');
});
