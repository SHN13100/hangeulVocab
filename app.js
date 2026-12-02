import {APP_NAME,APP_ID,storagePath} from './app-config.js';
import {initPWA} from './pwa.js';
import {t, plural, rangeLabel, initI18n, applyTranslations, changeUILanguage, uiLanguage} from './i18n.js';
import {currentClass,setClass,hasFeature,progressKey} from './class-context.js';
import {loadClasses,loadVocabulary,loadExclusions} from './data-service.js';
import {languageCode,languageName,directionLabel} from './languages.js';
import {openRevision} from './revision.js';
import {CONJ_MODES,isConjugationMode,directionFor,sessionKey,trainingPool,trainingTenses,conjugationAnswers,validateConjugationStats,conjugationErrorRows,ConjugationErrorScheduler,PronounScheduler} from './conjugation-training.js';
import {openConjugation, configureConjugations, loadConjugations, searchDictionary, hasConjugations, renderExample, getConjugationData} from './conjugation.js';
import {normalize,other,variants,score,record,Scheduler,validateStats,acceptable,ErrorScheduler,errorCandidates} from './engine.js';
const $=id=>document.getElementById(id);
const PROGRESS_BASE=`${APP_ID}-progress:v1:${storagePath(location.pathname)}`;
let STORAGE;
const enabledTab=tab=>tab==='dictionary'?hasFeature('vocabulary'):tab==='conjugation'?hasFeature('conjugation'):tab==='revision'?hasFeature('revision'):['training','stats'].includes(tab)?hasFeature('vocabulary')||hasFeature('conjugation'):false;
const enabledMode=m=>hasFeature(isConjugationMode(m)?'conjugation':'vocabulary');
const firstResource=()=>RESOURCE_TABS.find(enabledTab);
const firstMode=()=>hasFeature('vocabulary')?'l1':'conj-l1';
let persistenceBlocked=false;
let words=[],trainingWords=[],excludedWordIds=new Set(),stats={},mode='l1',scheduler,current,answered=false,correctCount=0,wrongCount=0;
let sessions={},result=null,revealed=false,activeTab='dictionary',resumeQuiz=false;
const MODES=['l1','l2','mixed','errors',...CONJ_MODES];
let conjugationStats={}, conjugationSessions={}, selectedTense=null, quizWords=[], conjugationData=null;
const getTrainingConjugations=async()=>({...await getConjugationData(),excludedWordIds});
const isConj=()=>isConjugationMode(mode);
// Keys identify the prompt side: l1 = L1 → L2, l2 = L2 → L1.
const selfAssess=()=>!isConj()&&current?.word.selfAssessment?.[current.lang]===true;
const isErrorMode=(m=mode)=>m==='errors'||m==='conj-errors';
const quizStats=()=>isConj()?conjugationStats:stats;
const getAnswers=({word,lang,variant})=>mode==='conj-errors'?scheduler.answers({word,lang,variant}):isConj()?conjugationAnswers(quizWords,word,lang,variant):acceptable(words,word,lang,variant);
const getSession=()=>isConj()?conjugationSessions[sessionKey(mode,selectedTense)]:sessions[mode];
const makeScheduler=()=>mode==='conj-errors'?new ConjugationErrorScheduler(conjugationData):mode==='errors'?new ErrorScheduler(trainingWords):isConj()&&quizWords.some(w=>w.paired)?new PronounScheduler(quizWords,directionFor(mode)):new Scheduler(quizWords,isConj()?directionFor(mode):mode);
const SAVED_MODES=['l1','l2','mixed'];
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
function validStats(data){return validateStats(data,words);}
function snapshotSession(){
  if(isErrorMode()||!scheduler||!current)return;
  const saved={
    scheduler:scheduler.snapshot(),
    current:{id:current.word.id,lang:current.lang,variant:current.variant},
    answer:$('answer').value,
    result,
    ...(selfAssess()?{revealed}:{}),
    ...(isConj()&&current.word.paired?{pronounPairs:true}:{}),
    correctCount,wrongCount
  };
  if(isConj())conjugationSessions[sessionKey(mode,selectedTense)]=saved;else sessions[mode]=saved;
}
function payload(){
  snapshotSession();
  return {version:3,classId:currentClass().id,stats,mode,sessions,conjugationStats,conjugationSessions,selectedTense,activeTab,resourceTab,trainingGroup,quizOpen:!isErrorMode()&&!!(scheduler&&current)};
}
function persist(){if(persistenceBlocked)return false;try{localStorage.setItem(STORAGE,JSON.stringify(payload()));return true;}catch{notice(t('backup.unavailable'));return false;}}
function validateProgress(data){
  if(!data||typeof data!=='object'||Array.isArray(data)||data.version!==3)throw Error(t('error.backupVersion'));
  if(data.classId!==currentClass().id)throw Error(t('backup.otherClass'));
}
function loadProgress(data){
  validateProgress(data);
  const parsed=validStats(data.stats);
  const parsedConjugations=validateConjugationStats(data.conjugationStats);
  stats=parsed;conjugationStats=parsedConjugations;
  conjugationSessions=data.conjugationSessions && typeof data.conjugationSessions==='object' && !Array.isArray(data.conjugationSessions)?data.conjugationSessions:{};
  selectedTense=Number.isSafeInteger(data.selectedTense)?data.selectedTense:null;
  mode=MODES.includes(data.mode)&&enabledMode(data.mode)?data.mode:firstMode();
  sessions={};
  for(const m of SAVED_MODES){
    const saved=data.sessions?.[m];
    if(!saved)continue;
    try{
      const test=new Scheduler(trainingWords,m);test.restore(saved.scheduler);
      if(!saved.current || !Number.isSafeInteger(saved.current.id) || !(m==='mixed'?['l1','l2'].includes(saved.current.lang):saved.current.lang===m))throw Error();
      if(![saved.correctCount,saved.wrongCount].every(n=>Number.isSafeInteger(n)&&n>=0))throw Error();
      if(typeof saved.answer!=='string')throw Error();
      if(typeof saved.current.variant!=='string')throw Error();
      if(saved.result!==null && (!saved.result || typeof saved.result.correct!=='boolean' || !Number.isSafeInteger(saved.result.points) || saved.result.points<0))throw Error();
      sessions[m]=saved;
    }catch{notice(t('backup.invalidSession'));}
  }
  activeTab=TABS.includes(data.activeTab)&&enabledTab(data.activeTab)?data.activeTab:firstResource();
  resourceTab=RESOURCE_TABS.includes(activeTab)?activeTab:RESOURCE_TABS.includes(data.resourceTab)&&enabledTab(data.resourceTab)?data.resourceTab:firstResource();
  trainingGroup=TRAINING_GROUPS.includes(data.trainingGroup)&&hasFeature(data.trainingGroup)?data.trainingGroup:groupForMode(mode);
  resumeQuiz=!isErrorMode() && data.quizOpen===true && enabledMode(data.mode) && !!getSession();
}
function restore(){try{const raw=localStorage.getItem(STORAGE);if(raw!=null)loadProgress(JSON.parse(raw));}catch{persistenceBlocked=true;notice(t('backup.unreadable'));}}
function node(tag,text,cls){const n=document.createElement(tag);n.textContent=text;if(cls)n.className=cls;return n;}
function renderTrainingNavigation(){
  $('training-navigation').hidden=activeTab!=='training'||!(hasFeature('vocabulary')&&hasFeature('conjugation'));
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
    if(!hasFeature(group))return;
    if(group!==trainingGroup){persist();trainingGroup=group;resetQuiz();}
    tab='training';
  }
  if(tab==='resources')tab=resourceTab;
  if(!TABS.includes(tab)||!enabledTab(tab))return;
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
  if(!hasFeature('conjugation')||dictionaryConjugationsReady || dictionaryConjugationsLoading) return;
  $('dictionary-conjugation-status').hidden = true;
  dictionaryConjugationsLoading = loadConjugations().then(() => {
    dictionaryConjugationsReady = true;
    search(false);
  }).catch(error => {
    $('dictionary-conjugation-status').hidden = false;
    $('dictionary-conjugation-message').textContent = t('dictionary.conjUnavailable',{error:error.message});
  }).finally(() => { dictionaryConjugationsLoading = null; });
}
function renderDictionary(){
  const total = dictionaryResults.length;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  dictionaryPage = Math.max(1, Math.min(dictionaryPage, pageCount));
  const start = (dictionaryPage - 1) * PAGE_SIZE;
  const end = Math.min(start + PAGE_SIZE, total);
  $('search-count').textContent = total
    ? rangeLabel(plural('common.results',total),start,end)
    : t('common.zeroResults');
  const frag = document.createDocumentFragment();
  for(const w of dictionaryResults.slice(start, end)){
    const row = node('div', '', 'result');
    const l2 = node('span', w.l2.join(' · '), 'l2');
    l2.lang = languageCode('l2');
    const l1 = node('div', w.l1.join(' · '));
    l1.lang = languageCode('l1');
    row.append(l1, l2);
    if(w.description?.trim()) row.append(node('p', w.description, 'word-description'));
    const example = renderExample(w.exemple, 'dictionary-example');
    if(example) row.append(example);
    if(hasConjugations(w.id)){
      const link = node('button', t('dictionary.conjLink'), 'subtle dictionary-conjugation-link');
      link.type = 'button';
      link.addEventListener('click', () => show('conjugation', w.id));
      row.append(link);
    }
    frag.append(row);
  }
  if(!total) frag.append(node('p', t('dictionary.empty'), 'muted'));
  $('results').replaceChildren(frag);
  $('dictionary-pagination').hidden = pageCount <= 1;
  $('dictionary-page').textContent = t('common.page',{page:dictionaryPage,pages:pageCount});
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
  if(!hasFeature('conjugation')||selected!=='conj-tense'){$('start').disabled=opening;return;}
  $('start').disabled=true;$('tense-status').textContent=t('training.loadingTenses');
  try{
    const data=await getTrainingConjugations();
    if(selectedMode()!=='conj-tense')return;
    conjugationData=data;
    const choices=trainingTenses(data), select=$('training-tense');
    const previous=Number(select.value)||selectedTense;
    select.replaceChildren();
    const appendOption=(parent,tense)=>{const option=node('option',tense.nom+(tense.available?'':t('training.noDataSuffix')));option.value=String(tense.id);option.disabled=!tense.available;parent.append(option);};
    for(const g of data.tenseGroups??[]){
      const members=choices.filter(c=>c.groupId===g.id);if(!members.length)continue;
      const group=node('optgroup','');group.label=g.nom;for(const tense of members)appendOption(group,tense);select.append(group);
    }
    for(const tense of choices)if(tense.groupId===null)appendOption(select,tense);
    const active=choices.filter(t=>t.available);
    if(active.length)select.value=String(active.some(t=>t.id===previous)?previous:active[0].id);
    $('tense-status').textContent=active.length?'':t('training.noTenses');
    $('start').disabled=opening||!active.length;
  }catch(error){
    if(selectedMode()!=='conj-tense')return;
    $('tense-status').textContent=t('training.loadFailed',{error:error.message});$('start').disabled=opening;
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
  if(!enabledMode(selected))return false;
  let pool=trainingWords;
  if(!isConjugationMode(selected)&&!trainingWords.length){$('training-status').textContent=t('training.emptyWords');$('training-status').hidden=false;return false;}
  if(isConjugationMode(selected)){
    try{
      conjugationData=await getTrainingConjugations();
      pool=selected==='conj-errors'?[]:trainingPool(conjugationData,selected,tenseId);
      if(selected!=='conj-errors'&&!pool.length)throw Error(t('training.emptyConj'));
    }catch(error){$('training-status').textContent=error.message;$('training-status').hidden=false;return false;}
  }
  mode=selected;trainingGroup=groupForMode(mode);renderTrainingNavigation();if(mode==='conj-tense')selectedTense=tenseId;document.querySelector(`input[name=mode][value="${mode}"]`).checked=true;
  quizWords=pool;scheduler=makeScheduler();
  current=null;answered=false;result=null;revealed=false;correctCount=wrongCount=0;
  $('setup').hidden=true;$('quiz').hidden=false;$('errors-empty').hidden=true;
  const saved=isErrorMode()?null:getSession();
  if(saved){
    try{
      scheduler.restore(saved.scheduler,saved.current);
      if(![saved.correctCount,saved.wrongCount].every(n=>Number.isSafeInteger(n)&&n>=0)||typeof saved.answer!=='string')throw Error();
      if(saved.result!==null&&(!saved.result||typeof saved.result.correct!=='boolean'||!Number.isSafeInteger(saved.result.points)||saved.result.points<0))throw Error();
      correctCount=saved.correctCount;wrongCount=saved.wrongCount;
      const word=pool.find(w=>w.id===saved.current.id);
      const lang=saved.current.lang;
      const variant=saved.current.variant;
      if(word&&(isConj()?lang===directionFor(mode):mode==='mixed'?['l1','l2'].includes(lang):lang===mode)&&variants(word,lang).includes(variant)&&(!isConj()||!saved.result||(saved.pronounPairs===true)===(word.paired===true))){
        current={word,lang,variant};
        result=saved.result;answered=result!==null;revealed=selfAssess()&&!answered&&saved.revealed===true;
        renderQuestion(saved.answer,focus);persist();return true;
      }
    }catch{scheduler=makeScheduler();current=null;correctCount=wrongCount=0;notice(t('backup.invalidSessionShort'));}
  }
  next(focus);return true;
}
function next(focus=true){
  current=scheduler.next(quizStats());answered=false;result=null;revealed=false;
  if(!current){
    $('quiz').hidden=true;$('errors-empty').hidden=false;
    $('errors-empty-title').textContent=isConj()?t('training.noConjErrors'):t('training.noWordErrors');
    $('errors-empty-message').textContent=isConj()?t('training.noConjErrorsHelp'):t('training.noWordErrorsHelp');
    persist();if(focus)$('errors-back').focus();return;
  }
  renderQuestion('',focus);persist();
}
function renderQuestion(answer='',focus=true){
  const {word,lang,variant}=current;
  const manual=selfAssess();
  $('prompt').textContent=variant;$('prompt').lang=languageCode(lang);
  $('prompt').className='prompt'+(manual&&variant.length>80?' prompt-long':'');
  $('quiz-instruction').textContent=manual?t('training.assessmentInstruction'):isConj()?t('training.translateConj'):t('training.translate');
  $('quiz-tense').hidden=!(isConj()&&lang==='l1');$('quiz-tense').textContent=isConj()?word.tenseName:'';
  const description=$('word-description');
  description.textContent=isConj()&&lang==='l2'?'':word.description?.trim() ?? '';
  description.hidden=!description.textContent;
  $('direction').textContent=(mode==='conj-errors'?t('training.conjErrorsPrefix'):isConj()?t('training.conjPrefix'):mode==='errors'?t('training.errorsPrefix'):'')+directionLabel(lang);
  $('answer-label').textContent=t('training.answerIn',{language:languageName(other(lang))});
  $('answer').lang=languageCode(other(lang));$('answer').value=manual?'':answer;
  $('answer-form').hidden=manual;$('answer').disabled=answered||manual;$('check').hidden=answered||manual;
  $('self-assessment-controls').hidden=!manual||answered;
  $('reveal-answer').hidden=!manual||revealed||answered;
  $('self-assessment-revealed').hidden=!manual||!revealed||answered;
  $('revealed-answer').lang=languageCode(other(lang));
  $('revealed-answer').textContent=manual&&revealed&&!answered?getAnswers(current).join('\n\n'):'';
  $('feedback').hidden=!answered;$('next').hidden=!answered;
  $('exclude-word').hidden=!(answered||(manual&&revealed));
  if(answered){
    const f=$('feedback');f.className='feedback '+(result.correct?'good':'bad');
    f.textContent=(result.correct?t('training.correct'):t('training.incorrect'))+'\n'+getAnswers(current).join(' · ')+'\n'+t('training.errorPoints',{count:score(quizStats(),word.id,lang,variant).errors});
  }
  updateSession();
  if(focus)(answered?$('next'):manual?(revealed?$('assessment-wrong'):$('reveal-answer')):$('answer')).focus();
}
function changeMode(){persist();resetQuiz();persist();}
function reshuffle(){
  if(!confirm(t('training.confirmShuffle')))return;
  scheduler=makeScheduler();next();
}
function check(e){
  e.preventDefault();if(answered||!current||selfAssess())return;
  const {word,lang,variant}=current;const target=other(lang);
  const answer=normalize($('answer').value,target);if(!answer)return;
  const correct=getAnswers(current).some(v=>normalize(v,target)===answer);
  recordResult(correct);
  renderQuestion($('answer').value);persist();
}
function revealAnswer(){
  if(!current||answered||!selfAssess()||revealed)return;
  revealed=true;renderQuestion();persist();
}
function assess(correct){
  if(!current||answered||!selfAssess()||!revealed)return;
  recordResult(correct);
  next();
}
function recordResult(correct){
  const {word,lang,variant}=current;
  if(isConj())conjugationStats=record(conjugationStats,word.id,lang,variant,correct);else stats=record(stats,word.id,lang,variant,correct);
  if(!isErrorMode()){if(correct)correctCount++;else wrongCount++;}
  answered=true;result={correct,points:score(quizStats(),word.id,lang,variant).errors};
}
function updateSession(){const isErrors=isErrorMode();$('normal-session').hidden=isErrors;$('error-session').hidden=!isErrors;if(isErrors){const n=mode==='conj-errors'?scheduler.candidates(conjugationStats).length:errorCandidates(trainingWords,stats).length;$('error-session').textContent=plural('training.remaining',n);} $('session-correct').textContent=plural('training.correctCount',correctCount);$('session-wrong').textContent=plural('training.wrongCount',wrongCount);}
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
  const label = plural('stats.errorVariants',total);
  $(prefix+'-summary').textContent = label;
  $(prefix+'-count').textContent = total ? rangeLabel(label,start,end) : label;
  const frag = document.createDocumentFragment();
  for(const x of state.rows.slice(start,end)){
    const row = node('div','','result');
    const left = node('div',x.variant);
    const direction = directionLabel(x.lang);
    left.append(node('small',prefix==='stats'?direction:`${x.w.tenseName} · ${direction}`));
    const answers = prefix==='stats'?acceptable(words,x.w,x.lang,x.variant):x.answers;
    const right = node('div',answers.join(' · '));
    right.append(node('small',plural('stats.points',x.errors)));
    row.append(left,right);frag.append(row);
  }
  if(!total)frag.append(node('p',prefix==='stats'?t('stats.noWordErrors'):t('stats.noConjErrors'),'muted'));
  $(prefix+'-list').replaceChildren(frag);
  $(prefix+'-pagination').hidden = pages <= 1;
  $(prefix+'-page').textContent = t('common.page',{page:state.page,pages:pages});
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
  const rows=trainingWords.flatMap(w=>['l1','l2'].flatMap(lang=>variants(w,lang).map(variant=>({w,lang,variant,...score(stats,w.id,lang,variant)})))).filter(x=>x.errors>0).sort((a,b)=>b.errors-a.errors);
  $('metric-total').textContent=words.length;
  $('metric-hard').textContent=new Set(rows.map(x=>x.w.id)).size;
  $('metric-errors').textContent=rows.length;
  statsLists.stats.rows=rows;
  renderStatsPage('stats');
  if(hasFeature('conjugation'))renderConjugationStats();
}
async function renderConjugationStats(){
  const request=++statsRequest;
  const prefix='conjugation-stats';
  $(prefix+'-summary').textContent=t('common.loading');
  $(prefix+'-count').textContent=t('common.loading');
  $(prefix+'-list').replaceChildren();
  $(prefix+'-pagination').hidden=true;
  statsLists[prefix].rows=[];
  try{
    const data=await getTrainingConjugations();
    if(request!==statsRequest)return;
    statsLists[prefix].rows=conjugationErrorRows(data,conjugationStats);
    renderStatsPage(prefix);
  }catch(error){
    if(request!==statsRequest)return;
    $(prefix+'-summary').textContent=t('common.unavailable');
    $(prefix+'-count').textContent=t('stats.conjUnavailable',{error:error.message});
  }
}
function exportStats(){const blob=new Blob([JSON.stringify(payload(),null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=APP_NAME.toLowerCase()+'-class-'+currentClass().id+'-progress-'+new Date().toISOString().slice(0,10)+'.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
async function importStats(e){
  const file=e.target.files[0];e.target.value='';if(!file)return;
  try{
    const data=JSON.parse(await file.text());
    validateProgress(data);
    validStats(data.stats);validateConjugationStats(data.conjugationStats);
    if(!confirm(t('backup.confirmImport')))return;
    loadProgress(data);persistenceBlocked=false;resetQuiz();
    if(resumeQuiz)await openMode(mode,false);
    show('stats');renderStats();notice(t('backup.imported'));
  }catch(err){notice(t('backup.importFailed',{error:err.message}));}
}
function resetQuiz(){$('training-status').hidden=true;scheduler=null;current=null;answered=false;result=null;revealed=false;$('quiz').hidden=true;$('errors-empty').hidden=true;$('setup').hidden=false;const selection=groupForMode(mode)===trainingGroup?mode:trainingGroup==='conjugation'?'conj-l1':'l1';document.querySelector(`input[name=mode][value="${selection}"]`).checked=true;renderTrainingNavigation();refreshTensePicker();}
function renderLanguageLabels(){
  const name=languageName;
  const forward=name('l1')+' → '+name('l2'),reverse=name('l2')+' → '+name('l1');
  for(const [m,label] of Object.entries({l1:forward,l2:reverse,'conj-l1':forward,'conj-l2':reverse,'conj-tense':t('training.byTense',{direction:forward})}))$('mode-label-'+m).textContent=label;
}
function renderClassPicker(classes){
  $('class-picker').hidden=false;
  const list=$('class-list');list.replaceChildren();
  for(const c of classes){const link=node('a','','panel class-card');link.href='?class='+c.id;link.append(node('h2',c.name),node('p',`${c.l1.name} → ${c.l2.name}`,'class-direction'));if(c.description?.trim())link.append(node('p',c.description,'muted'));link.append(node('span',t('classes.open'),'class-open'));list.append(link);}
  if(!classes.length)list.append(node('p',t('classes.empty'),'muted'));
}
function configureClassSwitch(classes){
  const dropdown=$('class-switch'), trigger=$('class-switch-trigger'), options=$('class-switch-options');
  $('active-class-name').textContent=currentClass().name;
  options.replaceChildren();
  for(const cls of classes){
    const link=node('a',cls.name,'class-switch-option');
    link.href='?class='+cls.id;
    if(cls.id===currentClass().id){
      link.setAttribute('aria-current','page');
      link.addEventListener('click',event=>{event.preventDefault();dropdown.open=false;trigger.focus();});
    }else{
      link.addEventListener('click',persist);
    }
    options.append(link);
  }
  $('class-home').addEventListener('click',persist);
  document.addEventListener?.('click',event=>{if(dropdown.open&&!dropdown.contains(event.target))dropdown.open=false;});
  dropdown.addEventListener('keydown',event=>{if(event.key==='Escape'&&dropdown.open){event.preventDefault();dropdown.open=false;trigger.focus();}});
  dropdown.hidden=false;
}
function configureNavigation(){
  for(const b of document.querySelectorAll('nav button')){const tab=b.dataset.tab;b.hidden=tab==='resources'?false:tab.startsWith('training-')?!hasFeature(tab.slice(9)):!enabledTab(tab);}
  $('vocabulary-stats-section').hidden=!hasFeature('vocabulary');$('vocabulary-metrics').hidden=!hasFeature('vocabulary');$('conjugation-stats-section').hidden=!hasFeature('conjugation');
  activeTab=resourceTab=firstResource();mode=firstMode();trainingGroup=groupForMode(mode);
}
let appReady=false, uiReady=false;
// Start recovery independently of the asynchronous app/catalog/data bootstrap.
const refreshPWA=initPWA({save:()=>!appReady||persist()});
function configureUILanguage(){
  const select=$('ui-language');
  select.value=uiLanguage();
  select.addEventListener('change',()=>{
    const value=select.value;
    if(value===uiLanguage())return;
    try{changeUILanguage(value);}catch{select.value=uiLanguage();notice(t('settings.saveFailed'));return;}
    if(appReady)persist();
    location.reload();
  });
}
async function init(){try{
  try{await initI18n();applyTranslations();configureUILanguage();uiReady=true;refreshPWA();}
  catch(error){console.error(error);notice('Impossible de charger les traductions. / Unable to load translations.');return;}
  const classes=(await loadClasses()).filter(c=>!c.archived);
  const selected=new URLSearchParams(location.search).get('class');
  const cls=classes.find(c=>String(c.id)===selected);
  if(!cls){renderClassPicker(classes);if(selected!==null)notice(t('classes.notFound'));return;}
  setClass(cls);STORAGE=progressKey(PROGRESS_BASE,cls.id);
  configureNavigation();renderLanguageLabels();words=await loadVocabulary();excludedWordIds=new Set((await loadExclusions()).map(e=>e.wordId));trainingWords=words.filter(w=>!excludedWordIds.has(w.id));configureConjugations(words);restore();resetQuiz();if(resumeQuiz)await openMode(mode,false);search();document.querySelectorAll('nav button').forEach(b=>b.addEventListener('click',()=>show(b.dataset.tab)));$('search').addEventListener('input',()=>search());$('dictionary-conjugation-retry').addEventListener('click',refreshConjugations);$('dictionary-prev').addEventListener('click',()=>changeDictionaryPage(-1));$('dictionary-next').addEventListener('click',()=>changeDictionaryPage(1));for(const prefix of Object.keys(statsLists)){ $(prefix+'-prev').addEventListener('click',()=>changeStatsPage(prefix,-1)); $(prefix+'-next').addEventListener('click',()=>changeStatsPage(prefix,1)); }$('start').addEventListener('click',start);document.querySelectorAll('input[name=mode]').forEach(r=>r.addEventListener('change',()=>{trainingGroup=groupForMode(selectedMode());renderTrainingNavigation();$('training-status').hidden=true;refreshTensePicker();persist();}));$('change-mode').addEventListener('click',changeMode);$('errors-back').addEventListener('click',changeMode);$('shuffle').addEventListener('click',reshuffle);$('answer').addEventListener('input',persist);$('answer-form').addEventListener('submit',check);$('next').addEventListener('click',()=>{if(current&&answered)next();});$('reveal-answer').addEventListener('click',revealAnswer);$('assessment-wrong').addEventListener('click',()=>assess(false));$('assessment-correct').addEventListener('click',()=>assess(true));$('exclude-word').addEventListener('click',()=>{
  // TODO: Persist word exclusion through the backend API when user accounts and database storage are available.
  $('exclusion-dialog').showModal();
});$('exclusion-close').addEventListener('click',()=>$('exclusion-dialog').close());$('export').addEventListener('click',exportStats);$('import').addEventListener('click',()=>$('import-file').click());$('import-file').addEventListener('change',importStats);$('reset').addEventListener('click',()=>{if(confirm(t('backup.confirmReset'))){stats={};sessions={};conjugationStats={};conjugationSessions={};resetQuiz();persist();renderStats();}});show(activeTab);$('navigation-group').hidden=false;configureClassSwitch(classes);appReady=true;}catch(err){notice(t('error.loadData',{error:err.message}));}finally{$('loading').hidden=true;$('ui-language').disabled=!uiReady;refreshPWA();}}
init();
