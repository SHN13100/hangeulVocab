const REVIEW_INTERVAL = 6;
export const normalize = (s, lang) => {
  const base = s.normalize('NFC').trim().toLowerCase().replace(/\s+/gu,' ').replace(/[’‘]/gu,"'");
  return lang === 'fr' ? base.normalize('NFD').replace(/\p{M}/gu,'').replace(/œ/gu,'oe').replace(/æ/gu,'ae') : base;
};
export const other = lang => lang === 'fr' ? 'ko' : 'fr';
export const keyFor = (id,lang) => `${id}:${lang}`;
export const score = (stats,id,lang) => stats[keyFor(id,lang)] ?? {errors:0,streak:0};
export function record(stats,id,lang,correct){
  const old=score(stats,id,lang); let {errors,streak}=old;
  if(!correct){errors=Math.min(Number.MAX_SAFE_INTEGER,errors+1);streak=0;}
  else if(++streak===2){errors=Math.max(0,errors-1);streak=0;}
  return {...stats,[keyFor(id,lang)]:{errors,streak}};
}
export function shuffle(items,rng=Math.random){const a=[...items];for(let i=a.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
export function weighted(items,rng=Math.random){const total=items.reduce((s,x)=>s+x.weight,0);let r=rng()*total;for(const x of items){r-=x.weight;if(r<0)return x;}return items.at(-1);}
export class Scheduler {
  constructor(words,mode,rng=Math.random){this.words=words;this.mode=mode;this.rng=rng;this.queue=[];this.baseCount=0;this.last=null;}
  snapshot(){
    return {
      queue:this.queue.map(({word,lang})=>({id:word.id,lang})),
      baseCount:this.baseCount,
      last:this.last
    };
  }
  restore(state){
    if(!state || !Array.isArray(state.queue) || !Number.isInteger(state.baseCount) || state.baseCount<0 || state.baseCount>REVIEW_INTERVAL)throw Error('File de révision invalide.');
    const byId=new Map(this.words.map(w=>[w.id,w]));
    const validLang=lang=>this.mode==='mixed'?['fr','ko'].includes(lang):lang===this.mode;
    if(state.queue.some(q=>!q || !validLang(q.lang)))throw Error('Sens de révision invalide.');
    this.queue=state.queue.filter(q=>byId.has(q.id)).map(q=>({word:byId.get(q.id),lang:q.lang}));
    this.baseCount=state.baseCount;
    this.last=byId.has(state.last)?state.last:null;
  }
  next(stats){
    const directions=this.mode==='mixed'?['fr','ko']:[this.mode];
    let next;
    if(this.baseCount>=REVIEW_INTERVAL){
      this.baseCount=0;
      const candidates=this.words.flatMap(word=>directions.map(lang=>({word,lang,weight:score(stats,word.id,lang).errors}))).filter(x=>x.weight>0 && x.word.id!==this.last && !(this.queue.length===1 && x.word.id===this.queue[0].word.id));
      if(candidates.length)next=weighted(candidates,this.rng);
    }
    if(!next){
      if(!this.queue.length){
        const shuffled=shuffle(this.words,this.rng);
        const firstLang=this.rng()<.5?'fr':'ko';
        this.queue=shuffled.map((word,i)=>({word,lang:this.mode==='mixed'?(i%2===0?firstLang:other(firstLang)):this.mode}));
        if(this.mode==='mixed')this.queue=shuffle(this.queue,this.rng);
      }
      if(this.queue.length>1 && this.queue[0].word.id===this.last){const i=this.queue.findIndex(x=>x.word.id!==this.last);[this.queue[0],this.queue[i]]=[this.queue[i],this.queue[0]];}
      next=this.queue.shift();this.baseCount++;
    }
    this.last=next.word.id;return next;
  }
}
