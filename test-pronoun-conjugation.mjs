import assert from 'node:assert/strict';
import {setClass} from './class-context.js';
import {validateSnapshot} from './data-snapshot.js';
import {validateConjugations,findConjugations,findDictionary} from './conjugation.js';
import {trainingPool,trainingTenses,conjugationAnswers,conjugationErrorRows,ConjugationErrorScheduler,validateConjugationStats,PronounScheduler} from './conjugation-training.js';
import {Scheduler,variants,record,score,keyFor} from './engine.js';
const config={id:1,name:'Test',l1:{name:'Français',code:'fr',ignoreCase:true,ignoreAccents:false},l2:{name:'Anglais',code:'en',ignoreCase:true,ignoreAccents:false},features:{vocabulary:true,conjugation:true,revision:false},conjugationByPronoun:true};
setClass(config);
const words=[{id:7,classId:1,conjugable:true,l1:['Manger'],l2:['Eat']},{id:8,classId:1,conjugable:true,l1:['Marcher'],l2:['Walk']}];
const raw={groups:[{id:9,classId:1,nom:'Indicatif'}],temps:[{id:10,classId:1,nom:'Présent',groupId:9},{id:11,classId:1,nom:'Passé'},{id:12,classId:1,nom:'Futur',trainingExcluded:true},{id:13,classId:1,nom:'Incomplet'}],conjugaisons:[{wordId:7,temps:[{tempsId:10,l1:['Je mange','Tu manges','Il mange','Elle mange','Nous mangeons','','Vous mangez','Ils mangent','','JE MANGE'],l2:['I eat','You eat','He eats','She eats','','They eat','You eat','They eat','','I eat']},{tempsId:11,l1:['Je mangeais'],l2:['I ate']},{tempsId:12,l1:['Je mangerai'],l2:['I will eat']},{tempsId:13,l1:['Une forme',''],l2:['','Another form']}]},{wordId:8,temps:[{tempsId:10,l1:['Je marche'],l2:['I walk']}]}]};
const snapshot={classes:[config],vocabulary:words,conjugations:raw,revision:{categories:[],fiches:[]},exclusions:[]};
assert.equal(validateSnapshot(snapshot),snapshot);
for(const bad of [null,1,'true',{}]){const x=structuredClone(snapshot);x.classes[0].conjugationByPronoun=bad;assert.throws(()=>validateSnapshot(x),/error.pronounSetting/);}
const invalid=structuredClone(snapshot);invalid.conjugations.conjugaisons[0].temps[0].l2.pop();assert.throws(()=>validateSnapshot(invalid),/error.pronounPairs/);assert.throws(()=>validateConjugations(invalid.conjugations,words));
const data=validateConjugations(raw,words),past=data.verbes[0].temps[0];
assert.equal(past.l1[4],'Nous mangeons');assert.equal(past.l2[4],'');assert.equal(past.l1[5],'');assert.equal(past.l2[5],'They eat');assert.equal(past.l1.length,9);
assert.equal(findConjugations(data.verbes,'Nous mangeons')[0].id,7);assert.equal(findDictionary(words,new Map(data.verbes.map(v=>[v.id,v])),'Nous mangeons')[0].id,7);
const all=trainingPool(data,'conj-l1'),rev=trainingPool(data,'conj-l2'),present=all.find(w=>w.id==='7/10');
assert.deepEqual(all,rev);assert.equal(all.length,3);assert.equal(present.tenseName,'Indicatif — Présent');assert.equal(present.l1.length,7); // six distinct strings plus case variant
assert.ok(!present.l1.includes('Nous mangeons'));assert.ok(!present.l1.includes(''));assert.ok(!present.l2.includes(''));assert.equal(trainingTenses(data).find(x=>x.id===13).available,false);assert.equal(trainingPool(data,'conj-tense',13).length,0);
assert.deepEqual(conjugationAnswers(all,present,'l1','Je mange'),['I eat']);assert.deepEqual(conjugationAnswers(all,present,'l1','Il mange'),['He eats']);assert.deepEqual(conjugationAnswers(rev,present,'l2','You eat'),['Tu manges','Vous mangez']);assert.deepEqual(conjugationAnswers(rev,present,'l2','They eat'),['Ils mangent']);
assert.deepEqual(variants(present,'l2'),['I eat','You eat','He eats','She eats','They eat']);
let stats=record({},present.id,'l1','Il mange',false);stats=record(stats,present.id,'l2','You eat',false);stats=record(stats,present.id,'l1','Nous mangeons',false);
assert.equal(conjugationErrorRows(data,stats).length,2);assert.deepEqual(conjugationErrorRows(data,stats).find(x=>x.variant==='Il mange').answers,['He eats']);assert.deepEqual(conjugationErrorRows(data,stats).find(x=>x.variant==='You eat').answers,['Tu manges','Vous mangez']);assert.deepEqual(validateConjugationStats(stats),stats);
const errors=new ConjugationErrorScheduler(data,()=>.5);assert.equal(errors.candidates(stats).length,2);const seen=new Set();for(let i=0;i<2;i++){const q=errors.next(stats);seen.add(q.lang);assert.deepEqual(errors.answers(q),q.lang==='l1'?['He eats']:['Tu manges','Vous mangez']);}assert.equal(seen.size,2);
const scheduler=new Scheduler(all,'l1',()=>.5);for(let i=0;i<200;i++){const q=scheduler.next(stats);assert.ok(conjugationAnswers(all,q.word,q.lang,q.variant).length);assert.ok(q.variant.trim());}
const saved=scheduler.snapshot();const restored=new Scheduler(all,'l1',()=>.5);restored.restore(saved);assert.deepEqual(restored.snapshot(),saved);
// Position changes never change the statistics key. A remaining identical prompt keeps its history.
const changed=structuredClone(raw);for(const side of ['l1','l2'])changed.conjugaisons[0].temps[0][side].splice(1,1);
const after=validateConjugations(changed,words);assert.equal(conjugationErrorRows(after,stats).find(x=>x.variant==='Il mange').errors,1);assert.deepEqual(conjugationErrorRows(after,stats).find(x=>x.variant==='You eat').answers,['Vous mangez']);assert.equal(keyFor(present.id,'l1','Il mange'),'7/10:l1:Il mange');
assert.equal(score(stats,'7/10','l1','Il mange').errors,1);
const excluded={...data,excludedWordIds:new Set([7])};assert.equal(trainingPool(excluded,'conj-l1').length,1);assert.equal(conjugationErrorRows(excluded,stats).length,0);
setClass({...config,conjugationByPronoun:false});const independent=validateConjugations(raw,words);const ip=trainingPool(independent,'conj-l1');assert.ok(conjugationAnswers(ip,ip[0],'l1','Il mange').includes('I eat'));assert.ok(ip[0].l1.includes('Nous mangeons'));
console.log('Pronoun pairing: schema, holes, matching both directions, duplicates, errors, scheduling, stable keys, search, exclusions, normal mode: OK');

// Regression: a single verb with three pronouns must rotate on each Next,
// not repeat the same form for the six-question synonym interval.
const learning={id:'2/1',wordId:2,tenseId:1,paired:true,l1:["j'apprends","tu apprends","il apprend"],l2:['I learn','you learn','he learns']};
for(const lang of ['l1','l2']){
  const p=new PronounScheduler([learning],lang,()=>.42);
  let previous=null;
  for(let pass=0;pass<10;pass++){
    const seen=new Set();
    for(let i=0;i<3;i++){
      const q=p.next({});assert.equal(q.word.id,learning.id);assert.equal(q.lang,lang);
      assert.notEqual(q.variant,previous);seen.add(q.variant);previous=q.variant;
    }
    assert.deepEqual(seen,new Set(learning[lang]));
  }
  p.next({});const saved=JSON.parse(JSON.stringify(p.snapshot()));const restored=new PronounScheduler([learning],lang,()=>.42);restored.restore(saved);
  assert.deepEqual(restored.snapshot(),saved);
  for(let i=0;i<30;i++)assert.deepEqual(restored.next({}),p.next({}));
  const old=new Scheduler([learning],lang,()=>.42);const current=old.next({});
  const upgraded=new PronounScheduler([learning],lang,()=>.42);upgraded.restore(old.snapshot(),{id:current.word.id,lang,variant:current.variant});
  assert.deepEqual(new Set([current.variant,upgraded.next({}).variant,upgraded.next({}).variant]),new Set(learning[lang]));
  // Weighted reviews remain possible without adjacent repeats.
  const weightedStats=Object.fromEntries(learning[lang].map(v=>[keyFor(learning.id,lang,v),{errors:2,streak:0}]));
  let reviews=0,base=0,last=null;const weighted=new PronounScheduler([learning],lang,()=>.42);
  for(let i=0;i<100;i++){
    const q=weighted.next(weightedStats);assert.notEqual(q.variant,last);last=q.variant;
    if(q.kind==='review'){assert.ok(base>=6);reviews++;base=0;}else base++;
  }
  assert.ok(reviews>0);
}
const single=new PronounScheduler([{...learning,l1:['seul'],l2:['only']}],'l1',()=>.42);assert.equal(single.next({}).variant,'seul');assert.equal(single.next({}).variant,'seul');
const duplicate=new PronounScheduler([{...learning,l2:['I learn','you learn','you learn']}],'l2',()=>.42);assert.equal(new Set([duplicate.next({}).variant,duplicate.next({}).variant]).size,2);
console.log('Pronoun rotation: one verb, both directions, no immediate repetitions, full cycles, v42 session upgrade, weighted reviews and duplicate forms: OK');
