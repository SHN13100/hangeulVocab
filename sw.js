import {APP_ID,APP_NAME,UPDATE_MESSAGE,CACHE_HEADER} from './app-config.js';
import {APP_VERSION} from './version.js';
import {DATA_NAMES,SNAPSHOT_PATH,fetchSnapshot,validateSnapshot} from './data-snapshot.js';
const SCOPE=self.registration.scope;
const PREFIX=`${APP_ID}:${SCOPE}:`;
const CACHE=`${PREFIX}v${APP_VERSION}`;
const url=path=>new URL(path,SCOPE).href;
const HOME=url('./'),INDEX=url('./index.html'),SNAPSHOT=url(SNAPSHOT_PATH);
const ASSETS=[
  './index.html','./style.css','./app.js','./engine.js','./i18n.js','./locales/fr.json','./locales/en.json',
  './revision.js','./class-context.js','./data-service.js','./data-snapshot.js','./languages.js',
  './conjugation.js','./conjugation-training.js','./pwa.js','./version.js','./app-config.js','./manifest.webmanifest',
  './icons/icon-180.png','./icons/icon-192.png','./icons/icon-512.png','./icons/icon-1024.png'
].map(url);
const KNOWN=new Set(ASSETS), DATA_PATHS=new Map(DATA_NAMES.map(name=>[url(`./data/${name}.json`),name]));
const json=(data,fallback=false)=>new Response(JSON.stringify(data),{headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',[CACHE_HEADER]:fallback?'fallback':'fresh'}});
const unavailable=()=>new Response(`${APP_NAME} resources unavailable`,{status:503,headers:{'Cache-Control':'no-store'}});
async function saveSnapshot(cache){
  const data=await fetchSnapshot(fetch,SCOPE);
  // A single Cache.put is the commit point. A failed network/validation/write leaves the prior snapshot intact.
  await cache.put(SNAPSHOT,json(data));
  return data;
}
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(CACHE);
  // Shell is pinned to the worker version. A failed install never activates.
  await cache.addAll(ASSETS.map(asset=>new Request(asset,{cache:'reload'})));
  await saveSnapshot(cache);
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  // Only caches for this project/scope. Keep the new cache.
  const names=await caches.keys();
  await Promise.all(names.filter(name=>name.startsWith(PREFIX)&&name!==CACHE).map(name=>caches.delete(name)));
  await self.clients.claim();
})()));
self.addEventListener('message',event=>{
  // v30 transition only: accept commands from already loaded v28/v29 clients.
  const type=event.data?.type;
  if(type===UPDATE_MESSAGE||type==='MEMOA_SKIP_WAITING'||type==='KONGBU_SKIP_WAITING')event.waitUntil(self.skipWaiting());
});
let refreshing=null;
function snapshotResponse(){
  if(!refreshing)refreshing=(async()=>{
    const cache=await caches.open(CACHE);
    try{return json(await saveSnapshot(cache));}
    catch(error){
      console.warn(`${APP_NAME} snapshot refresh failed:`,error);
      try{const saved=await cache.match(SNAPSHOT);if(saved)return json(validateSnapshot(await saved.json()),true);}catch(e){console.warn(`${APP_NAME} snapshot invalid:`,e);}
      return unavailable();
    }
  })().finally(()=>{refreshing=null;});
  return refreshing.then(r=>r.clone());
}
self.addEventListener('fetch',event=>{
  const request=event.request;
  if(request.method!=='GET')return;
  const requested=new URL(request.url);requested.search='';
  const path=requested.href;
  const navigation=request.mode==='navigate'&&(path===HOME||path===INDEX);
  if(path===SNAPSHOT){event.respondWith(snapshotResponse());return;}
  // Individual data URLs also serve the committed snapshot.
  // Do not update these one by one: they always come from the committed snapshot.
  if(DATA_PATHS.has(path)){
    event.respondWith((async()=>{const cache=await caches.open(CACHE),saved=await cache.match(SNAPSHOT);if(!saved)return unavailable();return json((await saved.json())[DATA_PATHS.get(path)]);})());return;
  }
  if(!navigation&&!KNOWN.has(path))return;
  // Never mix new scripts/CSS/catalogs with the currently running shell.
  event.respondWith((async()=>{const cache=await caches.open(CACHE);return await cache.match(navigation?INDEX:path)||unavailable();})());
});
