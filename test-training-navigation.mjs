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
globalThis.document={getElementById:$,createElement:t=>new Element(t),createDocumentFragment:()=>new Element('fragment'),querySelector:q=>q.includes(':checked')?radios.find(r=>r.checked):radios.find(r=>q.includes(`value="${r.value}"`)),querySelectorAll:q=>q==='nav button'?tabs:radios};
globalThis.location={pathname:'/hangeul/'};globalThis.confirm=()=>true;
const storage=new Map();globalThis.localStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)};
const vocabulary=[{id:2,fr:['apprendre'],ko:['배우다']},{id:5,fr:['écouter'],ko:['듣다']}];
const conjugations={temps:[{id:1,nom:'Présent'},{id:3,nom:'Futur'},{id:4,nom:'Vide'}],conjugaisons:[{wordId:2,temps:[{tempsId:1,fr:["j'apprends"],ko:['배워요']},{tempsId:3,fr:["j'apprendrai"],ko:['배울 거예요']}]},{wordId:5,temps:[]}]};
globalThis.fetch=async url=>({ok:true,json:async()=>url.includes('vocabulary')?vocabulary:conjugations});
const settle=()=>new Promise(r=>setImmediate(r));const payload=()=>JSON.parse([...storage.values()][0]);

const click=tab=>tabs.find(t=>t.dataset.tab===tab).fire('click');
await import('./app.js?submenu');await settle();await settle();
assert.equal($('training-navigation').hidden,true);
click('training');assert.equal($('training-navigation').hidden,false);assert.equal($('resource-navigation').hidden,true);
assert.equal($('training-vocabulary-modes').hidden,false);assert.equal($('training-conjugation-modes').hidden,true);
await $('start').fire('click');await settle();$('answer').value='wrong';$('answer-form').fire('submit');
const previous=payload();const prompt=$('prompt').textContent;const feedback=$('feedback').textContent;
click('training-conjugation');assert.equal($('training-conjugation-modes').hidden,false);assert.equal($('training-vocabulary-modes').hidden,true);assert.equal($('setup').hidden,false);assert.equal(radios.find(r=>r.checked).value,'conj-fr');
assert.equal(payload().quizOpen,false);assert.deepEqual(payload().sessions,previous.sessions);assert.deepEqual(payload().stats,previous.stats);
await import('./app.js?submenu-reload');await settle();await settle();assert.equal($('training-conjugation-modes').hidden,false);assert.equal($('training-navigation').hidden,false);
await $('start').fire('click');await settle();assert.equal($('quiz').hidden,false);assert.equal($('quiz-tense').hidden,false);
click('training-vocabulary');assert.equal(radios.find(r=>r.checked).value,'fr');await $('start').fire('click');await settle();assert.equal($('prompt').textContent,prompt);assert.equal($('feedback').textContent,feedback);assert.deepEqual(payload().stats,previous.stats);
click('resources');assert.equal($('training-navigation').hidden,true);assert.equal($('resource-navigation').hidden,false);
click('training');assert.equal($('quiz').hidden,false);assert.equal($('training-navigation').hidden,false);assert.equal($('feedback').textContent,feedback);
click('stats');assert.equal($('training-navigation').hidden,true);assert.equal($('resource-navigation').hidden,true);
console.log('OK: navigation, sauvegarde des corrections, rechargement du sous-menu, reprise des sessions, changement de famille.');
