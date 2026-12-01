import {openRevision} from './revision.js';
import {CONJ_MODES,isConjugationMode,directionFor,sessionKey,trainingPool,trainingTenses,conjugationAnswers,validateConjugationStats,conjugationErrorRows,ConjugationErrorScheduler} from './conjugation-training.js';
import {openConjugation, configureConjugations, loadConjugations, searchDictionary, hasConjugations, renderExample, validateExample, getConjugationData} from './conjugation.js';
import {normalize,other,variants,score,record,Scheduler,migrateStats,acceptable,ErrorScheduler,errorCandidates} from './engine.js';
const $=id=>document.getElementById(id);
const STORAGE='hangeul-revision:v1:'+location.pathname.replace(/(?:index\.html)?$/,'');
let words=[],stats={},mode='fr',scheduler,current,answered=false,correctCount=0,wrongCount=0;
let sessions={},result=null,activeTab='dictionary',resumeQuiz=false;
const MODES=['fr','ko','mixed','errors',...CONJ_MODES];
let conjugationStats={}, conjugationSessions={}, selectedTense=null, quizWords=[], conjugationData=null;
const isConj=()=>isConjugationMode(mode);
const isErrorMode=(m=mode)=>m==='errors'||m==='conj-errors';
const quizStats=()=>isConj()?conjugationStats:stats;
const getAnswers=({word,lang,variant})=>mode==='conj-errors'?scheduler.answers({word,lang,variant}):isConj()?conjugationAnswers(quizWords,word,lang,variant):acceptable(words,word,lang,variant);
const getSession=()=>isConj()?conjugationSessions[sessionKey(mode,selectedTense)]:sessions[mode];
const makeScheduler=()=>mode==='conj-errors'?new ConjugationErrorScheduler(conjugationData):mode==='errors'?new ErrorScheduler(words):new Scheduler(quizWords,isConj()?directionFor(mode):mode);
const SAVED_MODES=['fr','ko','mixed'];
const RESOURCE_TABS=['dictionary','conjugation','revision'];
const TABS=[...RESOURCE_TABS,'training','stats'];
let resourceTab='dictionary';
let trainingGroup='vocabulary';
const groupForMode=m=>isConjugationMode(m)?'conjugation':'vocabulary';
const TRAINING_GROUPS=['vocabulary','conjugation'];
const PAGE_SIZE = 10;
let dictionaryPage = 1;
let dictionaryResults = [];
function notice(message){$('status').textContent=message;$('status').hidden=false;}
function validStats(data){return migrateStats(data,words);}
function snapshotSession(){
  if(isErrorMode()||!scheduler||!current)return;
  const saved={
    scheduler:scheduler.snapshot(),
    current:{id:current.word.id,lang:current.lang,variant:current.variant},
    answer:$('answer').value,
    result,
    correctCount,wrongCount
  };
  if(isConj())conjugationSessions[sessionKey(mode,selectedTense)]=saved;else sessions[mode]=saved;
}
function payload(){
  snapshotSession();
  return {version:2,stats,mode,sessions,conjugationStats,conjugationSessions,selectedTense,activeTab,resourceTab,trainingGroup,quizOpen:!isErrorMode()&&!!(scheduler&&current)};
}
function persist(){try{localStorage.setItem(STORAGE,JSON.stringify(payload()));}catch{notice('Sauvegarde locale indisponible. Exporte ta progression avant de fermer cette page.');}}
function loadProgress(data){
  if(![1,2].includes(data.version))throw Error('Version de sauvegarde inconnue.');
  const parsed=validStats(data.stats);
  const parsedConjugations=validateConjugationStats(data.conjugationStats);
  stats=parsed;conjugationStats=parsedConjugations;
  conjugationSessions=data.conjugationSessions && typeof data.conjugationSessions==='object' && !Array.isArray(data.conjugationSessions)?data.conjugationSessions:{};
  selectedTense=Number.isSafeInteger(data.selectedTense)?data.selectedTense:null;
  mode=MODES.includes(data.mode)?data.mode:'fr';
  sessions={};
  for(const m of SAVED_MODES){
    const saved=data.sessions?.[m];
    if(!saved)continue;
    try{
      const test=new Scheduler(words,m);test.restore(saved.scheduler);
      if(!saved.current || !Number.isSafeInteger(saved.current.id) || !(m==='mixed'?['fr','ko'].includes(saved.current.lang):saved.current.lang===m))throw Error();
      if(![saved.correctCount,saved.wrongCount].every(n=>Number.isSafeInteger(n)&&n>=0))throw Error();
      if(typeof saved.answer!=='string')throw Error();
      if(saved.current.variant!==undefined && typeof saved.current.variant!=='string')throw Error();
      if(saved.result!==null && (!saved.result || typeof saved.result.correct!=='boolean' || !Number.isSafeInteger(saved.result.points) || saved.result.points<0))throw Error();
      sessions[m]=saved;
    }catch{notice('Une session de révision invalide a été ignorée. Les points d’erreur sont conservés.');}
  }
  activeTab=TABS.includes(data.activeTab)?data.activeTab:'dictionary';
  resourceTab=RESOURCE_TABS.includes(activeTab)?activeTab:RESOURCE_TABS.includes(data.resourceTab)?data.resourceTab:'dictionary';
  trainingGroup=TRAINING_GROUPS.includes(data.trainingGroup)?data.trainingGroup:groupForMode(mode);
  resumeQuiz=!isErrorMode() && data.quizOpen===true && !!getSession();
}
function restore(){try{const raw=localStorage.getItem(STORAGE);if(raw)loadProgress(JSON.parse(raw));}catch{notice('La sauvegarde locale n’a pas pu être lue.');}}
function node(tag,text,cls){const n=document.createElement(tag);n.textContent=text;if(cls)n.className=cls;return n;}
function renderTrainingNavigation(){
  $('training-navigation').hidden=activeTab!=='training';
  $('training-vocabulary-modes').hidden=trainingGroup!=='vocabulary';
  $('training-conjugation-modes').hidden=trainingGroup!=='conjugation';
  document.querySelectorAll('nav button').forEach(b=>{
    if(!b.dataset.tab.startsWith('training-'))return;
    if(activeTab==='training'&&b.dataset.tab==='training-'+trainingGroup)b.setAttribute('aria-current','page');
    else b.removeAttribute('aria-current');
    b.disabled=opening;
  });
}
function show(tab,wordId=null){
  if(tab==='training-vocabulary'||tab==='training-conjugation'){
    if(opening)return;
    const group=tab.slice('training-'.length);
    if(group!==trainingGroup){persist();trainingGroup=group;resetQuiz();}
    tab='training';
  }
  if(tab==='resources')tab=resourceTab;
  if(!TABS.includes(tab))return;
  activeTab=tab;
  const inResources=RESOURCE_TABS.includes(tab);
  if(inResources)resourceTab=tab;
  $('resource-navigation').hidden=!inResources;
  for(const id of TABS)$(id).hidden=id!==tab;
  document.querySelectorAll('nav button').forEach(b=>{
    if(b.dataset.tab===tab)b.setAttribute('aria-current','page');
    else if(b.dataset.tab==='resources'&&inResources)b.setAttribute('aria-current','true');
    else b.removeAttribute('aria-current');
  });
  renderTrainingNavigation();
  if(tab==='stats')renderStats();
  if(tab==='conjugation')openConjugation(wordId);
  if(tab==='dictionary')refreshConjugations();
  if(tab==='revision')openRevision();
  persist();
}
function search(resetPage=true){
  dictionaryResults = searchDictionary(words, $('search').value);
  if(resetPage) dictionaryPage = 1;
  renderDictionary();
}
let dictionaryConjugationsReady = false;
let dictionaryConjugationsLoading = null;
function refreshConjugations(){
  if(dictionaryConjugationsReady || dictionaryConjugationsLoading) return;
  $('dictionary-conjugation-status').hidden = true;
  dictionaryConjugationsLoading = loadConjugations().then(() => {
    dictionaryConjugationsReady = true;
    search(false);
  }).catch(error => {
    $('dictionary-conjugation-status').hidden = false;
    $('dictionary-conjugation-message').textContent = 'Recherche des formes conjuguées indisponible : ' + error.message;
  }).finally(() => { dictionaryConjugationsLoading = null; });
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
    const fr = node('div', w.fr.join(' · '));
    fr.lang = 'fr';
    if(w.type?.trim()) fr.append(node('small', w.type, 'word-type'));
    row.append(fr, ko);
    if(w.description?.trim()) row.append(node('p', w.description, 'word-description'));
    const example = renderExample(w.exemple, 'dictionary-example');
    if(example) row.append(example);
    if(hasConjugations(w.id)){
      const link = node('button', 'Voir les conjugaisons →', 'subtle dictionary-conjugation-link');
      link.type = 'button';
      link.addEventListener('click', () => show('conjugation', w.id));
      row.append(link);
    }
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
function selectedMode(){return document.querySelector('input[name=mode]:checked').value;}
let opening=false;
async function refreshTensePicker(){
  const selected=selectedMode();
  $('tense-picker').hidden=selected!=='conj-tense';
  if(selected!=='conj-tense'){$('start').disabled=opening;return;}
  $('start').disabled=true;$('tense-status').textContent='Chargement des temps…';
  try{
    const data=await getConjugationData();
    if(selectedMode()!=='conj-tense')return;
    conjugationData=data;
    const choices=trainingTenses(data), select=$('training-tense');
    const previous=Number(select.value)||selectedTense;
    select.replaceChildren();
    for(const t of choices){const option=node('option',t.nom+(t.available?'':' — aucune donnée'));option.value=String(t.id);option.disabled=!t.available;select.append(option);}
    const active=choices.filter(t=>t.available);
    if(active.length)select.value=String(active.some(t=>t.id===previous)?previous:active[0].id);
    $('tense-status').textContent=active.length?'':'Aucun temps ne possède de conjugaison coréenne.';
    $('start').disabled=opening||!active.length;
  }catch(error){
    if(selectedMode()!=='conj-tense')return;
    $('tense-status').textContent='Chargement impossible : '+error.message+' (Commencer pour réessayer).';$('start').disabled=opening;
  }
}
async function start(){
  if(opening)return;
  const selected=selectedMode();opening=true;renderTrainingNavigation();$('start').disabled=true;$('training-status').hidden=true;
  try{
    if(selected==='conj-tense'&&!Number($('training-tense').value)){
      await refreshTensePicker();
      if(!Number($('training-tense').value))return;
    }
    await openMode(selected,true,selected==='conj-tense'?Number($('training-tense').value):null);
  }finally{opening=false;renderTrainingNavigation();if(!$('setup').hidden)refreshTensePicker();else $('start').disabled=false;}
}
async function openMode(selected,focus=true,tenseId=selectedTense){
  let pool=words;
  if(isConjugationMode(selected)){
    try{
      conjugationData=await getConjugationData();
      pool=selected==='conj-errors'?[]:trainingPool(conjugationData,selected,tenseId);
      if(selected!=='conj-errors'&&!pool.length)throw Error('Aucune conjugaison renseignée pour ce mode.');
    }catch(error){$('training-status').textContent=error.message;$('training-status').hidden=false;return false;}
  }
  mode=selected;trainingGroup=groupForMode(mode);renderTrainingNavigation();if(mode==='conj-tense')selectedTense=tenseId;document.querySelector(`input[name=mode][value="${mode}"]`).checked=true;
  quizWords=pool;scheduler=makeScheduler();
  current=null;answered=false;result=null;correctCount=wrongCount=0;
  $('setup').hidden=true;$('quiz').hidden=false;$('errors-empty').hidden=true;
  const saved=isErrorMode()?null:getSession();
  if(saved){
    try{
      scheduler.restore(saved.scheduler);
      if(![saved.correctCount,saved.wrongCount].every(n=>Number.isSafeInteger(n)&&n>=0)||typeof saved.answer!=='string')throw Error();
      if(saved.result!==null&&(!saved.result||typeof saved.result.correct!=='boolean'||!Number.isSafeInteger(saved.result.points)||saved.result.points<0))throw Error();
      correctCount=saved.correctCount;wrongCount=saved.wrongCount;
      const word=pool.find(w=>w.id===saved.current.id);
      const lang=saved.current.lang;
      const variant=word?(saved.current.variant??variants(word,lang)[0]):null;
      if(word&&(isConj()?lang===directionFor(mode):mode==='mixed'?['fr','ko'].includes(lang):lang===mode)&&variants(word,lang).includes(variant)){
        current={word,lang,variant};
        if(saved.scheduler.version===undefined)scheduler.adoptLegacyCurrent(word,lang,variant);
        result=saved.result;answered=result!==null;
        renderQuestion(saved.answer,focus);persist();return true;
      }
    }catch{scheduler=makeScheduler();current=null;correctCount=wrongCount=0;notice('Une session invalide a été ignorée. Les points d’erreur sont conservés.');}
  }
  next(focus);return true;
}
function next(focus=true){
  current=scheduler.next(quizStats());answered=false;result=null;
  if(!current){
    $('quiz').hidden=true;$('errors-empty').hidden=false;
    $('errors-empty-title').textContent=isConj()?'Aucune conjugaison en erreur !':'Aucun mot en erreur !';
    $('errors-empty-message').textContent=isConj()?'Aucune variante de conjugaison à retravailler. Tu peux reprendre un autre mode d’entraînement.':'Tous tes compteurs de vocabulaire sont à zéro. Tu peux reprendre un autre mode d’entraînement.';
    persist();if(focus)$('errors-back').focus();return;
  }
  renderQuestion('',focus);persist();
}
function renderQuestion(answer='',focus=true){
  const {word,lang,variant}=current;
  $('prompt').textContent=variant;$('prompt').lang=lang;
  $('quiz-instruction').textContent=isConj()?(lang==='fr'?'Conjugue ce verbe':'Traduis cette forme conjuguée'):'Traduis ce mot';
  $('quiz-tense').hidden=!(isConj()&&lang==='fr');$('quiz-tense').textContent=isConj()?word.tenseName:'';
  const description=$('word-description');
  description.textContent=isConj()&&lang==='ko'?'':word.description?.trim() ?? '';
  description.hidden=!description.textContent;
  $('direction').textContent=(mode==='conj-errors'?'Conjugaison · Erreurs · ':isConj()?'Conjugaison · ':mode==='errors'?'Erreurs · ':'')+(lang==='fr'?'FR → KO':'KO → FR');
  $('answer-label').textContent=lang==='fr'?'Ta réponse en coréen':'Ta réponse en français';
  $('answer').lang=other(lang);$('answer').value=answer;
  $('answer').disabled=answered;$('check').hidden=answered;
  $('feedback').hidden=!answered;$('next').hidden=!answered;
  if(answered){
    const f=$('feedback');f.className='feedback '+(result.correct?'good':'bad');
    f.textContent=(result.correct?'Bonne réponse !':'Pas tout à fait.')+'\n'+getAnswers(current).join(' · ')+`\nPoints d’erreur : ${score(quizStats(),word.id,lang,variant).errors}`;
  }
  updateSession();
  if(focus)(answered?$('next'):$('answer')).focus();
}
function changeMode(){persist();resetQuiz();persist();}
function reshuffle(){
  if(!confirm('Mélanger les mots de ce mode ? Les points d’erreur et les statistiques sont conservés.'))return;
  scheduler=makeScheduler();next();
}
function check(e){
  e.preventDefault();if(answered||!current)return;
  const {word,lang,variant}=current;const target=other(lang);
  const answer=normalize($('answer').value,target);if(!answer)return;
  const correct=getAnswers(current).some(v=>normalize(v,target)===answer);
  if(isConj())conjugationStats=record(conjugationStats,word.id,lang,variant,correct);else stats=record(stats,word.id,lang,variant,correct);
  if(!isErrorMode()){if(correct)correctCount++;else wrongCount++;}
  answered=true;result={correct,points:score(quizStats(),word.id,lang,variant).errors};
  renderQuestion($('answer').value);persist();
}
function updateSession(){const isErrors=isErrorMode();$('normal-session').hidden=isErrors;$('error-session').hidden=!isErrors;if(isErrors){const n=mode==='conj-errors'?scheduler.candidates(conjugationStats).length:errorCandidates(words,stats).length;$('error-session').textContent=`${n} variante${n!==1?'s':''} à retravailler`;} $('session-correct').textContent=`${correctCount} correcte${correctCount!==1?'s':''}`;$('session-wrong').textContent=`${wrongCount} erreur${wrongCount!==1?'s':''}`;}
// Each statistics list has its own page, independent of dictionary pagination.
const statsLists = {
  'stats': {page:1, rows:[]},
  'conjugation-stats': {page:1, rows:[]}
};
let statsRequest = 0;
function renderStatsPage(prefix){
  const state = statsLists[prefix];
  const total = state.rows.length;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  state.page = Math.max(1, Math.min(state.page, pages));
  const start = (state.page - 1) * PAGE_SIZE;
  const end = Math.min(start + PAGE_SIZE, total);
  const label = `${total} variante${total!==1?'s':''} en erreur`;
  $(prefix+'-summary').textContent = label;
  $(prefix+'-count').textContent = total ? `${label} · ${start+1}–${end} affiché${end-start!==1?'s':''}` : label;
  const frag = document.createDocumentFragment();
  for(const x of state.rows.slice(start,end)){
    const row = node('div','','result');
    const left = node('div',x.variant);
    const direction = x.lang==='fr'?'FR → KO':'KO → FR';
    left.append(node('small',prefix==='stats'?direction:`${x.w.tenseName} · ${direction}`));
    const right = node('div',`${x.errors} point${x.errors!==1?'s':''}`);
    const answers = prefix==='stats'?acceptable(words,x.w,x.lang,x.variant):x.w[x.lang==='fr'?'ko':'fr'];
    right.append(node('small',answers.join(' · ')));
    row.append(left,right);frag.append(row);
  }
  if(!total)frag.append(node('p',prefix==='stats'?'Aucun point d’erreur pour le moment.':'Aucune conjugaison en erreur.','muted'));
  $(prefix+'-list').replaceChildren(frag);
  $(prefix+'-pagination').hidden = pages <= 1;
  $(prefix+'-page').textContent = `Page ${state.page} / ${pages}`;
  $(prefix+'-prev').disabled = state.page === 1;
  $(prefix+'-next').disabled = state.page === pages;
}
function changeStatsPage(prefix,offset){
  const state=statsLists[prefix];
  const next=state.page+offset;
  if(next<1||next>Math.ceil(state.rows.length/PAGE_SIZE))return;
  state.page=next;
  renderStatsPage(prefix);
  $(prefix+'-count').scrollIntoView({block:'start'});
}
function renderStats(){
  const rows=words.flatMap(w=>['fr','ko'].flatMap(lang=>variants(w,lang).map(variant=>({w,lang,variant,...score(stats,w.id,lang,variant)})))).filter(x=>x.errors>0).sort((a,b)=>b.errors-a.errors);
  $('metric-total').textContent=words.length;
  $('metric-hard').textContent=new Set(rows.map(x=>x.w.id)).size;
  $('metric-errors').textContent=rows.length;
  statsLists.stats.rows=rows;
  renderStatsPage('stats');
  renderConjugationStats();
}
async function renderConjugationStats(){
  const request=++statsRequest;
  const prefix='conjugation-stats';
  $(prefix+'-summary').textContent='Chargement…';
  $(prefix+'-count').textContent='Chargement…';
  $(prefix+'-list').replaceChildren();
  $(prefix+'-pagination').hidden=true;
  statsLists[prefix].rows=[];
  try{
    const data=await getConjugationData();
    if(request!==statsRequest)return;
    statsLists[prefix].rows=conjugationErrorRows(data,conjugationStats);
    renderStatsPage(prefix);
  }catch(error){
    if(request!==statsRequest)return;
    $(prefix+'-summary').textContent='Indisponible';
    $(prefix+'-count').textContent='Conjugaisons indisponibles : '+error.message;
  }
}
function exportStats(){const blob=new Blob([JSON.stringify(payload(),null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='hangeul-progression-'+new Date().toISOString().slice(0,10)+'.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
async function importStats(e){
  const file=e.target.files[0];e.target.value='';if(!file)return;
  try{
    const data=JSON.parse(await file.text());
    if(![1,2].includes(data.version))throw Error('Version de sauvegarde inconnue.');
    validStats(data.stats);validateConjugationStats(data.conjugationStats);
    if(!confirm('Remplacer la progression locale par celle du fichier ?'))return;
    loadProgress(data);resetQuiz();
    if(resumeQuiz)await openMode(mode,false);
    show('stats');renderStats();notice('Progression importée.');
  }catch(err){notice('Import impossible : '+err.message);}
}
function resetQuiz(){$('training-status').hidden=true;scheduler=null;current=null;answered=false;result=null;$('quiz').hidden=true;$('errors-empty').hidden=true;$('setup').hidden=false;const selection=groupForMode(mode)===trainingGroup?mode:trainingGroup==='conjugation'?'conj-fr':'fr';document.querySelector(`input[name=mode][value="${selection}"]`).checked=true;renderTrainingNavigation();refreshTensePicker();}
async function init(){try{const response=await fetch('./data/vocabulary.json');if(!response.ok)throw Error(`HTTP ${response.status}`);const data=await response.json();const ids=new Set();if(!Array.isArray(data)||!data.length)throw Error('Dictionnaire vide ou invalide.');for(const w of data){if(!w||!Number.isSafeInteger(w.id)||w.id<1||ids.has(w.id)||!['fr','ko'].every(lang=>Array.isArray(w[lang])&&w[lang].length&&w[lang].every(s=>typeof s==='string'&&s.trim())))throw Error('Entrée de vocabulaire invalide ou identifiant dupliqué.');if(w.description!==undefined && typeof w.description!=='string')throw Error('Description invalide pour le mot '+w.id+'.');if(w.type!==undefined && typeof w.type!=='string')throw Error('Type invalide pour le mot '+w.id+'.');if(!validateExample(w.exemple))throw Error('Exemple invalide pour le mot '+w.id+'.');ids.add(w.id);}words=data;configureConjugations(words);restore();resetQuiz();if(resumeQuiz)await openMode(mode,false);search();document.querySelectorAll('nav button').forEach(b=>b.addEventListener('click',()=>show(b.dataset.tab)));$('search').addEventListener('input',()=>search());$('dictionary-conjugation-retry').addEventListener('click',refreshConjugations);$('dictionary-prev').addEventListener('click',()=>changeDictionaryPage(-1));$('dictionary-next').addEventListener('click',()=>changeDictionaryPage(1));for(const prefix of Object.keys(statsLists)){ $(prefix+'-prev').addEventListener('click',()=>changeStatsPage(prefix,-1)); $(prefix+'-next').addEventListener('click',()=>changeStatsPage(prefix,1)); }$('start').addEventListener('click',start);document.querySelectorAll('input[name=mode]').forEach(r=>r.addEventListener('change',()=>{trainingGroup=groupForMode(selectedMode());renderTrainingNavigation();$('training-status').hidden=true;refreshTensePicker();persist();}));$('change-mode').addEventListener('click',changeMode);$('errors-back').addEventListener('click',changeMode);$('shuffle').addEventListener('click',reshuffle);$('answer').addEventListener('input',persist);$('answer-form').addEventListener('submit',check);$('next').addEventListener('click',()=>next());$('export').addEventListener('click',exportStats);$('import').addEventListener('click',()=>$('import-file').click());$('import-file').addEventListener('change',importStats);$('reset').addEventListener('click',()=>{if(confirm('Effacer tous les points et séries de bonnes réponses ?')){stats={};sessions={};conjugationStats={};conjugationSessions={};resetQuiz();persist();renderStats();}});show(activeTab);}catch(err){notice('Impossible de charger le dictionnaire : '+err.message);}finally{$('loading').hidden=true;}}
init();
