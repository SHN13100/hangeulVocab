import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const html=readFileSync(new URL('./index.html',import.meta.url),'utf8');
class Element {
  constructor(tag='div'){this.tag=tag;this.children=[];this.value='';this.hidden=false;this.checked=false;this.disabled=false;this.textContent='';this.dataset={};this.handlers={};this.classList={add(){}};}
  append(...children){this.children.push(...children);} replaceChildren(...children){this.children=children;if(this.tag==='select')this.value='';}
  addEventListener(event,fn){this.handlers[event]=fn;} focus(){} scrollIntoView(){} setAttribute(){} removeAttribute(){} hasChildNodes(){return this.children.length>0;}
  fire(event){return this.handlers[event]?.({preventDefault(){},target:this});}
}
const elements=new Map([...html.matchAll(/\bid="([^"]+)"/g)].map(m=>[m[1],new Element(m[1]==='training-tense'?'select':'div')]));
const radios=[...html.matchAll(/name="mode" value="([^"]+)"/g)].map(m=>Object.assign(new Element('radio'),{value:m[1]}));
radios[0].checked=true;
const tabs=['dictionary','conjugation','training','stats'].map(tab=>Object.assign(new Element('button'),{dataset:{tab}}));
const $=id=>elements.get(id);const selectMode=value=>{radios.forEach(r=>r.checked=r.value===value);return radios.find(r=>r.checked).fire('change');};
Object.defineProperty(globalThis,'navigator',{configurable:true,value:{languages:['fr-FR']}});
globalThis.document={documentElement:{},getElementById:$,createElement:t=>new Element(t),createDocumentFragment:()=>new Element('fragment'),querySelector:q=>q.includes(':checked')?radios.find(r=>r.checked):radios.find(r=>q.includes(`value="${r.value}"`)),querySelectorAll:q=>q==='nav button'?tabs:q==='input[name=mode]'?radios:[]};
globalThis.location={pathname:'/kongbu/',search:'?class=1'};globalThis.confirm=()=>true;
const storage=new Map();globalThis.localStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)};
const vocabulary=[{id:2,l1:['apprendre'],l2:['배우다']},{id:5,l1:['écouter'],l2:['듣다']}];
const conjugations={temps:[{id:1,nom:'Présent'},{id:3,nom:'Futur'},{id:4,nom:'Vide'}],conjugaisons:[{wordId:2,temps:[{tempsId:1,l1:["j'apprends"],l2:['배워요']},{tempsId:3,l1:["j'apprendrai"],l2:['배울 거예요']}]},{wordId:5,temps:[]}]};
for(const w of vocabulary){w.classId=1;w.conjugable=true;}for(const t of conjugations.temps)t.classId=1;
const classes=[{id:1,name:'Coréen',l1:{name:'Français',code:'fr',ignoreCase:true,ignoreAccents:true},l2:{name:'Coréen',code:'ko',ignoreCase:true,ignoreAccents:false},features:{vocabulary:true,conjugation:true,revision:true}}];
let exclusions=[];
globalThis.fetch=async url=>({ok:true,json:async()=>url.includes('/locales/')?JSON.parse(readFileSync(new URL(url,import.meta.url),'utf8')):url.includes('classes')?classes:url.includes('vocabulary')?vocabulary:url.includes('exclusions')?exclusions:url.includes('revision')?{categories:[],fiches:[]}:conjugations});
const settle=()=>new Promise(r=>setImmediate(r));const payload=()=>JSON.parse([...storage.values()][0]);
await import('./app.js?first');await settle();await settle();
assert.equal($('loading').hidden,true);assert.ok($('start').handlers.click);
tabs.find(t=>t.dataset.tab==='training').fire('click');await selectMode('conj-tense');await settle();
assert.equal($('tense-picker').hidden,false);assert.equal($('training-tense').children.length,3);assert.equal($('training-tense').children[2].disabled,true);
$('training-tense').value='3';await $('start').fire('click');await settle();
assert.equal($('prompt').textContent,"j'apprendrai");assert.equal($('quiz-tense').textContent,'Futur');$('answer').value='wrong';$('answer-form').fire('submit');
assert.equal(payload().conjugationStats["2/3:l1:j'apprendrai"].errors,1);assert.deepEqual(payload().stats,{});assert.match($('feedback').textContent,/배울 거예요/);assert.equal($('quiz-instruction').textContent,'Traduis cette forme conjuguée');
const saved=payload().conjugationSessions['conj-tense:3'];assert.equal(saved.result.correct,false);
// The error row shows the exact conjugated prompt and accepted answer.
tabs.find(t=>t.dataset.tab==='stats').fire('click');await settle();await settle();
const statsRow=$('conjugation-stats-list').children[0].children[0];
assert.equal(statsRow.children[0].textContent,"j'apprendrai");
assert.match(statsRow.children[0].children[0].textContent,/Futur/);
assert.equal(statsRow.children[1].textContent,'배울 거예요');
assert.equal(statsRow.children[1].children[0].tag,'small');
assert.equal(statsRow.children[1].children[0].textContent,'1 point');
tabs.find(t=>t.dataset.tab==='training').fire('click');
// Reload using the same persisted state; question, feedback and counter must survive.
await import('./app.js?reload');await settle();await settle();assert.equal($('prompt').textContent,"j'apprendrai");assert.equal($('quiz-tense').textContent,'Futur');assert.equal($('feedback').hidden,false);assert.equal(payload().conjugationStats["2/3:l1:j'apprendrai"].errors,1);
$('change-mode').fire('click');await selectMode('conj-tense');await settle();$('training-tense').value='1';await $('start').fire('click');await settle();assert.equal($('quiz-tense').textContent,'Présent');$('answer').value='배워요';$('answer-form').fire('submit');assert.equal(payload().conjugationSessions['conj-tense:1'].result.correct,true);assert.deepEqual(payload().conjugationSessions['conj-tense:3'],saved);
$('change-mode').fire('click');await selectMode('conj-l2');await $('start').fire('click');await settle();const prompt=$('prompt').textContent;assert.ok(['배워요','배울 거예요'].includes(prompt));assert.equal($('quiz-tense').hidden,true);$('answer').value=prompt==='배워요'?"j'apprends":"j'apprendrai";$('answer-form').fire('submit');assert.equal(payload().conjugationSessions['conj-l2'].result.correct,true);
$('change-mode').fire('click');await selectMode('conj-l1');await $('start').fire('click');await settle();assert.ok(['Présent','Futur'].includes($('quiz-tense').textContent));assert.equal($('prompt').textContent,$('quiz-tense').textContent==='Présent'?"j'apprends":"j'apprendrai");
$('change-mode').fire('click');await selectMode('l1');await $('start').fire('click');await settle();assert.equal($('quiz-tense').hidden,true);$('answer').value='wrong';$('answer-form').fire('submit');assert.equal(Object.values(payload().stats)[0].errors,1);assert.equal(payload().conjugationStats["2/3:l1:j'apprendrai"].errors,1);
console.log('OK : intégration simulée des quatre parcours, restauration de correction, sessions par temps et séparation des compteurs.');

// Seed the reverse direction using an ordinary session, and then work both errors.
$('change-mode').fire('click');await selectMode('conj-l2');await $('start').fire('click');await settle();
$('next').fire('click');const reversePrompt=$('prompt').textContent;
$('answer').value='wrong';$('answer-form').fire('submit');
const reverseKey=`2/${reversePrompt==='배워요'?1:3}:l2:${reversePrompt}`;
assert.equal(payload().conjugationStats[reverseKey].errors,1);
$('change-mode').fire('click');
const previous=payload();await selectMode('conj-errors');await $('start').fire('click');await settle();
assert.equal($('normal-session').hidden,true);assert.equal($('error-session').hidden,false);
assert.match($('error-session').textContent,/2 variantes/);
const used=new Set();
for(let i=0;i<4;i++){
  const p=$('prompt').textContent;used.add(p);
  if(p==="j'apprendrai"){
    assert.equal($('quiz-tense').textContent,'Futur');assert.equal($('quiz-tense').hidden,false);
    $('answer').value='배울 거예요';
  }else{
    assert.equal(p,reversePrompt);assert.equal($('quiz-tense').hidden,true);
    $('answer').value=p==='배워요'?"j'apprends":"j'apprendrai";
  }
  $('answer-form').fire('submit');assert.match($('feedback').textContent,/Bonne réponse/);
  assert.equal(payload().quizOpen,false);assert.equal(payload().conjugationSessions['conj-errors'],undefined);
  $('next').fire('click');
}
assert.equal(used.size,2);
assert.equal($('quiz').hidden,true);assert.equal($('errors-empty').hidden,false);
assert.equal($('errors-empty-title').textContent,'Aucune conjugaison en erreur !');
assert.equal(payload().conjugationStats[reverseKey].errors,0);
assert.equal(payload().conjugationStats["2/3:l1:j'apprendrai"].errors,0);
assert.deepEqual(payload().conjugationSessions,previous.conjugationSessions);
assert.deepEqual(payload().sessions,previous.sessions);assert.deepEqual(payload().stats,previous.stats);
// Refresh does not resume a special error queue.
await import('./app.js?errorsReload');await settle();await settle();assert.equal($('setup').hidden,false);assert.equal($('quiz').hidden,true);
assert.equal(radios.find(r=>r.checked).value,'conj-errors');
await $('start').fire('click');await settle();assert.equal($('errors-empty').hidden,false);
console.log('OK : intégration simulée des conjugaisons erronées, correction, compteur restant, fin, rafraîchissement et sessions intactes.');

// A saved pre-v38 infinitive prompt is replaced safely, without deleting its counters.
const old=payload();old.mode='conj-tense';old.trainingGroup='conjugation';old.selectedTense=3;old.activeTab='training';old.quizOpen=true;
old.conjugationSessions['conj-tense:3']={...saved,current:{...saved.current,variant:'apprendre'},answer:'ancienne réponse',result:{correct:false,points:4}};
old.conjugationStats['2/3:l1:apprendre']={errors:4,streak:1};
storage.set([...storage.keys()][0],JSON.stringify(old));
await import('./app.js?oldForwardSession');await settle();await settle();
assert.equal($('prompt').textContent,"j'apprendrai");assert.equal($('answer').value,'');assert.equal($('feedback').hidden,true);
assert.deepEqual(payload().conjugationStats['2/3:l1:apprendre'],{errors:4,streak:1});
console.log('OK : remplacement d’une ancienne question à l’infinitif sans perte des compteurs sauvegardés.');

// A new snapshot excludes a word from every training pool, but not resources or saved stats.
const previousStats=payload();exclusions=[{classId:1,wordId:2}];
previousStats.stats={'2:l1:apprendre':{errors:2,streak:1},'5:l1:écouter':{errors:1,streak:0}};
previousStats.sessions={};previousStats.mode='l1';previousStats.quizOpen=false;previousStats.activeTab='dictionary';
storage.set([...storage.keys()][0],JSON.stringify(previousStats));
await import('./app.js?excluded');await settle();await settle();
await selectMode('l1');await $('start').fire('click');await settle();assert.equal($('prompt').textContent,'écouter');
$('answer').value='wrong';$('answer-form').fire('submit');assert.equal($('exclude-word').hidden,false);
$('exclusion-dialog').showModal=function(){this.open=true;};$('exclusion-dialog').close=function(){this.open=false;};
const beforeClick=payload();$('exclude-word').fire('click');assert.equal($('exclusion-dialog').open,true);assert.deepEqual(payload(),beforeClick);$('exclusion-close').fire('click');assert.equal($('exclusion-dialog').open,false);
$('change-mode').fire('click');await selectMode('conj-l1');await $('start').fire('click');await settle();assert.equal($('training-status').hidden,false);
assert.deepEqual(payload().stats['2:l1:apprendre'],{errors:2,streak:1});
assert.deepEqual(payload().conjugationStats,previousStats.conjugationStats);
tabs.find(t=>t.dataset.tab==='stats').fire('click');await settle();await settle();
assert.equal($('metric-total').textContent,2);
const wordRow=$('stats-list').children[0].children[0];assert.equal(wordRow.children[0].textContent,'écouter');assert.equal(wordRow.children[1].textContent,'듣다');assert.equal(wordRow.children[1].children[0].tag,'small');assert.equal(wordRow.children[1].children[0].textContent,'2 points');
assert.equal($('conjugation-stats-list').children[0].children[0].tag,'p');
exclusions=[];await import('./app.js?includedAgain');await settle();await settle();
assert.deepEqual(payload().stats['2:l1:apprendre'],{errors:2,streak:1});
console.log('Exclusions: resource retention, training filtering, beta dialog, preserved counters and statistics text placement: OK');
