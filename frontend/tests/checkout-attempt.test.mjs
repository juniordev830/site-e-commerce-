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
