import {normalize} from './engine.js';
const PAGE_SIZE = 10;
const $ = id => document.getElementById(id);
const norm = text => normalize(text, 'fr');
const tags = new Set('p div span h2 h3 h4 h5 h6 strong b em i u s mark small sub sup br hr ul ol li dl dt dd blockquote pre code table caption thead tbody tfoot tr th td'.split(' '));
const blocked = new Set('script style iframe object embed svg math template link meta base noscript form input button select textarea img video audio source'.split(' '));
const classes = new Set('rule example highlight warning tip formula comparison'.split(' '));
const blocks = new Set('p div h2 h3 h4 h5 h6 br hr ul ol li dl dt dd blockquote pre table caption thead tbody tfoot tr th td'.split(' '));
function el(tag, text='', cls='') {const n=document.createElement(tag);n.textContent=text;if(cls)n.className=cls;return n;}
// Parse in an inert template, then reconstruct only permitted HTML and attributes.
// Never insert the supplied HTML directly into the live document.
export function prepareContent(html) {
  const template=document.createElement('template');template.innerHTML=html;
  const fragment=document.createDocumentFragment();
  const text=[];
  function copy(source,target){
    if(source.nodeType===3){target.append(document.createTextNode(source.textContent));text.push(source.textContent);return;}
    if(source.nodeType!==1||source.namespaceURI!=='http://www.w3.org/1999/xhtml')return;
    const tag=source.localName;
    if(blocked.has(tag))return;
    if(!tags.has(tag)){for(const child of source.childNodes)copy(child,target);return;}
    if(blocks.has(tag))text.push(' ');
    const n=document.createElement(tag);
    const allowed=(source.getAttribute('class')||'').split(/\s+/).filter(c=>classes.has(c));
    if(allowed.length)n.className=allowed.join(' ');
    const lang=source.getAttribute('lang');if(lang&&/^[a-z]{2,3}(?:-[a-zA-Z0-9]{2,8})*$/.test(lang))n.lang=lang;
    if(tag==='td'||tag==='th')for(const attr of ['colspan','rowspan']){const value=source.getAttribute(attr);if(value&&/^[1-9]\d?$/.test(value))n.setAttribute(attr,value);}
    for(const child of source.childNodes)copy(child,n);
    target.append(n);if(blocks.has(tag))text.push(' ');
  }
  for(const child of template.content.childNodes)copy(child,fragment);
  return {fragment,text:text.join('').replace(/\s+/gu,' ').trim()};
}
export function validateRevision(data, prepare=prepareContent){
  if(!data||!Array.isArray(data.categories)||!Array.isArray(data.fiches))throw Error('Format attendu : categories et fiches.');
  const categories=new Map(), ids=new Set();
  const validId=id=>Number.isSafeInteger(id)&&id>0;
  for(const c of data.categories){if(!c||!validId(c.id)||categories.has(c.id)||typeof c.nom!=='string'||!c.nom.trim())throw Error('Catégorie invalide ou dupliquée.');categories.set(c.id,c.nom.trim());}
  const fiches=data.fiches.map(f=>{
    if(!f||!validId(f.id)||ids.has(f.id)||typeof f.titre!=='string'||!f.titre.trim()||typeof f.content!=='string'||!f.content.trim()|| (f.description!==undefined&&typeof f.description!=='string') || (f.categoryId!=null&&!categories.has(f.categoryId)))throw Error('Fiche invalide ou catégorie inconnue : '+(f?.id??'?'));
    ids.add(f.id);const content=prepare(f.content);const category=categories.get(f.categoryId)||'';
    return {...f,category,fragment:content.fragment,search:norm([f.titre,f.description||'',category,content.text].join(' '))};
  });
  return {categories,fiches};
}
export function findRevision(data,query,category='all'){
  const q=norm(query);
  return data.fiches.filter(f=>(category==='all'||(category==='none'?f.categoryId==null:f.categoryId===category))&&f.search.includes(q));
}
let data=null,loading=null,bound=false,page=1,category='all',results=[];
const openIds=new Set();
function bind(){
  if(bound)return;bound=true;
  $('revision-search').addEventListener('input',()=>search());
  $('revision-prev').addEventListener('click',()=>changePage(-1));
  $('revision-next').addEventListener('click',()=>changePage(1));
  $('revision-retry').addEventListener('click',()=>openRevision());
}
function renderCategories(){
  const group=$('revision-categories');group.replaceChildren();
  const choices=[['all','Toutes'],...data.categories];
  if(data.fiches.some(f=>f.categoryId==null))choices.push(['none','Sans catégorie']);
  group.hidden=choices.length===1;
  for(const [id,title] of choices){const b=el('button',title,'revision-category');b.type='button';b.setAttribute('aria-pressed',String(category===id));b.addEventListener('click',()=>{category=id;renderCategories();search();});group.append(b);}
}
function search(reset=true){if(!data)return;if(reset){page=1;openIds.clear();}results=findRevision(data,$('revision-search').value,category);render();}
function render(){
  const total=results.length,pages=Math.max(1,Math.ceil(total/PAGE_SIZE));page=Math.max(1,Math.min(page,pages));
  const start=(page-1)*PAGE_SIZE,end=Math.min(start+PAGE_SIZE,total);
  $('revision-count').textContent=total?`${total} fiche${total===1?'':'s'} · ${start+1}–${end} affichée${end-start===1?'':'s'}`:'0 fiche';
  const frag=document.createDocumentFragment();
  for(const f of results.slice(start,end)){
    const details=el('details','','revision-entry');details.open=openIds.has(f.id);
    const summary=el('summary');const heading=el('div','','revision-heading');heading.append(el('span',f.titre,'revision-title'));
    if(f.description?.trim())heading.append(el('span',f.description,'revision-description'));
    summary.append(heading);if(f.category)summary.append(el('span',f.category,'revision-category-label'));
    const body=el('div','','revision-content');body.append(f.fragment.cloneNode(true));details.append(summary,body);
    details.addEventListener('toggle',()=>{if(!details.isConnected)return;if(details.open)openIds.add(f.id);else openIds.delete(f.id);});frag.append(details);
  }
  if(!total)frag.append(el('p','Aucune fiche trouvée.','muted'));
  $('revision-results').replaceChildren(frag);$('revision-pagination').hidden=pages<=1;
  $('revision-page').textContent=`Page ${page} / ${pages}`;$('revision-prev').disabled=page===1;$('revision-next').disabled=page===pages;
}
function changePage(offset){const next=page+offset;if(next<1||next>Math.ceil(results.length/PAGE_SIZE))return;page=next;render();$('revision-count').scrollIntoView({block:'start'});}
export async function openRevision(){
  bind();if(data)return;if(loading)return loading;
  $('revision-count').textContent='Chargement des fiches…';$('revision-retry').hidden=true;
  loading=(async()=>{try{const response=await fetch('./data/revision.json');if(!response.ok)throw Error(`HTTP ${response.status}`);data=validateRevision(await response.json());renderCategories();search();}catch(error){data=null;$('revision-count').textContent='Impossible de charger les fiches : '+error.message;$('revision-retry').hidden=false;}finally{loading=null;}})();
  return loading;
}
