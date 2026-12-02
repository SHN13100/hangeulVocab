import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const html=readFileSync(new URL('./index.html',import.meta.url),'utf8');
class Element {
  constructor(tag='div'){this.tag=tag;this.children=[];this.value='';this.hidden=false;this.checked=false;this.disabled=false;this.textContent='';this.dataset={};this.handlers={};this.classList={add(){}};}
  append(...children){this.children.push(...children);} replaceChildren(...children){this.children=children;if(this.tag==='select')this.value='';}
  addEventListener(event,fn){this.handlers[event]=fn;} focus(){} scrollIntoView(){} setAttribute(k,v){this[k]=v;} removeAttribute(k){delete this[k];} hasChildNodes(){return this.children.length>0;}
  fire(event){return this.handlers[event]?.({preventDefault(){},target:this});}
}
const elements=new Map([...html.matchAll(/\bid="([^"]+)"/g)].map(m=>[m[1],new Element(m[1]==='training-tense'?'select':'div')]));
const radios=[...html.matchAll(/name="mode" value="([^"]+)"/g)].map(m=>Object.assign(new Element('radio'),{value:m[1]}));
for(const radio of radios){
  let checked=false;
  Object.defineProperty(radio,'checked',{get:()=>checked,set:value=>{if(value)for(const other of radios)if(other!==radio)other.checked=false;checked=!!value;}});
}
radios[0].checked=true;
const tabs=['resources','dictionary','conjugation','revision','training','training-vocabulary','training-conjugation','stats'].map(tab=>Object.assign(new Element('button'),{dataset:{tab}}));
const $=id=>elements.get(id);const selectMode=value=>{radios.forEach(r=>r.checked=r.value===value);return radios.find(r=>r.checked).fire('change');};
Object.defineProperty(globalThis,'navigator',{configurable:true,value:{languages:['fr-FR']}});
globalThis.document={documentElement:{},getElementById:$,createElement:t=>new Element(t),createDocumentFragment:()=>new Element('fragment'),querySelector:q=>q.includes(':checked')?radios.find(r=>r.checked):radios.find(r=>q.includes(`value="${r.value}"`)),querySelectorAll:q=>q==='nav button'?tabs:q==='input[name=mode]'?radios:[]};
globalThis.location={pathname:'/kongbu/',search:'?class=1'};globalThis.confirm=()=>true;
const storage=new Map();globalThis.localStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)};
const vocabulary=[{id:2,l1:['apprendre'],l2:['배우다','익히다'],selfAssessment:{l1:true,l2:true}},{id:5,l1:['écouter'],l2:['듣다']}];
const conjugations={temps:[{id:1,nom:'Présent'},{id:3,nom:'Futur'},{id:4,nom:'Vide'}],conjugaisons:[{wordId:2,temps:[{tempsId:1,l1:["j'apprends"],l2:['배워요']},{tempsId:3,l1:["j'apprendrai"],l2:['배울 거예요']}]},{wordId:5,temps:[]}]};
for(const w of vocabulary){w.classId=1;w.conjugable=true;}for(const t of conjugations.temps)t.classId=1;
const classes=[{id:1,name:'Coréen',l1:{name:'Français',code:'fr',ignoreCase:true,ignoreAccents:true},l2:{name:'Coréen',code:'ko',ignoreCase:true,ignoreAccents:false},features:{vocabulary:true,conjugation:true,revision:true}}];
globalThis.fetch=async url=>({ok:true,json:async()=>url.includes('/locales/')?JSON.parse(readFileSync(new URL(url,import.meta.url),'utf8')):url.includes('classes')?classes:url.includes('vocabulary')?vocabulary:url.includes('exclusions')?[]:url.includes('revision')?{categories:[],fiches:[]}:conjugations});
const settle=()=>new Promise(r=>setImmediate(r));const payload=()=>JSON.parse(storage.get("kongbu-progress:v1:/kongbu/:class:1"));

const key='kongbu-progress:v1:/kongbu/:class:1';
const statsKey='2:l1:apprendre';
const secondKey='2:l2:배우다';
const base=()=>({version:3,classId:1,stats:{},mode:'l1',sessions:{},conjugationStats:{},conjugationSessions:{},activeTab:'training',trainingGroup:'vocabulary',quizOpen:true});
function seed(mode,lang,variant,next){
  const data=base();data.mode=mode;data.sessions[mode]={scheduler:{version:2,queue:[next],pending:[],baseCount:1,last:2,position:1},current:{id:2,lang,variant},answer:'',result:null,correctCount:0,wrongCount:0};storage.set(key,JSON.stringify(data));
}
let bootCount=0;async function boot(){await import('./app.js?assessment-'+(++bootCount));await settle();await settle();}
const click=id=>$(id).fire('click');
seed('l1','l1','apprendre',{id:5,lang:'l1'});await boot();
assert.equal($('answer-form').hidden,true);assert.equal($('reveal-answer').hidden,false);assert.equal($('self-assessment-revealed').hidden,true);assert.equal($('revealed-answer').textContent,'');
click('assessment-wrong');$('answer').value='fake';$('answer-form').fire('submit');assert.deepEqual(payload().stats,{});
click('reveal-answer');assert.equal($('revealed-answer').textContent,'배우다\n\n익히다');assert.equal($('next').hidden,true);assert.equal(payload().sessions.l1.revealed,true);assert.deepEqual(payload().stats,{});
await boot();assert.equal($('self-assessment-revealed').hidden,false);assert.deepEqual(payload().stats,{});
click('assessment-wrong');assert.deepEqual(payload().stats[statsKey],{errors:1,streak:0});assert.equal(payload().sessions.l1.wrongCount,1);assert.equal($('prompt').textContent,'écouter');assert.equal($('answer-form').hidden,false);assert.equal($('self-assessment-controls').hidden,true);
click('assessment-wrong');assert.equal(payload().sessions.l1.wrongCount,1);
$('answer').value='듣다';$('answer-form').fire('submit');assert.equal($('feedback').hidden,false);assert.equal($('next').hidden,false);assert.equal(payload().sessions.l1.correctCount,1);
// Reverse and mixed directions use the same manual flow and the exact variant key.
for(const mode of ['l2','mixed']){
  seed(mode,'l2','배우다',{id:5,lang:'l2'});await boot();assert.equal($('answer-form').hidden,true);click('reveal-answer');assert.equal($('revealed-answer').textContent,'apprendre');click('assessment-correct');assert.deepEqual(payload().stats[secondKey],{errors:0,streak:1});assert.equal(payload().sessions[mode].correctCount,1);assert.equal($('prompt').textContent,'듣다');assert.equal($('answer-form').hidden,false);
}
// Error review: two consecutive successes remove one error, then the mode ends.
const data=base();data.stats={[statsKey]:{errors:1,streak:0}};data.quizOpen=false;storage.set(key,JSON.stringify(data));await boot();selectMode('errors');await click('start');await settle();
assert.equal($('prompt').textContent,'apprendre');click('reveal-answer');click('assessment-correct');assert.deepEqual(payload().stats[statsKey],{errors:1,streak:1});assert.equal($('reveal-answer').hidden,false);click('reveal-answer');click('assessment-correct');assert.deepEqual(payload().stats[statsKey],{errors:0,streak:0});assert.equal($('errors-empty').hidden,false);
// Future per-direction configuration is understood by the engine already.
vocabulary[0].selfAssessment={l1:true,l2:false};seed('l2','l2','배우다',{id:5,lang:'l2'});await boot();assert.equal($('answer-form').hidden,false);
// Conjugations remain typed even if the underlying word has manual evaluation.
vocabulary[0].selfAssessment={l1:true,l2:true};storage.set(key,JSON.stringify({...base(),quizOpen:false}));await boot();selectMode('conj-l1');await click('start');await settle();assert.equal($('quiz-tense').hidden,false);assert.equal($('answer-form').hidden,false);assert.equal($('self-assessment-controls').hidden,true);
console.log('Self-assessment: both directions, mixed, error review, reload, exact scoring, normal and conjugation isolation: OK');
