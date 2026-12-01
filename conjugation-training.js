import {normalize,variants,score,keyFor,shuffle} from './engine.js';
export const CONJ_MODES = ['conj-fr','conj-tense','conj-ko','conj-errors'];
export const isConjugationMode = mode => CONJ_MODES.includes(mode);
export const directionFor = mode => mode === 'conj-ko' ? 'ko' : 'fr';
export const sessionKey = (mode,tenseId) => mode === 'conj-tense' ? `${mode}:${tenseId}` : mode;
// One stable question group per word and tense; shared between all and filtered FR modes.
export function trainingPool(data,mode,tenseId=null) {
  const reverse=mode==='conj-ko';
  return data.verbes.flatMap(verb=>verb.temps.filter(t=>
    (mode!=='conj-tense'||t.tempsId===tenseId) && t.ko?.length && (!reverse||t.fr?.length)
  ).map(t=>({
    id:`${verb.id}/${t.tempsId}`,wordId:verb.id,tenseId:t.tempsId,tenseName:data.tenseNames.get(t.tempsId),
    fr:reverse?t.fr:verb.infinitif.fr,ko:t.ko,description:verb.description
  })));
}
export function trainingTenses(data){
  const available=new Set(trainingPool(data,'conj-fr').map(w=>w.tenseId));
  return [...data.tenseNames].map(([id,nom])=>({id,nom,available:available.has(id)}));
}
export function conjugationAnswers(pool,word,lang,variant){
  const prompt=normalize(variant,lang), target=lang==='fr'?'ko':'fr';
  return [...new Set(pool.filter(w=>(lang==='ko'||w.tenseId===word.tenseId)&&w[lang].some(s=>normalize(s,lang)===prompt)).flatMap(w=>w[target]))];
}
// Do not drop stored counters when the conjugation file is unavailable or has changed.
export function validateConjugationStats(value={}) {
  if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Statistiques de conjugaison invalides.');
  const result={};
  for(const [key,v] of Object.entries(value)){
    if(!/^\d+\/\d+:(fr|ko):.+$/su.test(key)||!v||!Number.isSafeInteger(v.errors)||v.errors<0||![0,1].includes(v.streak))throw Error('Compteur de conjugaison invalide.');
    result[key]={errors:v.errors,streak:v.streak};
  }
  return result;
}
export function conjugationErrorRows(data,stats){
  return ['conj-fr','conj-ko'].flatMap(mode=>{
    const lang=directionFor(mode);
    return trainingPool(data,mode).flatMap(w=>variants(w,lang).map(variant=>({w,lang,variant,...score(stats,w.id,lang,variant)})));
  }).filter(x=>x.errors>0).sort((a,b)=>b.errors-a.errors);
}

// Direction-specific pools: FR prompts are infinitives, KO prompts are conjugated forms.
export class ConjugationErrorScheduler {
  constructor(data,rng=Math.random){
    this.pools={fr:trainingPool(data,'conj-fr'),ko:trainingPool(data,'conj-ko')};
    this.rng=rng;this.queue=[];this.last=null;
  }
  candidates(stats){
    return ['fr','ko'].flatMap(lang=>this.pools[lang].flatMap(word=>variants(word,lang)
      .filter(variant=>score(stats,word.id,lang,variant).errors>0)
      .map(variant=>({word,lang,variant,kind:'error'}))));
  }
  next(stats){
    const active=this.candidates(stats);
    const key=q=>keyFor(q.word.id,q.lang,q.variant);
    const available=new Map(active.map(q=>[key(q),q]));
    this.queue=this.queue.filter(q=>available.has(key(q)));
    if(!this.queue.length)this.queue=shuffle(active,this.rng);
    if(!this.queue.length)return null;
    let i=this.queue.findIndex(q=>key(q)!==this.last);
    if(i<0)i=0;
    const next=this.queue.splice(i,1)[0];this.last=key(next);return next;
  }
  answers({word,lang,variant}){
    // Use all valid answers in the original direction, not just erroneous entries.
    return conjugationAnswers(this.pools[lang],word,lang,variant);
  }
}
