// Transitional identifiers from the original application. Keep these until old
// devices and progress exports have been migrated. Never rewrite learner text.
import {storagePath} from './app-config.js';
export const legacyProgressKeys = (pathname,id) => {
  const base='hangeul-revision:v2:'+storagePath(pathname);
  return [`${base}:class:${id}`,...(id===1?[base,base.replace(':v2:',':v1:')]:[])];
};
export const legacyPreferenceKey = pathname => 'hangeul-ui-language:'+storagePath(pathname);
export const legacyCachePrefix = scope => `hangeul:${scope}:`;
export const LEGACY_UPDATE_MESSAGE = 'HANGEUL_SKIP_WAITING';
export const LEGACY_SNAPSHOT_PATH = './data/__hangeul_snapshot__.json';
export const LEGACY_CACHE_HEADER = 'X-Hangeul-Cache';
