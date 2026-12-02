import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {APP_VERSION} from './version.js';
import {DATA_NAMES,SNAPSHOT_PATH,validateSnapshot} from './data-snapshot.js';
const scope='https://example.test/kongbu/',url=p=>new URL(p,scope).href;
const prefix=`kongbu:${scope}:`,cacheName=prefix+'v'+APP_VERSION,snapshotURL=url(SNAPSHOT_PATH);
const policy=name=>({name,ignoreCase:true,ignoreAccents:false});
const cls=(id,name)=>({id,name,l1:policy('Question'),l2:policy('Answer'),features:{vocabulary:true,conjugation:true,revision:true}});
const dataset={exclusions:[],classes:[cls(1,'One'),cls(2,'Two')],vocabulary:[{id:1,classId:1,conjugable:true,l1:['A'],l2:['B']},{id:2,classId:2,conjugable:false,l1:['C'],l2:['D']}],conjugations:{temps:[{id:1,classId:1,nom:'Present'}],conjugaisons:[{wordId:1,temps:[{tempsId:1,l1:['a'],l2:['b']}]}]},revision:{categories:[{id:1,classId:2,nom:'Test'}],fiches:[{id:1,classId:2,categoryId:1,titre:'T',content:'<p>Text</p>'}]}};
let source=structuredClone(dataset),offline=false,failName=null,failPut=false,networkCount=0,claimCount=0,skipCount=0,blockAsset=null;
class MemoryCache{
  constructor(){this.entries=new Map();}
  async addAll(requests){const pairs=await Promise.all(requests.map(async req=>{const r=await fetch(req);if(!r.ok)throw Error('Asset failure');return [req.url,r];}));for(const [key,r] of pairs)this.entries.set(key,r.clone());}
  async put(key,r){if(failPut)throw Error('disk failure');this.entries.set(typeof key==='string'?key:key.url,r.clone());}
  async match(key){return this.entries.get(typeof key==='string'?key:key.url)?.clone();}
}
const cacheStore=new Map();globalThis.caches={async open(name){if(!cacheStore.has(name))cacheStore.set(name,new MemoryCache());return cacheStore.get(name);},async keys(){return [...cacheStore.keys()];},async delete(name){return cacheStore.delete(name);}};
globalThis.fetch=async input=>{networkCount++;if(offline)throw Error('offline');const address=typeof input==='string'?input:input.url;const name=DATA_NAMES.find(n=>address===url(`data/${n}.json`));if(name){if(name===failName)return new Response('Error',{status:503});return Response.json(source[name]);}if(address===blockAsset)return new Response('missing',{status:404});return new Response('shell '+address);};
const handlers=new Map();globalThis.self={registration:{scope},clients:{async claim(){claimCount++;}},async skipWaiting(){skipCount++;},addEventListener:(name,fn)=>handlers.set(name,fn)};
function lifecycle(type,data){let promise;handlers.get(type)({data,waitUntil:p=>{promise=p;}});return promise;}
function request(path,mode='cors',method='GET'){let promise;handlers.get('fetch')({request:{url:url(path),mode,method},respondWith:p=>{promise=p;}});return promise;}
await import('./sw.js');
await caches.open(prefix+'v24');await caches.open('another-project');await caches.open('kongbu:https://example.test/other/:v26');
await lifecycle('install');assert.equal(skipCount,0);assert.equal(claimCount,0);
const cache=await caches.open(cacheName);assert.deepEqual(await (await cache.match(snapshotURL)).json(),dataset);
assert.ok(await cache.match(url('version.js')));assert.ok(await cache.match(url('app-config.js')));assert.equal(await cache.match(url('legacy-compat.js')),undefined);assert.equal(await cache.match(url('progress-migration.js')),undefined);assert.ok(await cache.match(url('locales/en.json')));assert.ok(await cache.match(url('pwa.js')));
await lifecycle('message',{type:'other'});assert.equal(skipCount,0);
await lifecycle('message',null);assert.equal(skipCount,0);
await lifecycle('message',{type:'OTHER_SKIP_WAITING'});assert.equal(skipCount,0);
await lifecycle('message',{type:'SKIP_WAITING'});assert.equal(skipCount,1);
await lifecycle('activate');assert.equal(claimCount,1);assert.deepEqual((await caches.keys()).sort(),['another-project','kongbu:https://example.test/other/:v26',cacheName].sort());
// Online: content refresh is independent of the pinned application version.
source.classes.push(cls(3,'Three'));source.vocabulary.push({id:3,classId:3,conjugable:false,l1:['E'],l2:['F']});
const before=networkCount;const [r1,r2]=await Promise.all([request(SNAPSHOT_PATH),request(SNAPSHOT_PATH)]);assert.equal(networkCount-before,DATA_NAMES.length);assert.deepEqual(await r1.json(),source);assert.deepEqual(await r2.json(),source);assert.equal(r1.headers.get('X-Kongbu-Cache'),'fresh');
source.exclusions=[{wordId:1,classId:1}];await request(SNAPSHOT_PATH);
const committed=structuredClone(source);
// An invalid relation, missing resource, or write error cannot publish a partial snapshot.
source.vocabulary[0].classId=999;let response=await request(SNAPSHOT_PATH);assert.equal(response.headers.get('X-Kongbu-Cache'),'fallback');assert.deepEqual(await response.json(),committed);
source=structuredClone(committed);source.revision.fiches[0].categoryId=999;response=await request(SNAPSHOT_PATH);assert.deepEqual(await response.json(),committed);
source=structuredClone(committed);source.exclusions=[{wordId:1,classId:2}];response=await request(SNAPSHOT_PATH);assert.deepEqual(await response.json(),committed);
source=structuredClone(committed);failName='exclusions';response=await request(SNAPSHOT_PATH);assert.deepEqual(await response.json(),committed);failName=null;
source.classes[0].name='Changed';failPut=true;response=await request(SNAPSHOT_PATH);assert.deepEqual(await response.json(),committed);failPut=false;
// Offline shell, navigation with class query, both catalogs, all classes and data are cached.
offline=true;response=await request(SNAPSHOT_PATH);assert.equal(response.headers.get('X-Kongbu-Cache'),'fallback');assert.deepEqual(await response.json(),committed);
for(const path of ['./?class=2','./index.html?class=1'])assert.equal(await (await request(path,'navigate')).text(),'shell '+url('index.html'));
for(const path of ['app.js','style.css','locales/fr.json','locales/en.json','icons/logo.svg'])assert.equal(await (await request(path)).text(),'shell '+url(path));
assert.equal(await (await request('icons/favicon-v2.png')).text(),'shell '+url('icons/favicon-v2.png'));
// Installed icons use a visual revision independent of the shell version.
const manifest=JSON.parse(readFileSync(new URL('./manifest.webmanifest',import.meta.url),'utf8'));
assert.equal(manifest.id,'./');assert.equal(manifest.start_url,'./');assert.equal(manifest.scope,'./');
assert.equal(await (await request('manifest.webmanifest')).text(),'shell '+url('manifest.webmanifest'));
const html=readFileSync(new URL('./index.html',import.meta.url),'utf8');
assert.match(html,/<link rel="manifest" href="\.\/manifest\.webmanifest">/);
const favicon=html.match(/<link rel="icon" type="image\/png" sizes="64x64" href="([^"]+)">/)[1];
assert.match(favicon,/^\.\/icons\/favicon-v[1-9]\d*\.png$/);
const png=readFileSync(new URL(favicon,import.meta.url));
assert.equal(png.readUInt32BE(16),64);assert.equal(png.readUInt32BE(20),64);
assert.ok(await cache.match(url(favicon)));
assert.equal(await (await request(favicon)).text(),'shell '+url(favicon));
const apple=html.match(/<link rel="apple-touch-icon" href="([^"]+)">/)[1];
assert.deepEqual(manifest.icons.map(({sizes,purpose})=>({sizes,purpose})),[{sizes:'192x192',purpose:'any'},{sizes:'512x512',purpose:'any'},{sizes:'1024x1024',purpose:'maskable'}]);
const iconURLs=[apple,...manifest.icons.map(icon=>icon.src)];
const revisions=new Set();
for(const iconPath of iconURLs){
  const icon=new URL(iconPath,scope),revision=icon.searchParams.get('v');
  assert.match(revision??'',/^[1-9]\d*$/);revisions.add(revision);
  icon.search='';
  assert.ok(await cache.match(icon.href));
  assert.equal(await (await request(iconPath)).text(),'shell '+icon.href);
}
assert.equal(revisions.size,1);

assert.deepEqual(await (await request('data/vocabulary.json')).json(),committed.vocabulary);
assert.deepEqual(await (await request('data/exclusions.json')).json(),committed.exclusions);
assert.equal(request('admin-local/server.py'),undefined);assert.equal(request('app.js','cors','POST'),undefined);
// A return to connectivity refreshes content without needing a new shell.
offline=false;response=await request(SNAPSHOT_PATH);assert.equal(response.headers.get('X-Kongbu-Cache'),'fresh');assert.deepEqual(await response.json(),source);
assert.deepEqual(validateSnapshot(source),source);
// Failed installation must not claim clients or activate itself.
blockAsset=url('style.css');await assert.rejects(lifecycle('install'));assert.equal(skipCount,1);assert.equal(claimCount,1);
console.log('PWA cache: complete installation, explicit activation, scoped cleanup, online refresh, coalescing, invalid data/network/write fallback, offline multi-class navigation and recovery: OK');
