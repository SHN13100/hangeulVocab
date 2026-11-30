import {normalize,other,keyFor,score,record,Scheduler} from './engine.js';
const $=id=>document.getElementById(id);
const STORAGE='hangeul-revision:v1:'+location.pathname.replace(/(?:index\.html)?$/,'');
let words=[],stats={},mode='fr',scheduler,current,answered=false,correctCount=0,wrongCount=0;
let sessions={},result=null,activeTab='dictionary',resumeQuiz=false;
const MODES=['fr','ko','mixed'];
const TABS=['dictionary','training','stats'];
const PAGE_SIZE = 10;
let dictionaryPage = 1;
let dictionaryResults = [];
function notice(message){$('status').textContent=message;$('status').hidden=false;}
function validStats(data){
  if(!data || typeof data!=='object' || Array.isArray(data))throw new Error('Progression invalide.');
  const out={};for(const w of words)for(const lang of ['fr','ko']){const k=keyFor(w.id,lang);if(!Object.hasOwn(data,k))continue;const v=data[k];if(!v || !Number.isSafeInteger(v.errors)||v.errors<0||![0,1].includes(v.streak))throw new Error('Compteur invalide.');out[k]={errors:v.errors,streak:v.streak};}return out;
}
function snapshotSession(){
  if(!scheduler||!current)return;
  sessions[mode]={
    scheduler:scheduler.snapshot(),
    current:{id:current.word.id,lang:current.lang},
    answer:$('answer').value,
    result,
    correctCount,wrongCount
  };
}
function payload(){
  snapshotSession();
  return {version:1,stats,mode,sessions,activeTab,quizOpen:!!(scheduler&&current)};
}
function persist(){try{localStorage.setItem(STORAGE,JSON.stringify(payload()));}catch{notice('Sauvegarde locale indisponible. Exporte ta progression avant de fermer cette page.');}}
function loadProgress(data){
  if(data.version!==1)throw Error('Version de sauvegarde inconnue.');
  const parsed=validStats(data.stats);
  stats=parsed;
  mode=MODES.includes(data.mode)?data.mode:'fr';
  sessions={};
  for(const m of MODES){
    const saved=data.sessions?.[m];
    if(!saved)continue;
    try{
      const test=new Scheduler(words,m);test.restore(saved.scheduler);
      if(!saved.current || !Number.isSafeInteger(saved.current.id) || !(m==='mixed'?['fr','ko'].includes(saved.current.lang):saved.current.lang===m))throw Error();
      if(![saved.correctCount,saved.wrongCount].every(n=>Number.isSafeInteger(n)&&n>=0))throw Error();
      if(typeof saved.answer!=='string')throw Error();
      if(saved.result!==null && (!saved.result || typeof saved.result.correct!=='boolean' || !Number.isSafeInteger(saved.result.points) || saved.result.points<0))throw Error();
      sessions[m]=saved;
    }catch{notice('Une session de révision invalide a été ignorée. Les points d’erreur sont conservés.');}
  }
  activeTab=TABS.includes(data.activeTab)?data.activeTab:'dictionary';
  resumeQuiz=data.quizOpen===true && !!sessions[mode];
}
function restore(){try{const raw=localStorage.getItem(STORAGE);if(raw)loadProgress(JSON.parse(raw));}catch{notice('La sauvegarde locale n’a pas pu être lue.');}}
function node(tag,text,cls){const n=document.createElement(tag);n.textContent=text;if(cls)n.className=cls;return n;}
function show(tab){activeTab=tab;for(const id of ['dictionary','training','stats'])$(id).hidden=id!==tab;document.querySelectorAll('nav button').forEach(b=>{if(b.dataset.tab===tab)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});if(tab==='stats')renderStats();persist();}
function search(){
  const query = $('search').value;
  const terms = {fr: normalize(query, 'fr'), ko: normalize(query, 'ko')};
  dictionaryResults = words.filter(w => ['fr', 'ko'].some(lang =>
    w[lang].some(t => normalize(t, lang).includes(terms[lang]))
  ));
  dictionaryPage = 1;
  renderDictionary();
}
function renderDictionary(){
  const total = dictionaryResults.length;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  dictionaryPage = Math.max(1, Math.min(dictionaryPage, pageCount));
  const start = (dictionaryPage - 1) * PAGE_SIZE;
  const end = Math.min(start + PAGE_SIZE, total);
  $('search-count').textContent = total
    ? `${total} résultat${total === 1 ? '' : 's'} · ${start + 1}–${end} affiché${end - start === 1 ? '' : 's'}`
    : '0 résultat';
  const frag = document.createDocumentFragment();
  for(const w of dictionaryResults.slice(start, end)){
    const row = node('div', '', 'result');
    const ko = node('span', w.ko.join(' · '), 'ko');
    ko.lang = 'ko';
    row.append(node('span', w.fr.join(' · ')), ko);
    if(w.description?.trim()) row.append(node('p', w.description, 'word-description'));
    frag.append(row);
  }
  if(!total) frag.append(node('p', 'Aucun mot trouvé.', 'muted'));
  $('results').replaceChildren(frag);
  $('dictionary-pagination').hidden = pageCount <= 1;
  $('dictionary-page').textContent = `Page ${dictionaryPage} / ${pageCount}`;
  $('dictionary-prev').disabled = dictionaryPage === 1;
  $('dictionary-next').disabled = dictionaryPage === pageCount;
}
function changeDictionaryPage(offset){
  const pageCount = Math.ceil(dictionaryResults.length / PAGE_SIZE);
  const nextPage = dictionaryPage + offset;
  if(nextPage < 1 || nextPage > pageCount) return;
  dictionaryPage = nextPage;
  renderDictionary();
  $('search-count').scrollIntoView({block: 'start'});
}
function start(){openMode(document.querySelector('input[name=mode]:checked').value);}
function openMode(selected,focus=true){
  mode=selected;
  scheduler=new Scheduler(words,mode);
  current=null;answered=false;result=null;correctCount=wrongCount=0;
  $('setup').hidden=true;$('quiz').hidden=false;
  const saved=sessions[mode];
  if(saved){
    scheduler.restore(saved.scheduler);
    correctCount=saved.correctCount;wrongCount=saved.wrongCount;
    const word=words.find(w=>w.id===saved.current.id);
    if(word){
      current={word,lang:saved.current.lang};
      result=saved.result;answered=result!==null;
      renderQuestion(saved.answer,focus);persist();return;
    }
  }
  next(focus);
}
function next(focus=true){
  current=scheduler.next(stats);answered=false;result=null;
  renderQuestion('',focus);persist();
}
function renderQuestion(answer='',focus=true){
  const {word,lang}=current;
  $('prompt').textContent=word[lang][0];$('prompt').lang=lang;
  const description=$('word-description');
  description.textContent=word.description?.trim() ?? '';
  description.hidden=!description.textContent;
  $('direction').textContent=lang==='fr'?'FR → KO':'KO → FR';
  $('answer-label').textContent=lang==='fr'?'Ta réponse en coréen':'Ta réponse en français';
  $('answer').lang=other(lang);$('answer').value=answer;
  $('answer').disabled=answered;$('check').hidden=answered;
  $('feedback').hidden=!answered;$('next').hidden=!answered;
  if(answered){
    const f=$('feedback');f.className='feedback '+(result.correct?'good':'bad');
    f.textContent=(result.correct?'Bonne réponse !':'Pas tout à fait.')+'\n'+acceptable(word,lang).join(' · ')+`\nPoints d’erreur : ${result.points}`;
  }
  updateSession();
  if(focus)(answered?$('next'):$('answer')).focus();
}
function changeMode(){persist();resetQuiz();persist();}
function reshuffle(){
  if(!confirm('Mélanger les mots de ce mode ? Les points d’erreur et les statistiques sont conservés.'))return;
  scheduler=new Scheduler(words,mode);next();
}
function acceptable(word,lang){const target=other(lang);const prompt=normalize(word[lang][0],lang);const options=words.filter(w=>w[lang].some(s=>normalize(s,lang)===prompt)).flatMap(w=>w[target]);return [...new Set(options)];}
function check(e){
  e.preventDefault();if(answered||!current)return;
  const {word,lang}=current;const target=other(lang);
  const answer=normalize($('answer').value,target);if(!answer)return;
  const correct=acceptable(word,lang).some(v=>normalize(v,target)===answer);
  stats=record(stats,word.id,lang,correct);
  if(correct)correctCount++;else wrongCount++;
  answered=true;result={correct,points:score(stats,word.id,lang).errors};
  renderQuestion($('answer').value);persist();
}
function updateSession(){$('session-correct').textContent=`${correctCount} correcte${correctCount!==1?'s':''}`;$('session-wrong').textContent=`${wrongCount} erreur${wrongCount!==1?'s':''}`;}
function renderStats(){let rows=words.flatMap(w=>['fr','ko'].map(lang=>({w,lang,...score(stats,w.id,lang)}))).filter(x=>x.errors>0).sort((a,b)=>b.errors-a.errors);$('metric-total').textContent=words.length;$('metric-hard').textContent=new Set(rows.map(x=>x.w.id)).size;$('metric-errors').textContent=rows.reduce((s,x)=>s+x.errors,0);const frag=document.createDocumentFragment();for(const x of rows){const row=node('div','','result');const left=node('div',x.w[x.lang].join(' · '));left.append(node('small',x.lang==='fr'?'FR → KO':'KO → FR'));const right=node('div',`${x.errors} point${x.errors!==1?'s':''}`);right.append(node('small',x.w[other(x.lang)].join(' · ')));row.append(left,right);frag.append(row);}if(!rows.length)frag.append(node('p','Aucun point d’erreur pour le moment.','muted'));$('stats-list').replaceChildren(frag);}
function exportStats(){const blob=new Blob([JSON.stringify(payload(),null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='hangeul-progression-'+new Date().toISOString().slice(0,10)+'.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
async function importStats(e){
  const file=e.target.files[0];e.target.value='';if(!file)return;
  try{
    const data=JSON.parse(await file.text());
    if(data.version!==1)throw Error('Version de sauvegarde inconnue.');
    validStats(data.stats);
    if(!confirm('Remplacer la progression locale par celle du fichier ?'))return;
    loadProgress(data);resetQuiz();
    if(resumeQuiz)openMode(mode,false);
    show('stats');renderStats();notice('Progression importée.');
  }catch(err){notice('Import impossible : '+err.message);}
}
function resetQuiz(){scheduler=null;current=null;answered=false;result=null;$('quiz').hidden=true;$('setup').hidden=false;document.querySelector(`input[name=mode][value=${mode}]`).checked=true;}
async function init(){try{const response=await fetch('./data/vocabulary.json');if(!response.ok)throw Error(`HTTP ${response.status}`);const data=await response.json();const ids=new Set();if(!Array.isArray(data)||!data.length)throw Error('Dictionnaire vide ou invalide.');for(const w of data){if(!w||!Number.isSafeInteger(w.id)||w.id<1||ids.has(w.id)||!['fr','ko'].every(lang=>Array.isArray(w[lang])&&w[lang].length&&w[lang].every(s=>typeof s==='string'&&s.trim())))throw Error('Entrée de vocabulaire invalide ou identifiant dupliqué.');if(w.description!==undefined && typeof w.description!=='string')throw Error('Description invalide pour le mot '+w.id+'.');ids.add(w.id);}words=data;restore();resetQuiz();if(resumeQuiz)openMode(mode,false);search();document.querySelectorAll('nav button').forEach(b=>b.addEventListener('click',()=>show(b.dataset.tab)));$('search').addEventListener('input',search);$('dictionary-prev').addEventListener('click',()=>changeDictionaryPage(-1));$('dictionary-next').addEventListener('click',()=>changeDictionaryPage(1));$('start').addEventListener('click',start);$('change-mode').addEventListener('click',changeMode);$('shuffle').addEventListener('click',reshuffle);$('answer').addEventListener('input',persist);$('answer-form').addEventListener('submit',check);$('next').addEventListener('click',()=>next());$('export').addEventListener('click',exportStats);$('import').addEventListener('click',()=>$('import-file').click());$('import-file').addEventListener('change',importStats);$('reset').addEventListener('click',()=>{if(confirm('Effacer tous les points et séries de bonnes réponses ?')){stats={};sessions={};resetQuiz();persist();renderStats();}});show(activeTab);}catch(err){notice('Impossible de charger le dictionnaire : '+err.message);}finally{$('loading').hidden=true;}}
init();
