import {APP_NAME,UPDATE_MESSAGE} from './app-config.js';
import {t,detectUILanguage,preferenceKey} from './i18n.js';
import {APP_VERSION} from './version.js';
import {usingCachedData} from './data-service.js';
// The recovery UI must work even when translation catalogs are unavailable.
// Only the essential PWA controls have embedded fallback text.
const RECOVERY_TEXT = {
  "fr": {
    "pwa.version": "Version {version}",
    "pwa.offline": "Mode hors connexion",
    "pwa.cachedData": "Données en cache",
    "pwa.updateReady": "Une nouvelle version est disponible.",
    "pwa.updateHelp": "Ta progression sera conservée.",
    "pwa.later": "Plus tard",
    "pwa.apply": "Mettre à jour",
    "pwa.updating": "Mise à jour en cours…",
    "pwa.updateFailed": "La mise à jour n’a pas abouti. Réessaie.",
    "pwa.saveFailed": "Impossible de sauvegarder ta progression. La mise à jour est suspendue."
  },
  "en": {
    "pwa.version": "Version {version}",
    "pwa.offline": "Offline mode",
    "pwa.cachedData": "Cached data",
    "pwa.updateReady": "A new version is available.",
    "pwa.updateHelp": "Your progress will be kept.",
    "pwa.later": "Later",
    "pwa.apply": "Update",
    "pwa.updating": "Updating…",
    "pwa.updateFailed": "The update did not complete. Please try again.",
    "pwa.saveFailed": "Unable to save your progress. The update has been paused."
  }
};
function recoveryLanguage(){
  let saved;
  try{saved=localStorage.getItem(preferenceKey(location.pathname));}catch{}
  return detectUILanguage(saved,globalThis.navigator?.languages??[globalThis.navigator?.language]);
}
function pwaText(key,params={}){
  const translated=t(key,params);
  if(translated!==key)return translated;
  return (RECOVERY_TEXT[recoveryLanguage()][key]??key).replace(/\{(\w+)\}/g,(match,name)=>Object.hasOwn(params,name)?String(params[name]):match);
}
// All devices use the same standard browser lifecycle events. No periodic checks.
export function initPWA({save=()=>true}={}){
  const $=id=>document.getElementById(id);
  const displayVersion=()=>{$('app-version').textContent=pwaText('pwa.version',{version:APP_VERSION});};
  displayVersion();
  // The DOM simulations for the engine do not implement browser lifecycle APIs.
  if(typeof window==='undefined')return displayVersion;
  const banner=$('pwa-update'),apply=$('pwa-update-apply'),later=$('pwa-update-later'),message=$('pwa-update-message'),connection=$('pwa-connection');
  const sw=navigator.serviceWorker;
  let registration=null,registering=null,checking=null,worker=null,alreadyActivated=false,dismissed=false,activating=false,reloading=false,activationTimer=null,lastCheck=0;
  let previousController=sw?.controller??null;
  let messageKey='pwa.updateReady';
  function setMessage(key){messageKey=key;message.textContent=pwaText(key);}
  const displayConnection=()=>{
    const offline=navigator.onLine===false,cached=usingCachedData();
    connection.hidden=!(offline||cached);
    $('pwa-connection-label').textContent=pwaText(offline?'pwa.offline':'pwa.cachedData');
  };
  function displayUpdate(){
    const available=!!worker||alreadyActivated;
    banner.hidden=!available||dismissed;
    document.body.classList.toggle('pwa-update-visible',!banner.hidden);
    apply.disabled=activating;later.disabled=activating;
  }
  function offer(waiting){
    if(waiting&&waiting!==worker){worker=waiting;dismissed=false;setMessage('pwa.updateReady');}
    displayUpdate();
  }
  function watch(reg){
    registration=reg;
    if(reg.waiting&&(sw.controller||reg.active))offer(reg.waiting);
    function watchInstalling(installing){
      if(!installing)return;
      function state(){
        if(installing.state==='installed'&&(sw.controller||reg.active))offer(reg.waiting||installing);
        if(installing.state==='redundant'&&worker===installing){worker=null;displayUpdate();}
      }
      installing.addEventListener('statechange',state);state();
    }
    reg.addEventListener('updatefound',()=>watchInstalling(reg.installing));
    watchInstalling(reg.installing);
    return reg;
  }
  async function getRegistration(){
    if(registration)return registration;
    if(!registering)registering=sw.register('./sw.js',{type:'module',updateViaCache:'none'}).then(watch).finally(()=>{registering=null;});
    return registering;
  }
  async function check({startup=false}={}){
    if(!sw||navigator.onLine===false||document.visibilityState==='hidden')return;
    // Visibility and focus often fire together. Coalesce only these event bursts.
    if(checking)return checking;
    if(!startup&&Date.now()-lastCheck<750)return;
    lastCheck=Date.now();
    dismissed=false;displayUpdate();
    checking=(async()=>{
      try{
        const wasRegistered=!!registration;
        const reg=await getRegistration();
        // register() itself checks the script on startup. Subsequent lifecycle events use update().
        if(wasRegistered)await reg.update();
        if(reg.waiting&&(sw.controller||reg.active))offer(reg.waiting);
      }catch(error){console.warn(`${APP_NAME} PWA update check:`,error);}
    })().finally(()=>{checking=null;});
    return checking;
  }
  function reload(){if(!reloading){reloading=true;clearTimeout(activationTimer);window.location.reload();}}
  function activationFailed(){activating=false;clearTimeout(activationTimer);setMessage('pwa.updateFailed');displayUpdate();}
  apply.addEventListener('click',()=>{
    if(activating||reloading)return;
    if(!save()){setMessage('pwa.saveFailed');return;}
    if(alreadyActivated){reload();return;}
    const waiting=registration?.waiting||worker;
    if(!waiting||waiting.state==='redundant'){activationFailed();return;}
    activating=true;setMessage('pwa.updating');displayUpdate();
    try{
      // Set the timeout before posting; only a one-shot guard, never a periodic check.
      activationTimer=setTimeout(activationFailed,15000);
      waiting.postMessage({type:UPDATE_MESSAGE});
    }catch{activationFailed();}
  });
  later.addEventListener('click',()=>{dismissed=true;displayUpdate();});
  sw?.addEventListener('controllerchange',()=>{
    const old=previousController;previousController=sw.controller;
    if(!previousController||previousController===old)return;
    if(activating){reload();return;}
    // First installation is not an update. A different tab may activate an update;
    // ask before reloading this tab so its current exercise is not interrupted.
    if(old){alreadyActivated=true;worker=null;dismissed=false;setMessage('pwa.updateReady');displayUpdate();}
  });
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){displayConnection();check();}});
  window.addEventListener('focus',()=>{displayConnection();check();});
  window.addEventListener('offline',displayConnection);
  window.addEventListener('online',()=>{displayConnection();lastCheck=0;check();});
  function refresh(){
    displayVersion();displayConnection();
    $('pwa-update-help').textContent=pwaText('pwa.updateHelp');
    apply.textContent=pwaText('pwa.apply');later.textContent=pwaText('pwa.later');
    setMessage(messageKey);displayUpdate();
  }
  refresh();
  if(sw)check({startup:true});
  return refresh;
}

