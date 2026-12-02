import {t, plural, rangeLabel} from './i18n.js';
import {loadClassConjugations} from './data-service.js';
import {languageCode} from './languages.js';
import {currentClass} from './class-context.js';
import {normalizeSearch as normalize} from './engine.js';

const PAGE_SIZE = 10;
const $ = id => document.getElementById(id);
const languages = ['l1', 'l2'];
let vocabulary = [], linkedById = new Map(), selectedId = null;
let verbs = null, tenseNames = new Map(), excludedTenseIds = new Set(), tenseGroups = [], tenseGroupIds = new Map(), loading = null, bound = false, page = 1, results = [];

function el(tag, text = '', cls = '') {
  const node = document.createElement(tag);
  node.textContent = text;
  if (cls) node.className = cls;
  return node;
}
function validForms(forms) {
  return forms && languages.every(lang => forms[lang] === undefined || (Array.isArray(forms[lang]) &&
    forms[lang].every(s => typeof s === 'string')));
}
export function validateExample(example) {
  return example === undefined || (example !== null && typeof example === 'object' &&
    !Array.isArray(example) && languages.every(lang => example[lang] === undefined ||
      typeof example[lang] === 'string'));
}
export function validateConjugations(data, words, paired = currentClass()?.conjugationByPronoun === true) {
  if (!data || !Array.isArray(data.temps) || !Array.isArray(data.conjugaisons)) {
    throw Error(t('error.conjFormat'));
  }
  const groups = data.groups===undefined?[]:data.groups;
  if(!Array.isArray(groups))throw Error(t('error.tenseGroup'));
  const groupMap=new Map();
  for(const g of groups){
    if(!g||!Number.isSafeInteger(g.id)||g.id<1||groupMap.has(g.id)||typeof g.nom!=='string'||!g.nom.trim())throw Error(t('error.tenseGroup'));
    groupMap.set(g.id,g);
  }
  const groupIds=new Map();
  const types = new Map(), excluded = new Set(), byId = new Map(words.map(w => [w.id, w]));
  for (const type of data.temps) {
    if (!type || !Number.isSafeInteger(type.id) || type.id < 1 || types.has(type.id) ||
        (Object.hasOwn(type,'trainingExcluded') && typeof type.trainingExcluded !== 'boolean') ||
        typeof type.nom !== 'string' || !type.nom.trim()) {
      throw Error(t('error.tense',{id:type?.id??'?'}));
    }
    if(type.groupId!=null){
      const g=groupMap.get(type.groupId);
      if(!g||g.classId!==type.classId)throw Error(t('error.tenseGroupRef',{id:type.id}));
      groupIds.set(type.id,type.groupId);
    }
    types.set(type.id, type.nom.trim());
    if(type.trainingExcluded===true)excluded.add(type.id);
  }
  const ids = new Set(), joined = [];
  for (const entry of data.conjugaisons) {
    if (!entry || !byId.has(entry.wordId) || ids.has(entry.wordId) || !Array.isArray(entry.temps)) {
      throw Error(t('error.wordRef',{id:entry?.wordId??'?'}));
    }
    ids.add(entry.wordId);
    const seen = new Set(), normalized = [];
    for (const tense of entry.temps) {
      if (!validForms(tense) || !types.has(tense.tempsId) || seen.has(tense.tempsId) ||
          !validateExample(tense.exemple)) {
        throw Error(t('error.conjEntry',{id:entry.wordId}));
      }
      seen.add(tense.tempsId);
      const {paired:ignoredPairing,...form}=tense; // Pairing is class configuration, never a per-tense data flag.
      if(paired){
        if(!Array.isArray(tense.l1)||!Array.isArray(tense.l2)||tense.l1.length!==tense.l2.length)throw Error(t('error.pronounPairs'));
        const rows=tense.l1.map((s,i)=>[s,tense.l2[i]]).filter(row=>row.some(s=>s.trim()));
        if(rows.length)normalized.push({...form,l1:rows.map(r=>r[0]),l2:rows.map(r=>r[1]),paired:true});
      }else{
        const l1 = (tense.l1 ?? []).filter(s => s.trim()), l2 = (tense.l2 ?? []).filter(s => s.trim());
        if(l1.length || l2.length) normalized.push({...form,l1,l2});
      }
    }
    const word = byId.get(entry.wordId);
    if (word.conjugable === true) joined.push({id: word.id, description: word.description, infinitif: word, temps: normalized});
  }
  return {verbes: joined, tenseNames: types, excludedTenseIds: excluded, tenseGroups:groups, tenseGroupIds:groupIds};
}
function terms(query) {
  // Les apostrophes typographiques et droites sont équivalentes dans la recherche.
  const text = query.replace(/[’‘]/g, "'");
  return {l1: normalize(text, 'l1'), l2: normalize(text, 'l2')};
}
function matches(forms, query) {
  return languages.some(lang => forms[lang].some(s => s.trim() && normalize(s.replace(/[’‘]/g, "'"), lang).includes(query[lang])));
}
export function findConjugations(data, query) {
  const q = terms(query);
  return data.filter(verb => matches(verb.infinitif, q) || verb.temps.some(t => matches(t, q)));
}
export function findDictionary(words, linked, query) {
  const q = terms(query);
  return words.filter(word => matches(word, q) ||
    (linked.get(word.id)?.temps ?? []).some(t => matches(t, q)));
}
export function hasConjugations(id) { return !!linkedById.get(id)?.temps.length; }
export function searchDictionary(words, query) { return findDictionary(words, linkedById, query); }
export function configureConjugations(words) { vocabulary = words; }
export function renderExample(example, className = 'conjugation-examples') {
  if (!languages.some(lang => example?.[lang]?.trim())) return null;
  const box = el('div', '', className);
  for (const lang of languages) {
    const value = example?.[lang]?.trim();
    if (!value) continue;
    const line = el('p', value); line.lang = languageCode(lang); box.append(line);
  }
  return box;
}
function pair(forms) {
  const row = el('div', '', 'conjugation-pair');
  const l1 = el('span', forms.l1.join(' · ') || '—');
  l1.lang = languageCode('l1');
  const l2 = el('span', forms.l2.join(' · ') || '—', 'l2');
  l2.lang = languageCode('l2');
  row.append(l1, l2);
  return row;
}
function renderVerb(verb, query) {
  const article = el('article', '', 'conjugation-entry');
  const infinitif = el('div', '', 'conjugation-infinitive');
  infinitif.append(el('h2', t('conjugation.infinitive'), 'conjugation-label'), pair(verb.infinitif));
  if (verb.description?.trim()) infinitif.append(el('p', verb.description, 'word-description'));
  article.append(infinitif);
  const group = el('details', '', 'conjugation-group');
  group.open = selectedId === verb.id;
  const groupSummary = el('summary', t('conjugation.forms'));
  const count = verb.temps.length;
  groupSummary.append(el('span', plural('conjugation.tenseCount',count), 'conjugation-group-count'));
  const matchedCount = (query.l1 || query.l2) ? verb.temps.filter(tense => matches(tense, query)).length : 0;
  if (matchedCount) {
    group.classList.add('conjugation-group-match');
    groupSummary.append(el('span', plural('conjugation.matchCount',matchedCount), 'conjugation-match-label'));
  }
  group.append(groupSummary);
  const list = el('div', '', 'conjugation-tenses');
  function renderTense(tense) {
    const card = el('details', '', 'conjugation-tense');
    const matched = !!(query.l1 || query.l2) && matches(tense, query);
    if (matched) card.classList.add('conjugation-match');
    const summary = el('summary', tenseNames.get(tense.tempsId));
    if (matched) summary.append(el('span', t('conjugation.match'), 'conjugation-match-label'));
    card.append(summary);
    const content = el('div', '', 'conjugation-tense-content');
    if(tense.paired){
      const rows=el('div','','conjugation-pronoun-pairs');
      tense.l1.forEach((value,i)=>rows.append(pair({l1:[value.trim()],l2:[tense.l2[i].trim()]})));
      content.append(rows);
    }else content.append(pair(tense));
    const examples = renderExample(tense.exemple);
    if (examples) content.append(examples);
    card.append(content);
    return card;
  }
  for(const g of tenseGroups){
    const forms=verb.temps.filter(tense=>tenseGroupIds.get(tense.tempsId)===g.id);
    if(!forms.length)continue;
    const section=el('details','','conjugation-category');
    const heading=el('summary',g.nom);
    heading.append(el('span',plural('conjugation.tenseCount',forms.length),'conjugation-group-count'));
    const found=!!(query.l1||query.l2)&&forms.some(tense=>matches(tense,query));
    if(found){section.open=true;section.classList.add('conjugation-group-match');}
    section.append(heading);
    const inner=el('div','','conjugation-tenses');
    for(const tense of forms)inner.append(renderTense(tense));
    section.append(inner);list.append(section);
  }
  for(const tense of verb.temps)if(!tenseGroupIds.has(tense.tempsId))list.append(renderTense(tense));
  if (!verb.temps.length) list.append(el('p', t('conjugation.emptyForms'), 'muted'));
  group.append(list);
  article.append(group);
  return article;
}
function render() {
  const total = results.length, pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  page = Math.max(1, Math.min(page, pageCount));
  const start = (page - 1) * PAGE_SIZE, end = Math.min(start + PAGE_SIZE, total);
  $('conjugation-count').textContent = total ? rangeLabel(plural('common.results',total),start,end) : t('common.zeroResults');
  const fragment = document.createDocumentFragment(), query = terms($('conjugation-search').value);
  for (const verb of results.slice(start, end)) fragment.append(renderVerb(verb, query));
  if (!total) fragment.append(el('p', t('conjugation.empty'), 'muted'));
  $('conjugation-results').replaceChildren(fragment);
  $('conjugation-pagination').hidden = pageCount <= 1;
  $('conjugation-page').textContent = t('common.page',{page:page,pages:pageCount});
  $('conjugation-prev').disabled = page === 1;
  $('conjugation-next').disabled = page === pageCount;
}
function search() {
  if (!verbs) return;
  selectedId = null;
  results = findConjugations(verbs, $('conjugation-search').value);
  page = 1;
  render();
}
function move(offset) {
  const target = page + offset;
  if (target < 1 || target > Math.ceil(results.length / PAGE_SIZE)) return;
  page = target;
  render();
  $('conjugation-count').scrollIntoView({block:'start'});
}
// Une seule requête partagée par les deux onglets. En cas d'échec, réessayable.
export function loadConjugations() {
  if (verbs) return Promise.resolve();
  if (loading) return loading;
  loading = (async () => {
    try {
      const validated = validateConjugations(await loadClassConjugations(), vocabulary);
      verbs = validated.verbes;
      tenseNames = validated.tenseNames;
      excludedTenseIds = validated.excludedTenseIds;
      tenseGroups=validated.tenseGroups;tenseGroupIds=validated.tenseGroupIds;
      linkedById = new Map(verbs.map(v => [v.id, v]));
    } finally { loading = null; }
  })();
  return loading;
}
export async function getConjugationData() {
  await loadConjugations();
  return {verbes:verbs,tenseNames,excludedTenseIds,tenseGroups,tenseGroupIds};
}
export async function openConjugation(wordId = null) {
  if (!bound) {
    $('conjugation-search').addEventListener('input', search);
    $('conjugation-prev').addEventListener('click', () => move(-1));
    $('conjugation-next').addEventListener('click', () => move(1));
    $('conjugation-retry').addEventListener('click', () => openConjugation());
    bound = true;
  }
  const alreadyLoaded = !!verbs;
  if (!alreadyLoaded) $('conjugation-count').textContent = t('conjugation.loading');
  $('conjugation-retry').hidden = true;
  try {
    await loadConjugations();
    if (wordId !== null) {
      const verb = linkedById.get(wordId);
      if (verb) {
        selectedId = wordId;
        $('conjugation-search').value = verb.infinitif.l2[0];
        results = [verb]; page = 1; render();
        $('conjugation-count').scrollIntoView({block:'start'});
        return;
      }
    }
    if (!alreadyLoaded || !$('conjugation-results').hasChildNodes()) search();
  } catch (error) {
    $('conjugation-count').textContent = t('conjugation.loadFailed',{error:error.message});
    $('conjugation-retry').hidden = false;
  }
}
