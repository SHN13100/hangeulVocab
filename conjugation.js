import {normalize} from './engine.js';

const PAGE_SIZE = 10;
const $ = id => document.getElementById(id);
const languages = ['fr', 'ko'];
let vocabulary = [], linkedById = new Map(), selectedId = null;
let verbs = null, tenseNames = new Map(), loading = null, bound = false, page = 1, results = [];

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
export function validateConjugations(data, words) {
  if (!data || !Array.isArray(data.temps) || !Array.isArray(data.conjugaisons)) {
    throw Error('Format attendu : temps et conjugaisons. Lance la migration du JSON.');
  }
  const types = new Map(), byId = new Map(words.map(w => [w.id, w]));
  for (const type of data.temps) {
    if (!type || !Number.isSafeInteger(type.id) || type.id < 1 || types.has(type.id) ||
        typeof type.nom !== 'string' || !type.nom.trim()) {
      throw Error('Temps invalide ou identifiant dupliqué : ' + (type?.id ?? '?'));
    }
    types.set(type.id, type.nom.trim());
  }
  const ids = new Set(), joined = [];
  for (const entry of data.conjugaisons) {
    if (!entry || !byId.has(entry.wordId) || ids.has(entry.wordId) || !Array.isArray(entry.temps)) {
      throw Error('Référence de mot inconnue, dupliquée ou invalide : ' + (entry?.wordId ?? '?'));
    }
    ids.add(entry.wordId);
    const seen = new Set(), normalized = [];
    for (const tense of entry.temps) {
      if (!validForms(tense) || !types.has(tense.tempsId) || seen.has(tense.tempsId) ||
          !validateExample(tense.exemple)) {
        throw Error('Conjugaison invalide, temps inconnu ou dupliqué pour le mot ' + entry.wordId + '.');
      }
      seen.add(tense.tempsId);
      const fr = (tense.fr ?? []).filter(s => s.trim()), ko = (tense.ko ?? []).filter(s => s.trim());
      if(fr.length || ko.length) normalized.push({...tense,fr,ko});
    }
    const word = byId.get(entry.wordId);
    joined.push({id: word.id, description: word.description, infinitif: word, temps: normalized});
  }
  return {verbes: joined, tenseNames: types};
}
function terms(query) {
  // Les apostrophes typographiques et droites sont équivalentes dans la recherche.
  const text = query.replace(/[’‘]/g, "'");
  return {fr: normalize(text, 'fr'), ko: normalize(text, 'ko')};
}
function matches(forms, query) {
  return languages.some(lang => forms[lang].some(s => normalize(s.replace(/[’‘]/g, "'"), lang).includes(query[lang])));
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
    const line = el('p', value); line.lang = lang; box.append(line);
  }
  return box;
}
function pair(forms) {
  const row = el('div', '', 'conjugation-pair');
  const fr = el('span', forms.fr.join(' · ') || '—');
  fr.lang = 'fr';
  const kr = el('span', forms.ko.join(' · ') || '—', 'ko');
  kr.lang = 'ko';
  row.append(fr, kr);
  return row;
}
function renderVerb(verb, query) {
  const article = el('article', '', 'conjugation-entry');
  const infinitif = el('div', '', 'conjugation-infinitive');
  infinitif.append(el('h2', 'Infinitif', 'conjugation-label'), pair(verb.infinitif));
  if (verb.description?.trim()) infinitif.append(el('p', verb.description, 'word-description'));
  article.append(infinitif);
  const group = el('details', '', 'conjugation-group');
  group.open = selectedId === verb.id;
  const groupSummary = el('summary', 'Conjugaisons');
  const count = verb.temps.length;
  groupSummary.append(el('span', `${count} temps`, 'conjugation-group-count'));
  const matchedCount = (query.fr || query.ko) ? verb.temps.filter(tense => matches(tense, query)).length : 0;
  if (matchedCount) {
    group.classList.add('conjugation-group-match');
    groupSummary.append(el('span', `${matchedCount} correspondance${matchedCount > 1 ? 's' : ''}`, 'conjugation-match-label'));
  }
  group.append(groupSummary);
  const list = el('div', '', 'conjugation-tenses');
  for (const tense of verb.temps) {
    const card = el('details', '', 'conjugation-tense');
    const matched = !!(query.fr || query.ko) && matches(tense, query);
    if (matched) card.classList.add('conjugation-match');
    const summary = el('summary', tenseNames.get(tense.tempsId));
    if (matched) summary.append(el('span', 'Correspondance', 'conjugation-match-label'));
    card.append(summary);
    const content = el('div', '', 'conjugation-tense-content');
    content.append(pair(tense));
    const examples = renderExample(tense.exemple);
    if (examples) content.append(examples);
    card.append(content);
    list.append(card);
  }
  if (!verb.temps.length) list.append(el('p', 'Aucune conjugaison renseignée.', 'muted'));
  group.append(list);
  article.append(group);
  return article;
}
function render() {
  const total = results.length, pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  page = Math.max(1, Math.min(page, pageCount));
  const start = (page - 1) * PAGE_SIZE, end = Math.min(start + PAGE_SIZE, total);
  $('conjugation-count').textContent = total ? `${total} résultat${total === 1 ? '' : 's'} · ${start + 1}–${end} affiché${end - start === 1 ? '' : 's'}` : '0 résultat';
  const fragment = document.createDocumentFragment(), query = terms($('conjugation-search').value);
  for (const verb of results.slice(start, end)) fragment.append(renderVerb(verb, query));
  if (!total) fragment.append(el('p', 'Aucun verbe trouvé.', 'muted'));
  $('conjugation-results').replaceChildren(fragment);
  $('conjugation-pagination').hidden = pageCount <= 1;
  $('conjugation-page').textContent = `Page ${page} / ${pageCount}`;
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
      const response = await fetch('./data/conjugations.json');
      if (!response.ok) throw Error(`HTTP ${response.status}`);
      const validated = validateConjugations(await response.json(), vocabulary);
      verbs = validated.verbes;
      tenseNames = validated.tenseNames;
      linkedById = new Map(verbs.map(v => [v.id, v]));
    } finally { loading = null; }
  })();
  return loading;
}
export async function getConjugationData() {
  await loadConjugations();
  return {verbes:verbs,tenseNames};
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
  if (!alreadyLoaded) $('conjugation-count').textContent = 'Chargement des conjugaisons…';
  $('conjugation-retry').hidden = true;
  try {
    await loadConjugations();
    if (wordId !== null) {
      const verb = linkedById.get(wordId);
      if (verb) {
        selectedId = wordId;
        $('conjugation-search').value = verb.infinitif.ko[0];
        results = [verb]; page = 1; render();
        $('conjugation-count').scrollIntoView({block:'start'});
        return;
      }
    }
    if (!alreadyLoaded || !$('conjugation-results').hasChildNodes()) search();
  } catch (error) {
    $('conjugation-count').textContent = 'Impossible de charger les conjugaisons : ' + error.message;
    $('conjugation-retry').hidden = false;
  }
}
