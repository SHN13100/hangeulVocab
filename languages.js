import {currentClass} from "./class-context.js";
export const SIDES = Object.freeze(['l1', 'l2']);
export function languagePolicy(side) {
  const activeClass = currentClass();
  if (!activeClass) throw new Error('No active class.');
  if (!SIDES.includes(side)) throw new Error(`Unknown side: ${side}`);
  return activeClass[side];
}
export function languageCode(side) { return languagePolicy(side).code ?? ''; }
export function languageName(side) { return languagePolicy(side).name; }
export function directionLabel(side) { const other=side==='l1'?'l2':'l1'; return `${languageName(side)} → ${languageName(other)}`; }
// Normalisation configurable : ne pas confondre par défaut les accents dans les autres langues.
export function normalizeText(text, policy) {
  let value=text.normalize('NFC').trim().replace(/\s+/gu,' ').replace(/[’‘]/gu,"'");
  if(policy.ignoreCase) value=policy.code ? value.toLocaleLowerCase(policy.code) : value.toLowerCase();
  if(policy.ignoreAccents) value=value.normalize('NFD').replace(/\p{M}/gu,'').replace(/œ/gu,'oe').replace(/æ/gu,'ae').replace(/Œ/gu,'OE').replace(/Æ/gu,'AE');
  return value;
}
// Only answer comparison ignores sentence punctuation. Keep meaningful internal
// apostrophes, hyphens and numeric separators (e.g. 1.5 is not 15).
export function normalizeAnswerText(text, policy) {
  const value = normalizeText(text, policy);
  const stripped = value.replace(/\p{P}/gu, (punct, offset, source) => {
    const before = source.slice(0, offset), after = source.slice(offset + punct.length);
    if (/^['\-‐‑]$/u.test(punct) && /[\p{L}\p{N}\p{M}]$/u.test(before) && /^[\p{L}\p{N}\p{M}]/u.test(after)) return punct;
    if (/^[.,]$/u.test(punct) && /\p{N}$/u.test(before) && /^\p{N}/u.test(after)) return punct;
    return '';
  }).trim().replace(/\s+/gu, ' ');
  // Punctuation alone can itself be the material being studied.
  return stripped || value;
}
