import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {APP_VERSION} from './version.js';

// A waiting worker must be actionable before (and after failure of) app initialization.
class Element extends EventTarget {
  constructor(){super();this.hidden=true;this.disabled=false;this.textContent='';this.value='';}
  click(){this.dispatchEvent(new Event('click'));}
}
function browser(language){
  const elements=new Map();const $=id=>{if(!elements.has(id))elements.set(id,new Element());return elements.get(id);};
  const document=new EventTarget();document.getElementById=$;document.visibilityState='visible';document.body={classList:{toggle(){}}};document.documentElement={};document.querySelectorAll=()=>[];const favicon={href:'./icons/favicon-v2.png'};document.querySelector=selector=>selector==='link[rel="icon"]'?favicon:null;
  const window=new EventTarget();let reloads=0,registers=0,writes=0,posted=0;
  const location={pathname:'/kongbu/',search:'?class=1',reload:()=>reloads++};window.location=location;
  const sw=new EventTarget(),reg=new EventTarget(),active={state:'activated'},waiting={state:'installed',postMessage(msg){assert.deepEqual(msg,{type:'SKIP_WAITING'});posted++;}};
  sw.controller=active;reg.active=active;reg.waiting=waiting;reg.installing=null;reg.update=async()=>{};sw.register=async()=>{registers++;return reg;};
  Object.assign(globalThis,{document,window,location,localStorage:{getItem:()=>null,setItem:()=>{writes++;}}});
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:{onLine:true,languages:[language],serviceWorker:sw}});
  return {$,sw,reg,waiting,favicon,activate(){reg.waiting=null;sw.controller=waiting;waiting.state='activated';sw.dispatchEvent(new Event('controllerchange'));},counts:()=>({reloads,registers,writes,posted})};
}
const settle=()=>new Promise(resolve=>setImmediate(resolve));
const originalError=console.error;console.error=()=>{};
try{
  const b=browser('en-US');let rejectCatalog;
  globalThis.fetch=async url=>{assert.equal(url,'./locales/fr.json');return await new Promise((resolve,reject)=>{rejectCatalog=reject;});};
  await import('./app.js?catalog-failure');await settle();
  // The pending catalog cannot block the worker, and fallback labels are readable.
  assert.equal(b.counts().registers,1);assert.equal(b.$('pwa-update').hidden,false);
  assert.equal(b.$('pwa-update-apply').textContent,'Update');assert.equal(b.$('pwa-update-later').textContent,'Later');
  assert.equal(b.$('app-version').textContent,`Version ${APP_VERSION}`);
  assert.equal(b.favicon.href,'./icons/favicon-v2.png');
  assert.equal(b.$('pwa-update-message').textContent,'A new version is available.');
  rejectCatalog(Error('Catalog unavailable'));await settle();
  assert.match(b.$('status').textContent,/Unable to load translations/);assert.equal(b.$('ui-language').disabled,true);
  assert.equal(b.$('pwa-update').hidden,false);
  b.$('pwa-update-apply').click();b.activate();assert.deepEqual(b.counts(),{reloads:1,registers:1,writes:0,posted:1});
  // An unavailable snapshot is also recoverable, with actual catalog translations.
  const c=browser('fr-FR');const fr=JSON.parse(readFileSync(new URL('./locales/fr.json',import.meta.url)));
  globalThis.fetch=async url=>url==='./locales/fr.json'?{ok:true,json:async()=>fr}:{ok:false,status:503};
  await import('./app.js?data-failure');await settle();await settle();
  assert.equal(c.counts().registers,1);assert.equal(c.$('pwa-update').hidden,false);assert.equal(c.$('pwa-update-apply').textContent,'Mettre à jour');
  assert.equal(c.$('ui-language').disabled,false);assert.equal(c.$('status').hidden,false);
  c.$('pwa-update-apply').click();c.activate();assert.deepEqual(c.counts(),{reloads:1,registers:1,writes:0,posted:1});
  console.log('PWA recovery: pending/failed catalog, fallback labels, failed snapshot, safe activation without overwriting progress: OK');
}finally{console.error=originalError;}
