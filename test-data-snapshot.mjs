import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {configureLocale} from './i18n.js';
import {loadClasses,loadVocabulary,loadClassConjugations,loadClassRevision,usingCachedData} from './data-service.js';
import {setClass} from './class-context.js';
import {SNAPSHOT_PATH,DATA_NAMES,validateSnapshot} from './data-snapshot.js';
configureLocale('fr',JSON.parse(readFileSync(new URL('./locales/fr.json',import.meta.url))));
const policy=name=>({name,ignoreCase:true,ignoreAccents:false});
const dataset={classes:[{id:1,name:'Test',l1:policy('Toto'),l2:policy('Tata'),features:{vocabulary:true,conjugation:true,revision:true}}],vocabulary:[{id:1,classId:1,conjugable:true,l1:['A'],l2:['B']}],conjugations:{temps:[{id:1,classId:1,nom:'Present'}],conjugaisons:[{wordId:1,temps:[{tempsId:1,l1:['a'],l2:['b']}]}]},revision:{categories:[],fiches:[{id:1,classId:1,titre:'T',content:'<p>Text</p>'}]}};
Object.defineProperty(globalThis,'navigator',{configurable:true,value:{serviceWorker:{controller:{}}}});
let requests=[];let status=200;let fallback=true;
globalThis.fetch=async path=>{requests.push(path);if(path===SNAPSHOT_PATH)return status===200?new Response(JSON.stringify(dataset),{headers:{'X-Kongbu-Cache':fallback?'fallback':'fresh'}}):new Response('Error',{status});return Response.json(dataset[path.split('/').pop().split('.')[0]]);};
const classes=await loadClasses();setClass(classes[0]);assert.equal(usingCachedData(),true);assert.deepEqual(requests,[SNAPSHOT_PATH]);
// No new fetch for any resource, even if server changes while user is studying.
dataset.vocabulary[0].l1[0]='Changed';assert.equal((await loadVocabulary())[0].l1[0],'A');assert.equal((await loadClassConjugations()).temps.length,1);assert.equal((await loadClassRevision()).fiches.length,1);assert.deepEqual(requests,[SNAPSHOT_PATH]);
fallback=false;await loadClasses();assert.equal(usingCachedData(),false);assert.equal((await loadVocabulary())[0].l1[0],'Changed');
requests=[];status=503;await assert.rejects(loadClasses);assert.deepEqual(requests,[SNAPSHOT_PATH]);
// A controlled page must use its snapshot, including on failure.
requests=[];status=404;await assert.rejects(loadClasses);assert.deepEqual(requests,[SNAPSHOT_PATH]);
// An uncontrolled first visit retrieves all four files together.
requests=[];navigator.serviceWorker.controller=null;await loadClasses();assert.deepEqual(requests,DATA_NAMES.map(n=>`./data/${n}.json`));
console.log('Data service: complete immutable page snapshot, cache status, fresh reload, 503/404 safety and first visit: OK');

for(const config of [{l1:true,l2:true},{l1:false,l2:true},{l1:false,l2:false}]){dataset.vocabulary[0].selfAssessment=config;assert.equal(validateSnapshot(dataset),dataset);}
for(const config of [true,null,{}, {l1:true},{l1:true,l2:1},{l1:true,l2:false,extra:true}]){dataset.vocabulary[0].selfAssessment=config;assert.throws(()=>validateSnapshot(dataset),/error.wordSelfAssessment/);}
delete dataset.vocabulary[0].selfAssessment;assert.equal(validateSnapshot(dataset),dataset);
console.log('Optional directional self-assessment validation: OK');
