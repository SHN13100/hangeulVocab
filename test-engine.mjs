import assert from 'node:assert/strict';
import {normalize,record,score,Scheduler,keyFor} from './engine.js';
let s={};s=record(s,1,'fr',false);s=record(s,1,'fr',false);s=record(s,1,'ko',true);assert.equal(score(s,1,'fr').errors,2);s=record(s,1,'fr',true);s=record(s,1,'fr',true);assert.equal(score(s,1,'fr').errors,1);s=record(s,1,'fr',true);s=record(s,1,'fr',false);assert.equal(score(s,1,'fr').streak,0);for(let i=0;i<20;i++)s=record(s,1,'fr',true);assert.equal(score(s,1,'fr').errors,0);assert.equal(normalize(' ÉCOLE ','fr'),'ecole');assert.equal(normalize('학교','ko'),'학교');
const words=Array.from({length:10},(_,i)=>({id:i+1}));for(const mode of ['fr','ko','mixed']){const scheduler=new Scheduler(words,mode);const first=Array.from({length:10},()=>scheduler.next({}));assert.equal(new Set(first.map(x=>x.word.id)).size,10);if(mode==='mixed')assert.equal(first.filter(x=>x.lang==='fr').length,5);const second=Array.from({length:10},()=>scheduler.next({}));assert.equal(new Set(second.map(x=>x.word.id)).size,10);assert.notEqual(first.at(-1).word.id,second[0].word.id);}
const scheduler=new Scheduler(words,'fr');const hard={[keyFor(1,'fr')]:{errors:9,streak:0}};const seen=Array.from({length:40},()=>scheduler.next(hard).word.id);assert.equal(new Set(seen.slice(0,14)).size,10);assert.ok(seen.filter(x=>x===1).length>4);assert.ok(seen.every((x,i)=>i===0||x!==seen[i-1]));console.log('Tests moteur : OK');

// La reprise conserve la file, le dernier mot et le rythme des révisions.
for(const mode of ['fr','ko','mixed']){
  const original=new Scheduler(words,mode);
  for(let i=0;i<5;i++)original.next(hard);
  const snapshot=JSON.parse(JSON.stringify(original.snapshot()));
  const restored=new Scheduler(words,mode);restored.restore(snapshot);
  assert.deepEqual(restored.snapshot(),snapshot);
  original.rng=restored.rng=()=>0.42;
  for(let i=0;i<30;i++)assert.deepEqual(restored.next(hard),original.next(hard));
}
console.log('Tests reprise : OK');
