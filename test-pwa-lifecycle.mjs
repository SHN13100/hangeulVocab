import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {configureLocale} from './i18n.js';
import {initPWA} from './pwa.js';
import {APP_VERSION} from './version.js';
configureLocale('fr',JSON.parse(readFileSync(new URL('./locales/fr.json',import.meta.url))));
class Element extends EventTarget{constructor(){super();this.hidden=true;this.disabled=false;this.textContent='';}click(){this.dispatchEvent(new Event('click'));}}
const elements=new Map();const $=id=>{if(!elements.has(id))elements.set(id,new Element());return elements.get(id);};
const doc=new EventTarget();doc.getElementById=$;const favicon={href:'./icons/favicon-v2.png'};doc.querySelector=selector=>selector==='link[rel="icon"]'?favicon:null;doc.visibilityState='visible';doc.body={classList:{toggle(){}}};globalThis.document=doc;
const win=new EventTarget();let reloads=0;win.location={reload:()=>reloads++};globalThis.window=win;
const sw=new EventTarget(),reg=new EventTarget(),first={state:'activated'};let registers=0,updates=0,saves=0,saveOK=true,posted=0;sw.controller=first;reg.active=first;reg.waiting=null;reg.installing=null;reg.update=async()=>{updates++;};sw.register=async (path,options)=>{registers++;assert.equal(path,'./sw.js');assert.equal(options.updateViaCache,'none');assert.equal(options.type,'module');return reg;};
const nav={serviceWorker:sw,onLine:true};Object.defineProperty(globalThis,'navigator',{configurable:true,value:nav});
const settle=()=>new Promise(r=>setImmediate(r));const realNow=Date.now;let time=1000;Date.now=()=>time;
function event(target,name){target.dispatchEvent(new Event(name));}
function foreground(){time+=1000;doc.visibilityState='visible';event(doc,'visibilitychange');event(win,'focus');}
try{
  initPWA({save:()=>{saves++;return saveOK;}});await settle();assert.equal(registers,1);assert.equal(updates,0);assert.equal(favicon.href,'./icons/favicon-v2.png');assert.match($('app-version').textContent,new RegExp(String(APP_VERSION)));assert.equal($('pwa-update').hidden,true);
  doc.visibilityState='hidden';time+=1000;event(doc,'visibilitychange');await settle();assert.equal(updates,0);
  foreground();await settle();assert.equal(updates,1);
  nav.onLine=false;event(win,'offline');assert.equal($('pwa-connection').hidden,false);foreground();await settle();assert.equal(updates,1);
  nav.onLine=true;event(win,'online');await settle();assert.equal(updates,2);assert.equal($('pwa-connection').hidden,true);
  const waiting=new EventTarget();waiting.state='installing';waiting.postMessage=msg=>{assert.equal(msg.type,'SKIP_WAITING');posted++;};reg.installing=waiting;event(reg,'updatefound');waiting.state='installed';reg.waiting=waiting;event(waiting,'statechange');assert.equal($('pwa-update').hidden,false);
  $('pwa-update-later').click();assert.equal($('pwa-update').hidden,true);foreground();await settle();assert.equal($('pwa-update').hidden,false);
  saveOK=false;$('pwa-update-apply').click();assert.equal(posted,0);assert.equal(reloads,0);assert.match($('pwa-update-message').textContent,/sauvegarder/);
  saveOK=true;$('pwa-update-apply').click();assert.equal(saves,2);assert.equal(posted,1);assert.equal(reloads,0);assert.equal($('pwa-update-apply').disabled,true);
  reg.waiting=null;sw.controller=waiting;waiting.state='activated';event(sw,'controllerchange');assert.equal(reloads,1);event(sw,'controllerchange');assert.equal(reloads,1);
  console.log('PWA lifecycle: startup, foreground/focus coalesced, reconnect, offline indicator, waiting/dismiss, save guard, explicit activation and single reload: OK');
}finally{Date.now=realNow;}
