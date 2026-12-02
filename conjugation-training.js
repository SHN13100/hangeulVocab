import {t} from './i18n.js';
import {normalize,variants,score,keyFor,shuffle,weighted,REVIEW_INTERVAL} from './engine.js';
export const CONJ_MODES = ['conj-l1','conj-tense','conj-l2','conj-errors'];
export const isConjugationMode = mode => CONJ_MODES.includes(mode);
export const directionFor = mode => mode === 'conj-l2' ? 'l2' : 'l1';
export const sessionKey = (mode,tenseId) => mode === 'conj-tense' ? `${mode}:${tenseId}` : mode;
// Group labels are presentation only: IDs and statistical keys remain unchanged.
export function tenseLabel(data,id){
  const group=data.tenseGroups?.find(g=>g.id===data.tenseGroupIds?.get(id));
  const name=data.tenseNames.get(id);
  return group?`${group.nom} — ${name}`:name;
}
// One stable question group per word and tense; shared between all and filtered L1 modes.
export function trainingPool(data,mode,tenseId=null) {
  return data.verbes.filter(verb=>!data.excludedWordIds?.has(verb.id)).flatMap(verb=>verb.temps.filter(t=>
    !data.excludedTenseIds?.has(t.tempsId) && (mode!=='conj-tense'||t.tempsId===tenseId)
  ).flatMap(t=>{
    const pairs=t.paired?t.l1.map((s,i)=>[s,t.l2[i]]).filter(row=>row.every(s=>typeof s==='string'&&s.trim())):null;
    const l1=pairs?pairs.map(r=>r[0]):t.l1, l2=pairs?pairs.map(r=>r[1]):t.l2;
    if(!l1?.length||!l2?.length)return [];
    return [{id:`${verb.id}/${t.tempsId}`,wordId:verb.id,tenseId:t.tempsId,tenseName:tenseLabel(data,t.tempsId),
      l1,l2,description:verb.description,...(pairs?{paired:true}:{})}];
  }));
}
export function trainingTenses(data){
  const available=new Set(trainingPool(data,'conj-l1').map(w=>w.tenseId));
  const choices=[...data.tenseNames].filter(([id])=>!data.excludedTenseIds?.has(id)).map(([id,nom])=>({id,nom,available:available.has(id),groupId:data.tenseGroupIds?.get(id)??null}));
  return [...(data.tenseGroups??[]).flatMap(g=>choices.filter(c=>c.groupId===g.id)),...choices.filter(c=>c.groupId===null)];
}
export function conjugationAnswers(pool,word,lang,variant){
  const prompt=normalize(variant,lang), target=lang==='l1'?'l2':'l1';
  return [...new Set(pool.filter(w=>lang==='l2'||w.tenseId===word.tenseId).flatMap(w=>{
    if(w.paired)return w[lang].flatMap((s,i)=>normalize(s,lang)===prompt?[w[target][i]]:[]);
    return w[lang].some(s=>normalize(s,lang)===prompt)?w[target]:[];
  }))];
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
    const pool=trainingPool(data,mode);
    return pool.flatMap(w=>variants(w,lang).map(variant=>({w,lang,variant,...score(stats,w.id,lang,variant)})))
      .filter(x=>x.errors>0).map(x=>({...x,answers:conjugationAnswers(pool,x.w,lang,x.variant)}));
  }).sort((a,b)=>b.errors-a.errors);
}

// Pronouns are independent forms, not interchangeable vocabulary variants.
// Rotate exact prompts without the six-question synonym spacing, keeping the
// original word/tense/direction/form statistical keys and weighted reviews.
export class PronounScheduler {
  constructor(words,lang,rng=Math.random){
    this.lang=lang;this.rng=rng;this.queue=[];this.last=null;this.baseCount=0;
    this.questions=new Map(words.flatMap(word=>variants(word,lang).map(variant=>{
      const q={word,lang,variant,kind:'base'};
      return [keyFor(word.id,lang,variant),q];
    })));
  }
  snapshot(){return {version:3,queue:[...this.queue],last:this.last,baseCount:this.baseCount};}
  restore(state,current){
    if(!state||![2,3].includes(state.version)||!Array.isArray(state.queue)||
       !Number.isInteger(state.baseCount)||state.baseCount<0||state.baseCount>REVIEW_INTERVAL)throw Error(t('error.queue'));
    this.baseCount=state.baseCount;
    if(state.version===2){
      // A v42 session used synonym spacing. Rebuild only the rotation, keeping
      // its displayed question, answer, counters and statistics in app.js.
      this.last=current?.lang===this.lang&&typeof current.variant==='string'?keyFor(current.id,current.lang,current.variant):null;
      if(!this.questions.has(this.last))this.last=null;
      this.queue=shuffle([...this.questions.keys()].filter(k=>k!==this.last),this.rng);
      return;
    }
    if(state.queue.some(k=>typeof k!=='string')||new Set(state.queue).size!==state.queue.length||
       !(state.last===null||typeof state.last==='string'))throw Error(t('error.queue'));
    this.queue=state.queue.filter(k=>this.questions.has(k));
    this.last=this.questions.has(state.last)?state.last:null;
  }
  next(stats){
    if(!this.questions.size)return null;
    if(!this.queue.length)this.queue=shuffle([...this.questions.keys()],this.rng);
    // If a content change left just the previously shown question in the queue,
    // start a fresh pass instead of repeating it when another prompt exists.
    if(this.queue.length===1&&this.queue[0]===this.last&&this.questions.size>1)
      this.queue=shuffle([...this.questions.keys()],this.rng);
    if(this.baseCount>=REVIEW_INTERVAL){
      const candidates=[...this.questions].filter(([k])=>k!==this.last&&!(this.queue.length===1&&this.queue[0]===k))
        .map(([key,q])=>({key,weight:score(stats,q.word.id,q.lang,q.variant).errors})).filter(x=>x.weight>0);
      if(candidates.length){
        this.last=weighted(candidates,this.rng).key;this.baseCount=0;
        return {...this.questions.get(this.last),kind:'review'};
      }
    }
    const i=this.queue.findIndex(k=>k!==this.last);
    this.last=this.queue.splice(i<0?0:i,1)[0];
    this.baseCount=Math.min(REVIEW_INTERVAL,this.baseCount+1);
    return this.questions.get(this.last);
  }
}

// Both directions use conjugated forms; keep separate queues for each direction.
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
