import assert from 'node:assert/strict';
import {validateConjugations} from './conjugation.js';
import {trainingPool,trainingTenses,conjugationAnswers,validateConjugationStats,conjugationErrorRows,sessionKey} from './conjugation-training.js';
import {Scheduler,record,score,keyFor} from './engine.js';
import {setClass} from './class-context.js';
// Explicit test fixture: no production language defaults.
setClass({id:1,name:'Test',l1:{name:'Français',code:'fr',ignoreCase:true,ignoreAccents:true},l2:{name:'Coréen',code:'ko',ignoreCase:true,ignoreAccents:false},features:{vocabulary:true,conjugation:true,revision:true}});
const words=[{id:2,conjugable:true,l1:['apprendre'],l2:['배우다']},{id:5,conjugable:true,l1:['écouter','entendre'],l2:['듣다']},{id:22,conjugable:true,l1:['marcher'],l2:['걷다']}];
const raw={temps:[{id:1,nom:'Présent'},{id:2,nom:'Passé'},{id:3,nom:'Futur'},{id:9,nom:'Autre'},{id:10,nom:'Non renseigné'}],conjugaisons:[{wordId:2,temps:[{tempsId:1,l1:["j'apprends"],l2:['배워요']},{tempsId:2,l1:["j'ai appris"],l2:['배웠어요']},{tempsId:3,l1:[],l2:['배울 거예요']},{tempsId:9,l1:[],l2:[]}]},{wordId:5,temps:[{tempsId:1,l1:["j'écoute"],l2:['들어요']},{tempsId:3,l1:["j'écouterai"],l2:[]},{tempsId:9,l1:["j'écoute"],l2:['들어요']}]},{wordId:22,temps:[]}]};
const data=validateConjugations(raw,words), all=trainingPool(data,'conj-l1'), past=trainingPool(data,'conj-tense',2), future=trainingPool(data,'conj-tense',3), rev=trainingPool(data,'conj-l2');
assert.equal(all.length,5);assert.equal(past.length,1);assert.equal(future.length,1);assert.equal(rev.length,4);assert.deepEqual(trainingPool(data,'conj-tense',10),[]);
assert.equal(trainingTenses(data).find(t=>t.id===10).available,false);assert.equal(trainingTenses(data).find(t=>t.id===9).available,true);
assert.deepEqual(conjugationAnswers(all,all[0],'l1','apprendre'),['배워요']);assert.deepEqual(conjugationAnswers(all,past[0],'l1','apprendre'),['배웠어요']);assert.deepEqual(conjugationAnswers(rev,rev[0],'l2','배워요'),["j'apprends"]);
let stats=record({},past[0].id,'l1','apprendre',false);assert.equal(score(stats,'2/2','l1','apprendre').errors,1);assert.equal(score(stats,'2/1','l1','apprendre').errors,0);assert.equal(score(stats,'2/2','l2','배웠어요').errors,0);assert.equal(conjugationErrorRows(data,stats).length,1);assert.deepEqual(validateConjugationStats(stats),stats);assert.deepEqual(validateConjugationStats(),{});assert.notEqual(sessionKey('conj-tense',2),sessionKey('conj-tense',3));
const a=new Scheduler(all,'l1',()=>.42);for(let i=0;i<20;i++)a.next(stats);const snapshot=JSON.parse(JSON.stringify(a.snapshot()));const b=new Scheduler(all,'l1',()=>.42);b.restore(snapshot);assert.deepEqual(a.snapshot(),b.snapshot());for(let i=0;i<200;i++)assert.deepEqual(a.next(stats),b.next(stats));
const c=new Scheduler(future,'l1',()=>.42);for(let i=0;i<100;i++){const q=c.next(stats);assert.equal(q.word.tenseId,3);assert.equal(q.variant,'apprendre');}
const d=new Scheduler(rev,'l2',()=>.42);for(let i=0;i<100;i++){const q=d.next({});assert.ok(q.word.l1.length);assert.equal(q.lang,'l2');}
stats=record(stats,'2/2','l1','apprendre',true);stats=record(stats,'2/2','l1','apprendre',true);assert.equal(score(stats,'2/2','l1','apprendre').errors,0);
console.log('OK : données partielles, filtre par temps, réponses exactes, compteurs indépendants, restauration et cycles.');

// The targeted mode must use distinct direction-specific pools, never the infinitive as a KO→FR answer.
const {ConjugationErrorScheduler}=await import('./conjugation-training.js');
let errors=record({},'2/1','l1','apprendre',false);
errors=record(errors,'2/2','l2','배웠어요',false);
errors=record(errors,'2/3','l2','배울 거예요',false); // no French conjugation, not eligible
const es=new ConjugationErrorScheduler(data,()=>.42);
assert.equal(es.candidates(errors).length,2);
assert.equal(es.candidates({}).length,0);
const seen=new Set();
for(let i=0;i<2;i++){
  const q=es.next(errors);seen.add(q.lang);
  assert.deepEqual(es.answers(q),q.lang==='l1'?['배워요']:["j'ai appris"]);
  errors=record(errors,q.word.id,q.lang,q.variant,true);
}
assert.deepEqual(seen,new Set(['l1','l2']));
for(let i=0;i<2;i++){
  const q=es.next(errors);errors=record(errors,q.word.id,q.lang,q.variant,true);
  assert.equal(score(errors,q.word.id,q.lang,q.variant).errors,0);
}
assert.equal(es.next(errors),null);
assert.equal(score(errors,'2/3','l2','배울 거예요').errors,1);
// Matching valid answers from non-erroneous entries are still accepted.
const homonyms=validateConjugations({temps:[{id:1,nom:'Présent'}],conjugaisons:[{wordId:2,temps:[{tempsId:1,l1:["j'apprends"],l2:['배워요']}]},{wordId:5,temps:[{tempsId:1,l1:["j'étudie"],l2:['배워요']}]}]},words);
const hs=new ConjugationErrorScheduler(homonyms);
const hq=hs.next(record({},'2/1','l2','배워요',false));
assert.deepEqual(hs.answers(hq),["j'apprends","j'étudie"]);
console.log('OK : mode conjugaisons erronées, deux sens, données partielles, réponses valides et retrait dynamique.');
