// Display name may change; keep the technical identifier stable once published.
export const APP_NAME = 'Memoa';
export const APP_ID = 'memoa';
export const UPDATE_MESSAGE = `${APP_ID.toUpperCase()}_SKIP_WAITING`;
export const CACHE_HEADER = 'X-Memoa-Cache';
export const storagePath = pathname => pathname.replace(/(?:index\.html)?$/, '');
