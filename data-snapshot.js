// A snapshot is one validated, immutable-by-convention set of all course data.
// This module has no DOM, locale, active class or persistence dependency.
export const DATA_NAMES = Object.freeze(['classes','vocabulary','conjugations','revision','exclusions']);
export const SNAPSHOT_PATH = './data/__kongbu_snapshot__.json';
const idOK = id => Number.isSafeInteger(id) && id > 0;
const textOK = s => typeof s === 'string' && !!s.trim();
const objectOK = o => !!o && typeof o === 'object' && !Array.isArray(o);
const sides = ['l1','l2'];
const features = ['vocabulary','conjugation','revision'];
const exampleOK = e => e === undefined || (objectOK(e) && sides.every(s => e[s] === undefined || typeof e[s] === 'string'));
const descriptionOK = e => e.description === undefined || typeof e.description === 'string';
const fallback = (key,params={}) => `${key} ${JSON.stringify(params)}`;
function index(items,label,t){
  if(!Array.isArray(items))throw Error(t('error.expectedArray',{label}));
  const map=new Map();
  for(const item of items){if(!objectOK(item)||!idOK(item.id)||map.has(item.id))throw Error(t('error.duplicateId',{label}));map.set(item.id,item);}
  return map;
}
export function validateClasses(data,t=fallback){
  index(data,t('data.classes'),t);
  for(const c of data){
    if(!textOK(c.name)||!descriptionOK(c)||(c.archived!==undefined&&typeof c.archived!=='boolean'))throw Error(t('error.className',{id:c.id}));
    if(c.conjugationByPronoun!==undefined&&typeof c.conjugationByPronoun!=='boolean')throw Error(t('error.pronounSetting'));
    for(const side of sides){
      const p=c[side];
      if(!objectOK(p)||!textOK(p.name)||typeof p.ignoreCase!=='boolean'||typeof p.ignoreAccents!=='boolean')throw Error(t('error.classSide',{id:c.id,side}));
      if(p.code!==undefined){try{if(typeof p.code!=='string'||Intl.getCanonicalLocales(p.code).length!==1)throw Error();}catch{throw Error(t('error.classCode',{id:c.id}));}}
    }
    if(!objectOK(c.features)||!features.every(f=>typeof c.features[f]==='boolean')||!features.some(f=>c.features[f]))throw Error(t('error.classFeatures',{id:c.id}));
  }
  return data;
}
export function validateSnapshot(data,t=fallback){
  if(!objectOK(data))throw Error(t('pwa.dataInvalid'));
  const classes=new Map(validateClasses(data.classes,t).map(c=>[c.id,c]));
  function owned(items,label){const map=index(items,label,t);for(const item of map.values())if(!classes.has(item.classId))throw Error(t('error.unknownClass',{label,id:item.id}));return map;}
  const words=owned(data.vocabulary,t('nav.vocabulary'));
  for(const w of words.values()){
    if(!sides.every(s=>Array.isArray(w[s])&&w[s].length&&w[s].every(textOK)))throw Error(t('error.invalidWord'));
    if(!descriptionOK(w))throw Error(t('error.wordDescription',{id:w.id}));
    if(typeof w.conjugable!=='boolean')throw Error(t('error.wordConjugable',{id:w.id}));
    if(w.selfAssessment!==undefined&&(!objectOK(w.selfAssessment)||Object.keys(w.selfAssessment).length!==2||!sides.every(s=>typeof w.selfAssessment[s]==='boolean')))throw Error(t('error.wordSelfAssessment',{id:w.id}));
    if(!exampleOK(w.exemple))throw Error(t('error.wordExample',{id:w.id}));
  }
  const exclusions=data.exclusions;
  if(!Array.isArray(exclusions))throw Error(t('error.exclusions'));
  const excluded=new Set();
  for(const entry of exclusions){
    if(!objectOK(entry)||!idOK(entry.wordId)||!idOK(entry.classId)||words.get(entry.wordId)?.classId!==entry.classId||excluded.has(entry.wordId))throw Error(t('error.exclusions'));
    excluded.add(entry.wordId);
  }
  const c=data.conjugations;
  if(!objectOK(c)||!Array.isArray(c.conjugaisons))throw Error(t('error.conjFormat'));
  const groups=owned(c.groups===undefined?[]:c.groups,t('data.tenseGroups'));
  for(const g of groups.values())if(!textOK(g.nom))throw Error(t('error.tenseGroup'));
  const tenses=owned(c.temps,t('data.tenses'));
  for(const tense of tenses.values())if(tense.groupId!=null&&(!idOK(tense.groupId)||groups.get(tense.groupId)?.classId!==tense.classId))throw Error(t('error.tenseGroupRef',{id:tense.id}));
  for(const tense of tenses.values())if(!textOK(tense.nom)||(Object.hasOwn(tense,'trainingExcluded')&&typeof tense.trainingExcluded!=='boolean'))throw Error(t('error.tense',{id:tense.id}));
  const seen=new Set();
  for(const g of c.conjugaisons){
    const word=words.get(g?.wordId);
    if(!word||seen.has(g.wordId)||!Array.isArray(g.temps))throw Error(t('error.conjWord'));
    seen.add(g.wordId);const ts=new Set();
    for(const tense of g.temps){
      if(!objectOK(tense)||tenses.get(tense.tempsId)?.classId!==word.classId||ts.has(tense.tempsId))throw Error(t('error.conjTense'));
      if(!sides.every(s=>tense[s]===undefined||(Array.isArray(tense[s])&&tense[s].every(v=>typeof v==='string')))||!exampleOK(tense.exemple))throw Error(t('error.conjEntry',{id:g.wordId}));
      if(classes.get(word.classId).conjugationByPronoun===true&&(!Array.isArray(tense.l1)||!Array.isArray(tense.l2)||tense.l1.length!==tense.l2.length))throw Error(t('error.pronounPairs'));
      ts.add(tense.tempsId);
    }
  }
  const r=data.revision;
  if(!objectOK(r))throw Error(t('error.revisionFormat'));
  const categories=owned(r.categories,t('data.categories'));
  for(const cat of categories.values())if(!textOK(cat.nom))throw Error(t('error.invalidCategory'));
  for(const f of owned(r.fiches,t('nav.revision')).values()){
    if(!textOK(f.titre)||!textOK(f.content)||!descriptionOK(f))throw Error(t('error.sheet',{id:f.id}));
    if(f.categoryId!=null&&categories.get(f.categoryId)?.classId!==f.classId)throw Error(t('error.sheetCategory'));
  }
  return data;
}
export async function fetchSnapshot(fetcher=fetch,base='./',t=fallback){
  // One bounded attempt; no polling. Never publish an incomplete result.
  const abort=new AbortController();
  const timer=setTimeout(()=>abort.abort(),8000);
  try{
    const pairs=await Promise.all(DATA_NAMES.map(async name=>{
      const r=await fetcher(`${base}data/${name}.json`,{cache:'no-store',signal:abort.signal});
      if(!r.ok)throw Error(`${name}.json: HTTP ${r.status}`);
      return [name,await r.json()];
    }));
    return validateSnapshot(Object.fromEntries(pairs),t);
  }finally{clearTimeout(timer);abort.abort();}
}
