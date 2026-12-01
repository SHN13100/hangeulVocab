import {t} from './i18n.js';
import {normalize,variants,score,keyFor,shuffle} from './engine.js';
export const CONJ_MODES = ['conj-l1','conj-tense','conj-l2','conj-errors'];
export const isConjugationMode = mode => CONJ_MODES.includes(mode);
export const directionFor = mode => mode === 'conj-l2' ? 'l2' : 'l1';
export const sessionKey = (mode,tenseId) => mode === 'conj-tense' ? `${mode}:${tenseId}` : mode;
// One stable question group per word and tense; shared between all and filtered L1 modes.
export function trainingPool(data,mode,tenseId=null) {
  const reverse=mode==='conj-l2';
  return data.verbes.flatMap(verb=>verb.temps.filter(t=>
    (mode!=='conj-tense'||t.tempsId===tenseId) && t.l2?.length && (!reverse||t.l1?.length)
  ).map(t=>({
    id:`${verb.id}/${t.tempsId}`,wordId:verb.id,tenseId:t.tempsId,tenseName:data.tenseNames.get(t.tempsId),
    l1:reverse?t.l1:verb.infinitif.l1,l2:t.l2,description:verb.description
  })));
}
export function trainingTenses(data){
  const available=new Set(trainingPool(data,'conj-l1').map(w=>w.tenseId));
  return [...data.tenseNames].map(([id,nom])=>({id,nom,available:available.has(id)}));
}
export function conjugationAnswers(pool,word,lang,variant){
  const prompt=normalize(variant,lang), target=lang==='l1'?'l2':'l1';
  return [...new Set(pool.filter(w=>(lang==='l2'||w.tenseId===word.tenseId)&&w[lang].some(s=>normalize(s,lang)===prompt)).flatMap(w=>w[target]))];
}
// Do not drop stored counters when the conjugation file is unavailable or has changed.
export function validateConjugationStats(value={}) {
  if(!value||typeof value!=='object'||Array.isArray(value))throw Error(t('error.conjStats'));
  const result={};
  for(const [key,v] of Object.entries(value)){
    if(!/^\d+\/\d+:(l1|l2):.+$/su.test(key)||!v||!Number.isSafeInteger(v.errors)||v.errors<0||![0,1].includes(v.streak))throw Error(t('error.conjCounter'));
    result[key]={errors:v.errors,streak:v.streak};
  }
  return result;
}
export function conjugationErrorRows(data,stats){
  return ['conj-l1','conj-l2'].flatMap(mode=>{
    const lang=directionFor(mode);
    return trainingPool(data,mode).flatMap(w=>variants(w,lang).map(variant=>({w,lang,variant,...score(stats,w.id,lang,variant)})));
  }).filter(x=>x.errors>0).sort((a,b)=>b.errors-a.errors);
}

// Direction-specific pools: L1 prompts are infinitives, L2 prompts are conjugated forms.
export class ConjugationErrorScheduler {
  constructor(data,rng=Math.random){
    this.pools={l1:trainingPool(data,'conj-l1'),l2:trainingPool(data,'conj-l2')};
    this.rng=rng;this.queue=[];this.last=null;
  }
  candidates(stats){
    return ['l1','l2'].flatMap(lang=>this.pools[lang].flatMap(word=>variants(word,lang)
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
