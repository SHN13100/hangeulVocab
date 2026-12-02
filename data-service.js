import {CACHE_HEADER} from './app-config.js';
import {t} from './i18n.js';
import {currentClass} from './class-context.js';
import {validateClasses as checkClasses,validateSnapshot,fetchSnapshot,SNAPSHOT_PATH} from './data-snapshot.js';
export const validateClasses=data=>checkClasses(data,t);
let snapshot=null;
let cachedData=false;
export const usingCachedData=()=>cachedData;
export async function loadClasses(){
  cachedData=false;
  // A controlled page gets one snapshot from the worker. On the first visit,
  // read and validate all five files directly.
  let data;
  if(globalThis.navigator?.serviceWorker?.controller){
    const response=await fetch(SNAPSHOT_PATH,{cache:'no-store'});
    if(response.ok){data=validateSnapshot(await response.json(),t);cachedData=response.headers.get(CACHE_HEADER)==='fallback';}
    else throw Error(t('pwa.dataUnavailable'));
  }
  snapshot=data??await fetchSnapshot(fetch,'./',t);
  return snapshot.classes;
}
function activeData(){if(!snapshot)throw Error(t('pwa.dataUnavailable'));return snapshot;}
export async function loadVocabulary(){return activeData().vocabulary.filter(w=>w.classId===currentClass().id);}
export async function loadClassConjugations(){
  const {vocabulary,conjugations:data}=activeData(),id=currentClass().id;
  const ids=new Set(vocabulary.filter(w=>w.classId===id).map(w=>w.id));
  return {...data,groups:(data.groups??[]).filter(g=>g.classId===id),temps:data.temps.filter(t=>t.classId===id),conjugaisons:data.conjugaisons.filter(g=>ids.has(g.wordId))};
}
export async function loadClassRevision(){const data=activeData().revision,id=currentClass().id;return {...data,categories:data.categories.filter(c=>c.classId===id),fiches:data.fiches.filter(f=>f.classId===id)};}

export async function loadExclusions(){return activeData().exclusions.filter(e=>e.classId===currentClass().id);}
