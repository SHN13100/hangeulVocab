import {t} from './i18n.js';
// Migrate only structural keys; NEVER replace text inside answers or variants.
const side = value => value === 'fr' ? 'l1' : value === 'ko' ? 'l2' : value;
const mode = value => value === 'conj-fr' ? 'conj-l1' : value === 'conj-ko' ? 'conj-l2' : side(value);
function renameKeys(value, rename) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error(t('error.backup'));
  const out = Object.create(null);
  for (const [key, val] of Object.entries(value)) {
    const next = rename(key);
    if (Object.hasOwn(out, next)) throw Error(t('error.backupConflict',{key:next}));
    out[next] = val;
  }
  return Object.fromEntries(Object.entries(out));
}
const scoreKey = key => key.replace(/^(\d+(?:\/\d+)?):(fr|ko)(?=:|$)/, (_,id,lang) => `${id}:${side(lang)}`);
function migrateSession(saved) {
  if (!saved || typeof saved !== 'object') return saved;
  const direction = q => q && typeof q === 'object' ? {...q,lang:side(q.lang)} : q;
  const scheduler = saved.scheduler;
  return {...saved,current:direction(saved.current),scheduler:scheduler && {...scheduler,
    queue:Array.isArray(scheduler.queue)?scheduler.queue.map(direction):scheduler.queue,
    ...(Array.isArray(scheduler.pending)?{pending:scheduler.pending.map(direction)}:{})
  }};
}
function sessionMap(value={}) {
  return Object.fromEntries(Object.entries(renameKeys(value, mode)).map(([k,v])=>[k,migrateSession(v)]));
}
export function migrateProgress(data) {
  if (!data || ![1,2,3].includes(data.version)) throw Error(t('error.backupVersion'));
  if (data.version===3) return data;
  return {...data,version:3,mode:mode(data.mode),stats:renameKeys(data.stats,scoreKey),
    conjugationStats:renameKeys(data.conjugationStats??{},scoreKey),
    sessions:sessionMap(data.sessions??{}),conjugationSessions:sessionMap(data.conjugationSessions??{})};
}
