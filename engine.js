export const normalize = (s, lang) => {
  const base = s.normalize('NFC').trim().toLowerCase().replace(/\s+/gu,' ').replace(/[’‘]/gu,"'");
  return lang === 'fr' ? base.normalize('NFD').replace(/\p{M}/gu,'').replace(/œ/gu,'oe').replace(/æ/gu,'ae') : base;
};
export const other = lang => lang === 'fr' ? 'ko' : 'fr';
export const REVIEW_INTERVAL = 6;
export const VARIANT_INTERVAL = 6;
export const variants = (word,lang) => [...new Set(word[lang].map(s=>s.normalize('NFC').trim()))];
export const keyFor = (id,lang,variant) => `${id}:${lang}:${variant.normalize('NFC').trim()}`;
export const score = (stats,id,lang,variant) => stats[keyFor(id,lang,variant)] ?? {errors:0,streak:0};
export function record(stats,id,lang,variant,correct){
  const old=score(stats,id,lang,variant); let {errors,streak}=old;
  if(!correct){errors=Math.min(Number.MAX_SAFE_INTEGER,errors+1);streak=0;}
  else if(++streak===2){errors=Math.max(0,errors-1);streak=0;}
  return {...stats,[keyFor(id,lang,variant)]:{errors,streak}};
}
export function migrateStats(data,words){
  if(!data || typeof data!=='object' || Array.isArray(data))throw Error('Progression invalide.');
  const out={};
  for(const w of words)for(const lang of ['fr','ko']){
    const list=variants(w,lang);
    for(const [i,variant] of list.entries()){
      const k=keyFor(w.id,lang,variant), legacy=`${w.id}:${lang}`;
      const source=Object.hasOwn(data,k)?k:i===0&&Object.hasOwn(data,legacy)?legacy:null;
      if(source===null)continue;
      const v=data[source];
      if(!v || !Number.isSafeInteger(v.errors)||v.errors<0||![0,1].includes(v.streak))throw Error('Compteur invalide.');
      out[k]={errors:v.errors,streak:v.streak};
    }
  }
  return out;
}
export function acceptable(words,word,lang,variant){
  const target=other(lang), prompt=normalize(variant,lang);
  return [...new Set(words.filter(w=>w[lang].some(s=>normalize(s,lang)===prompt)).flatMap(w=>w[target]))];
}
export function shuffle(items,rng=Math.random){const a=[...items];for(let i=a.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
export function weighted(items,rng=Math.random){const total=items.reduce((s,x)=>s+x.weight,0);let r=rng()*total;for(const x of items){r-=x.weight;if(r<0)return x;}return items.at(-1);}
export class Scheduler {
  constructor(words,mode,rng=Math.random){this.words=words;this.mode=mode;this.rng=rng;this.queue=[];this.pending=[];this.baseCount=0;this.last=null;this.position=0;}
  snapshot(){return {version:2,queue:this.queue.map(({word,lang})=>({id:word.id,lang})),pending:this.pending.map(({word,lang,remaining,due})=>({id:word.id,lang,remaining:[...remaining],due})),baseCount:this.baseCount,last:this.last,position:this.position};}
  restore(state){
    if(!state || !Array.isArray(state.queue) || !Number.isInteger(state.baseCount) || state.baseCount<0 || state.baseCount>REVIEW_INTERVAL)throw Error('File de révision invalide.');
    const byId=new Map(this.words.map(w=>[w.id,w]));
    const validLang=lang=>this.mode==='mixed'?['fr','ko'].includes(lang):lang===this.mode;
    if(state.queue.some(q=>!q || !validLang(q.lang)))throw Error('Sens de révision invalide.');
    this.queue=state.queue.filter(q=>byId.has(q.id)).map(q=>({word:byId.get(q.id),lang:q.lang}));
    this.baseCount=state.baseCount;this.last=byId.has(state.last)?state.last:null;
    this.position=0;this.pending=[];
    if(state.version===2){
      if(!Number.isSafeInteger(state.position)||state.position<0||!Array.isArray(state.pending))throw Error('Rotation invalide.');
      this.position=state.position;
      const seen=new Set();
      for(const p of state.pending){
        if(!p||!validLang(p.lang)||!Array.isArray(p.remaining)||!p.remaining.every(v=>typeof v==='string')||!Number.isSafeInteger(p.due)||p.due<0)throw Error('Variante invalide.');
        const word=byId.get(p.id);if(!word)continue;
        const group=`${p.id}:${p.lang}`;if(seen.has(group))throw Error('Rotation dupliquée.');seen.add(group);
        const remaining=[...new Set(p.remaining)].filter(v=>variants(word,p.lang).includes(v));
        if(remaining.length)this.pending.push({word,lang:p.lang,remaining,due:p.due});
      }
    }else if(state.version!==undefined)throw Error('Version de rotation inconnue.');
  }
  // Reprise d'une ancienne sauvegarde : la question affichait toujours la première variante.
  adoptLegacyCurrent(word,lang,variant){
    const remaining=shuffle(variants(word,lang).filter(v=>v!==variant),this.rng);
    if(remaining.length)this.pending.push({word,lang,remaining,due:this.position+VARIANT_INTERVAL+1});
  }
  refill(){
    const shuffled=shuffle(this.words,this.rng), firstLang=this.rng()<.5?'fr':'ko';
    this.queue=shuffled.map((word,i)=>({word,lang:this.mode==='mixed'?(i%2===0?firstLang:other(firstLang)):this.mode}));
    if(this.mode==='mixed')this.queue=shuffle(this.queue,this.rng);
  }
  blocked(q){return this.pending.some(p=>p.word.id===q.word.id&&p.lang===q.lang);}
  takeVariant(p){
    const variant=p.remaining.shift();
    if(p.remaining.length)p.due=this.position+VARIANT_INTERVAL+1;
    else this.pending.splice(this.pending.indexOf(p),1);
    return {word:p.word,lang:p.lang,variant,kind:'variant'};
  }
  next(stats){
    this.position++;
    const directions=this.mode==='mixed'?['fr','ko']:[this.mode];
    let next;
    const due=this.pending.filter(p=>p.due<=this.position).sort((a,b)=>a.due-b.due)[0];
    if(due)next=this.takeVariant(due);
    // Les variantes arrivées à échéance sont prioritaires. Une révision pondérée
    // reportée reste due jusqu'à la prochaine place disponible.
    if(!next&&this.baseCount>=REVIEW_INTERVAL){
      const candidates=this.words.flatMap(word=>directions.flatMap(lang=>variants(word,lang).map(variant=>({word,lang,variant,weight:score(stats,word.id,lang,variant).errors})))).filter(x=>x.weight>0&&x.word.id!==this.last);
      if(candidates.length){next={...weighted(candidates,this.rng),kind:'review'};this.baseCount=0;}
    }
    if(!next){
      if(!this.queue.length)this.refill();
      let i=this.queue.findIndex(q=>!this.blocked(q)&&q.word.id!==this.last);
      if(i<0)i=this.queue.findIndex(q=>!this.blocked(q));
      if(i>=0){
        const {word,lang}=this.queue.splice(i,1)[0];
        const [variant,...remaining]=shuffle(variants(word,lang),this.rng);
        if(remaining.length)this.pending.push({word,lang,remaining,due:this.position+VARIANT_INTERVAL+1});
        next={word,lang,variant,kind:'base'};
      }else{
        // Petit dictionnaire ou fin de paquet : garder les six questions de délai
        // en utilisant un mot de remplissage sans consommer une variante en attente.
        const fillers=this.words.flatMap(word=>directions.flatMap(lang=>variants(word,lang).filter(variant=>!this.pending.some(p=>p.word.id===word.id&&p.lang===lang&&p.remaining.includes(variant))).map(variant=>({word,lang,variant,kind:'filler'}))));
        const options=fillers.filter(q=>q.word.id!==this.last);
        const pool=options.length?options:fillers;
        next=pool[Math.floor(this.rng()*pool.length)];
      }
    }
    if(next.kind!=='review')this.baseCount=Math.min(REVIEW_INTERVAL,this.baseCount+1);
    this.last=next.word.id;return next;
  }
}

// Le mode erreurs utilise les mêmes clés et compteurs que les trois autres modes.
export function errorCandidates(words,stats){
  return words.flatMap(word=>['fr','ko'].flatMap(lang=>variants(word,lang)
    .filter(variant=>score(stats,word.id,lang,variant).errors>0)
    .map(variant=>({word,lang,variant,kind:'error'}))));
}
// Un passage aléatoire sur toutes les variantes encore en erreur, sans pondération
// supplémentaire. Aucune file d'attente ni statistique propre n'est sauvegardée.
export class ErrorScheduler {
  constructor(words,rng=Math.random){this.words=words;this.rng=rng;this.queue=[];this.last=null;}
  next(stats){
    const active=errorCandidates(this.words,stats);
    const key=q=>keyFor(q.word.id,q.lang,q.variant);
    const available=new Map(active.map(q=>[key(q),q]));
    this.queue=this.queue.filter(q=>available.has(key(q)));
    if(!this.queue.length)this.queue=shuffle(active,this.rng);
    if(!this.queue.length)return null;
    // Éviter la répétition immédiate si un autre choix du passage existe.
    let i=this.queue.findIndex(q=>key(q)!==this.last);
    if(i<0)i=0;
    const next=this.queue.splice(i,1)[0];
    this.last=key(next);
    return next;
  }
}
