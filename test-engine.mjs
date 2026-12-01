import assert from 'node:assert/strict';
import {normalize,record,score,Scheduler,keyFor,migrateStats,acceptable,REVIEW_INTERVAL,VARIANT_INTERVAL,ErrorScheduler,errorCandidates} from './engine.js';
import {setClass} from './class-context.js';
// Explicit test fixture: no production language defaults.
setClass({id:1,name:'Test',l1:{name:'Français',code:'fr',ignoreCase:true,ignoreAccents:true},l2:{name:'Coréen',code:'ko',ignoreCase:true,ignoreAccents:false},features:{vocabulary:true,conjugation:true,revision:true}});
const entry={id:4,l1:['rendez-vous','promesse','engagement'],l2:['약속','약속하다']};
const words=[entry,...Array.from({length:38},(_,i)=>({id:i+10,l1:[`l1${i}`],l2:[`l2${i}`]}))];
let stats={};
stats=record(stats,4,'l1','promesse',false);stats=record(stats,4,'l1','promesse',false);
assert.equal(score(stats,4,'l1','promesse').errors,2);
assert.equal(score(stats,4,'l1','rendez-vous').errors,0);
assert.equal(score(stats,4,'l2','약속').errors,0);
stats=record(stats,4,'l1','rendez-vous',true);stats=record(stats,4,'l1','promesse',true);assert.equal(score(stats,4,'l1','promesse').errors,2);
stats=record(stats,4,'l1','promesse',true);assert.equal(score(stats,4,'l1','promesse').errors,1);
assert.equal(score(stats,4,'l1','promesse').streak,0);
for(let i=0;i<20;i++)stats=record(stats,4,'l1','promesse',true);
assert.equal(score(stats,4,'l1','promesse').errors,0);
assert.equal(normalize(' ÉCOLE ','l1'),'ecole');assert.equal(normalize('학교','l2'),'학교');
assert.deepEqual(migrateStats({'4:l1':{errors:7,streak:1},'4:l2':{errors:2,streak:0}},words),{[keyFor(4,'l1','rendez-vous')]:{errors:7,streak:1},[keyFor(4,'l2','약속')]:{errors:2,streak:0}});
assert.deepEqual(acceptable([...words,{id:99,l1:['promesse'],l2:['다짐']}],entry,'l1','promesse'),['약속','약속하다','다짐']);
assert.deepEqual(acceptable([...words,{id:99,l1:['promesse'],l2:['다짐']}],entry,'l1','rendez-vous'),['약속','약속하다']);
assert.equal(REVIEW_INTERVAL,6);assert.equal(VARIANT_INTERVAL,6);
const hard={[keyFor(4,'l1','promesse')]:{errors:9,streak:0}};
for(const mode of ['l1','l2','mixed']){
  const scheduler=new Scheduler(words,mode,()=>0.42);
  let rotation=new Map();let normalCount=0;let reviewed=0;
  for(let i=1;i<=1000;i++){
    const q=scheduler.next(hard),key=`${q.word.id}:${q.lang}`;
    if(q.kind==='base')rotation.set(key,{position:i,seen:new Set([q.variant])});
    if(q.kind==='variant'){
      const r=rotation.get(key);assert.ok(r);assert.equal(i-r.position,7);assert.ok(!r.seen.has(q.variant));r.seen.add(q.variant);r.position=i;
    }
    if(q.kind==='review'){assert.equal(q.variant,'promesse');assert.equal(q.lang,'l1');assert.ok(normalCount>=6);normalCount=0;reviewed++;}else normalCount++;
    assert.ok(q.word[q.lang].includes(q.variant));
    if(i===20){const snap=JSON.parse(JSON.stringify(scheduler.snapshot()));const restored=new Scheduler(words,mode,()=>0.42);restored.restore(snap);assert.deepEqual(restored.snapshot(),snap);for(let j=0;j<100;j++){assert.deepEqual(restored.next(hard),scheduler.next(hard));}break;}
  }
  if(mode==='l1')assert.ok(reviewed>0);
}
// Vérifier l'espacement des variantes même avec un seul mot.
for(const mode of ['l1','l2','mixed']){
 const scheduler=new Scheduler([entry],mode,()=>0.42);
 const seen=new Map();
 for(let i=1;i<=100;i++){
   const q=scheduler.next({}),k=`${q.word.id}:${q.lang}`;
   if(q.kind==='base')seen.set(k,{i,variants:[q.variant]});
   if(q.kind==='variant'){const r=seen.get(k);assert.equal(i-r.i,7);assert.ok(!r.variants.includes(q.variant));r.i=i;r.variants.push(q.variant);}
 }
}
const old=new Scheduler(words,'l1',()=>0.42);old.restore({queue:[{id:10,lang:'l1'},{id:11,lang:'l1'}],baseCount:6,last:4});old.adoptLegacyCurrent(entry,'l1','rendez-vous');assert.equal(old.pending[0].due,7);assert.ok(!old.pending[0].remaining.includes('rendez-vous'));
// Test plus long, nombreuses variantes, restauration et délai exact.
const large=Array.from({length:39},(_,i)=>({id:i+1,l1:[`a${i}`,`b${i}`,`c${i}`],l2:[`k${i}`,`l${i}`]}));
for(const mode of ['l1','l2','mixed']){
 const scheduler=new Scheduler(large,mode);
 const states=new Map();
 for(let i=1;i<=3000;i++){
  const q=scheduler.next({});const k=`${q.word.id}:${q.lang}`;
  if(q.kind==='base')states.set(k,{i,seen:new Set([q.variant])});
  if(q.kind==='variant'){const r=states.get(k);assert.equal(i-r.i,7);assert.ok(!r.seen.has(q.variant));r.i=i;r.seen.add(q.variant);}
 }
}
console.log('OK : compteurs par variante, migration, réponses, rotation à six questions, révisions et reprise.');

// Révision ciblée : mêmes compteurs, deux directions, aucune variante saine.
let targeted={};
targeted=record(targeted,4,'l1','promesse',false);
targeted=record(targeted,4,'l2','약속',false);
targeted=record(targeted,4,'l2','약속',false);
targeted=record(targeted,10,'l1','l10',false);
const classic=new Scheduler(words,'mixed',()=>0.42);classic.next(targeted);
const before=classic.snapshot();
const review=new ErrorScheduler(words,()=>0.42);
const firstPass=Array.from({length:3},()=>review.next(targeted));
assert.equal(new Set(firstPass.map(q=>keyFor(q.word.id,q.lang,q.variant))).size,3);
assert.ok(firstPass.every(q=>score(targeted,q.word.id,q.lang,q.variant).errors>0));
assert.ok(firstPass.some(q=>q.lang==='l2'));assert.ok(firstPass.some(q=>q.lang==='l1'));
assert.equal(errorCandidates(words,targeted).length,3);
// Le compteur et la série sont ceux déjà utilisés en mode classique.
targeted=record(targeted,4,'l1','promesse',true);
assert.equal(score(targeted,4,'l1','promesse').streak,1);
const clearing=new ErrorScheduler(words,()=>0.42);
const next=clearing.next(targeted);
targeted=record(targeted,4,'l1','promesse',true);
assert.equal(score(targeted,4,'l1','promesse').errors,0);
assert.equal(score(targeted,4,'l1','rendez-vous').errors,0);
assert.equal(errorCandidates(words,targeted).length,2);
for(let i=0;i<30;i++){
  const q=clearing.next(targeted);if(!q)break;
  assert.ok(score(targeted,q.word.id,q.lang,q.variant).errors>0);
  assert.notEqual(q.variant,'promesse');
  targeted=record(targeted,q.word.id,q.lang,q.variant,true);
}
assert.equal(errorCandidates(words,targeted).length,0);
assert.equal(clearing.next(targeted),null);
assert.deepEqual(classic.snapshot(),before);
assert.equal(new ErrorScheduler(words).next({}),null);
// Une erreur remet la série à zéro et augmente le compteur partagé.
let one=record({},4,'l1','promesse',false);
one=record(one,4,'l1','promesse',true);
const only=new ErrorScheduler(words);
assert.equal(only.next(one).variant,'promesse');
one=record(one,4,'l1','promesse',false);
assert.deepEqual(score(one,4,'l1','promesse'),{errors:2,streak:0});
assert.equal(only.next(one).variant,'promesse');
console.log('OK : mode erreurs, variantes exactes, deux sens, compteurs partagés, retrait dynamique, fin et file classique intacte.');
