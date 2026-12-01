// Display name may change; keep the technical identifier stable once published.
export const APP_NAME = 'Kongbu';
export const APP_ID = 'kongbu';
// Stable protocol command, independent of the application identity.
export const UPDATE_MESSAGE = 'SKIP_WAITING';
export const CACHE_HEADER = `X-${APP_ID}-Cache`;
export const storagePath = pathname => pathname.replace(/(?:index\.html)?$/, '');
