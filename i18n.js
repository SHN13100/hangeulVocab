import {APP_NAME,APP_ID,storagePath} from './app-config.js';
import {legacyPreferenceKey} from './legacy-compat.js';
// Interface localization is independent of the active class and its answer policies.
export const UI_LANGUAGES = Object.freeze(['fr', 'en']);
const FALLBACK = 'fr';
let locale = FALLBACK, messages = {}, fallbackMessages = {};
export const uiLanguage = () => locale;
export const preferenceKey = pathname => `${APP_ID}-ui-language:${storagePath(pathname)}`;
export function detectUILanguage(saved, preferences = []) {
  if (UI_LANGUAGES.includes(saved)) return saved;
  for (const language of preferences) {
    const base = String(language).toLowerCase().split('-')[0];
    if (UI_LANGUAGES.includes(base)) return base;
  }
  return FALLBACK;
}
function validCatalog(value) {
  if (!value || Array.isArray(value) || typeof value !== 'object' || !Object.keys(value).length || Object.values(value).some(v => typeof v !== 'string')) throw Error('Invalid translation catalog.');
  return value;
}
export function configureLocale(language, catalog, fallback = catalog) {
  if (!UI_LANGUAGES.includes(language)) throw Error('Unsupported interface language.');
  messages = validCatalog(catalog); fallbackMessages = validCatalog(fallback); locale = language;
}
async function readCatalog(language) {
  const response = await fetch(`./locales/${language}.json`);
  if (!response.ok) throw Error(`Translation catalog ${language}: HTTP ${response.status}`);
  return validCatalog(await response.json());
}
export async function initI18n() {
  let saved;
  try {
    const key=preferenceKey(location.pathname);
    saved=localStorage.getItem(key);
    if(saved==null){saved=localStorage.getItem(legacyPreferenceKey(location.pathname));if(UI_LANGUAGES.includes(saved))localStorage.setItem(key,saved);}
  } catch {}
  const requested = detectUILanguage(saved, globalThis.navigator?.languages ?? [globalThis.navigator?.language]);
  // Always load the reference catalog for per-key fallback.
  const fallback = await readCatalog(FALLBACK);
  let catalog = fallback, selected = requested;
  if (requested !== FALLBACK) {
    try { catalog = await readCatalog(requested); }
    catch (error) { console.warn('Interface language unavailable:', error); selected = FALLBACK; }
  }
  configureLocale(selected, catalog, fallback);
}
export function t(key, params = {}) {
  const value = Object.hasOwn(messages,key) ? messages[key] : Object.hasOwn(fallbackMessages,key) ? fallbackMessages[key] : key;
  return value.replace(/\{(\w+)\}/g, (match,name) => name==='appName' ? APP_NAME : Object.hasOwn(params,name) ? String(params[name]) : match);
}
// Preserve the existing French zero-count wording, and handle singular/plural in English.
export function plural(key, count, params = {}) {
  const category = count === 1 ? 'one' : 'other';
  return t(`${key}.${category}`, {...params,count});
}
export function rangeLabel(label,start,end,key='common.displayed') {
  return `${label} · ${plural(key,end-start,{start:start+1,end})}`;
}
export function applyTranslations(root = document) {
  root.documentElement.lang = locale;
  for (const node of root.querySelectorAll('[data-i18n]')) node.textContent = t(node.getAttribute('data-i18n'));
  for (const attr of ['placeholder','aria-label','title']) {
    for (const node of root.querySelectorAll(`[data-i18n-${attr}]`)) node.setAttribute(attr,t(node.getAttribute(`data-i18n-${attr}`)));
  }
}
export function changeUILanguage(language) {
  if (!UI_LANGUAGES.includes(language)) throw Error('Unsupported interface language.');
  localStorage.setItem(preferenceKey(location.pathname),language);
}
