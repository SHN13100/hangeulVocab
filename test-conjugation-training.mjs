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
assert.equal(all.length,4);assert.equal(past.length,1);assert.equal(future.length,0);assert.equal(rev.length,4);assert.deepEqual(trainingPool(data,'conj-tense',10),[]);
assert.equal(trainingTenses(data).find(t=>t.id===10).available,false);assert.equal(trainingTenses(data).find(t=>t.id===3).available,false);assert.equal(trainingTenses(data).find(t=>t.id===9).available,true);
assert.deepEqual(conjugationAnswers(all,all[0],'l1',"j'apprends"),['배워요']);assert.deepEqual(conjugationAnswers(all,past[0],'l1',"j'ai appris"),['배웠어요']);assert.deepEqual(conjugationAnswers(rev,rev[0],'l2','배워요'),["j'apprends"]);
let stats=record({},past[0].id,'l1',"j'ai appris",false);assert.equal(score(stats,'2/2','l1',"j'ai appris").errors,1);assert.equal(score(stats,'2/1','l1',"j'apprends").errors,0);assert.equal(score(stats,'2/2','l2','배웠어요').errors,0);assert.equal(conjugationErrorRows(data,stats).length,1);assert.deepEqual(validateConjugationStats(stats),stats);assert.deepEqual(validateConjugationStats(),{});assert.notEqual(sessionKey('conj-tense',2),sessionKey('conj-tense',3));
const a=new Scheduler(all,'l1',()=>.42);for(let i=0;i<20;i++)a.next(stats);const snapshot=JSON.parse(JSON.stringify(a.snapshot()));const b=new Scheduler(all,'l1',()=>.42);b.restore(snapshot);assert.deepEqual(a.snapshot(),b.snapshot());for(let i=0;i<200;i++)assert.deepEqual(a.next(stats),b.next(stats));
const c=new Scheduler(past,'l1',()=>.42);for(let i=0;i<100;i++){const q=c.next(stats);assert.equal(q.word.tenseId,2);assert.equal(q.variant,"j'ai appris");}
assert.deepEqual(all,rev);assert.ok(all.every(w=>w.l1.length&&w.l2.length));
const legacy=record({},'2/2','l1','apprendre',false);assert.equal(conjugationErrorRows(data,legacy).length,0);assert.deepEqual(validateConjugationStats(legacy),legacy);
assert.deepEqual(conjugationErrorRows(data,stats)[0].answers,['배웠어요']);
const d=new Scheduler(rev,'l2',()=>.42);for(let i=0;i<100;i++){const q=d.next({});assert.ok(q.word.l1.length);assert.equal(q.lang,'l2');}
stats=record(stats,'2/2','l1',"j'ai appris",true);stats=record(stats,'2/2','l1',"j'ai appris",true);assert.equal(score(stats,'2/2','l1',"j'ai appris").errors,0);
console.log('OK : données partielles, filtre par temps, réponses exactes, compteurs indépendants, restauration et cycles.');

// Targeted mode must also use conjugated forms in both directions.
const {ConjugationErrorScheduler}=await import('./conjugation-training.js');
let errors=record({},'2/1','l1',"j'apprends",false);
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

// Multiple independent formulations stay interchangeable, and matching homonyms remain accepted.
const multi=validateConjugations({temps:[{id:1,nom:'Présent'},{id:2,nom:'Autre'}],conjugaisons:[{wordId:2,temps:[{tempsId:1,l1:["J’apprends","Je suis en train d’apprendre"],l2:['배워요','배웁니다']},{tempsId:2,l1:["J’apprends"],l2:['다른 형태']}]},{wordId:5,temps:[{tempsId:1,l1:["J’apprends"],l2:['공부해요']}]}]},words);
const mp=trainingPool(multi,'conj-l1');
assert.deepEqual(conjugationAnswers(mp,mp[0],'l1',"j'apprends"),['배워요','배웁니다','공부해요']);
assert.deepEqual(conjugationAnswers(mp,mp[0],'l1','Je suis en train d’apprendre'),['배워요','배웁니다']);
assert.deepEqual(conjugationErrorRows(multi,record({},'2/1','l1','J’apprends',false))[0].answers,['배워요','배웁니다','공부해요']);
assert.equal(conjugationErrorRows(data,record({},'2/3','l1','apprendre',false)).length,0);
console.log('OK : formulations multiples, homonymes, statistiques et exclusion des anciennes questions à l’infinitif.');

// A class-wide tense setting is independent of the word and never deletes counters or resources.
const rawExcluded=structuredClone(raw);rawExcluded.temps.find(t=>t.id===1).trainingExcluded=true;
const excludedTenses=validateConjugations(rawExcluded,words);
assert.ok(excludedTenses.verbes.some(w=>w.temps.some(t=>t.tempsId===1)));
assert.equal(excludedTenses.tenseNames.get(1),'Présent');
for(const mode of ['conj-l1','conj-l2','conj-errors'])assert.ok(trainingPool(excludedTenses,mode).every(w=>w.tenseId!==1));
assert.deepEqual(trainingPool(excludedTenses,'conj-tense',1),[]);
assert.ok(!trainingTenses(excludedTenses).some(t=>t.id===1));
const retained=record(record({},'2/1','l1',"j'apprends",false),'5/1','l2','들어요',false);
assert.equal(conjugationErrorRows(excludedTenses,retained).length,0);
assert.equal(new ConjugationErrorScheduler(excludedTenses).candidates(retained).length,0);
assert.equal(conjugationErrorRows(data,retained).length,2);
assert.equal(new ConjugationErrorScheduler(data).candidates(retained).length,2);
rawExcluded.temps.find(t=>t.id===1).trainingExcluded=false;
assert.deepEqual(trainingPool(validateConjugations(rawExcluded,words),'conj-l1'),all);
rawExcluded.temps.find(t=>t.id===1).trainingExcluded='false';assert.throws(()=>validateConjugations(rawExcluded,words));
console.log('Tense exclusion: all modes, picker, resource retention, errors hidden and restored, optional boolean validation: OK');

// Grouping changes labels and order only, not answers, counters or session IDs.
const rawGrouped=structuredClone(raw);rawGrouped.groups=[{id:101,nom:'Indicatif'}];rawGrouped.temps.find(t=>t.id===1).groupId=101;
const grouped=validateConjugations(rawGrouped,words);
assert.equal(trainingTenses(grouped)[0].groupId,101);
assert.deepEqual(trainingPool(grouped,'conj-l1').map(({tenseName,...w})=>w),all.map(({tenseName,...w})=>w));
assert.equal(trainingPool(grouped,'conj-l1').find(w=>w.tenseId===1).tenseName,'Indicatif — Présent');
const groupedErrors=conjugationErrorRows(grouped,retained);
assert.equal(groupedErrors.length,2);assert.ok(groupedErrors.every(x=>x.w.tenseName==='Indicatif — Présent'));
rawGrouped.temps.find(t=>t.id===1).trainingExcluded=true;
assert.ok(!trainingTenses(validateConjugations(rawGrouped,words)).some(t=>t.id===1));
console.log('Tense groups: stable question identity, labels and exclusion compatibility: OK');
