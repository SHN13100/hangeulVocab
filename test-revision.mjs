import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validateRevision,findRevision,prepareContent} from './revision.js';
const source=JSON.parse(readFileSync(new URL('./data/revision.json',import.meta.url),'utf8'));
// Test search and validation independently of the browser HTML parser.
const fakePrepare=html=>({fragment:null,text:html.replace(/<[^>]+>/g,' ')});
const data=validateRevision(source,fakePrepare);
assert.equal(findRevision(data,'').length,6);
assert.equal(findRevision(data,'eleve').length,1);
assert.equal(findRevision(data,'삼천').length,1);
assert.equal(findRevision(data,'',1).length,3);
assert.equal(findRevision(data,'inexistant').length,0);
const optional=validateRevision({categories:[],fiches:[{id:1,titre:'Test',content:'<p>Contenu</p>'}]},fakePrepare);
assert.equal(findRevision(optional,'contenu','none').length,1);
assert.throws(()=>validateRevision({categories:[],fiches:[{id:1,titre:'Test',content:'x',categoryId:99}]},fakePrepare));
assert.throws(()=>validateRevision({...source,fiches:[source.fiches[0],source.fiches[0]]},fakePrepare));
assert.throws(()=>validateRevision({...source,categories:[source.categories[0],source.categories[0]]},fakePrepare));
// Exercise the allowlist against a representative inert DOM tree.
const namespaceURI='http://www.w3.org/1999/xhtml';
const text=s=>({nodeType:3,textContent:s});
const element=(localName,attrs={},childNodes=[])=>({nodeType:1,namespaceURI,localName,childNodes,getAttribute:k=>attrs[k]??null});
const tree=[element('p',{class:'rule unsafe',onclick:'evil()'},[text('Un '),element('strong',{},[text('mot')])]),element('script',{},[text('evil')]),element('img',{src:'evil'}),element('p',{},[text('suivant')])];
class Node{constructor(tag){this.tag=tag;this.children=[];this.attrs={};}append(...children){this.children.push(...children);}setAttribute(k,v){this.attrs[k]=v;}}
globalThis.document={createElement(tag){return tag==='template'?{content:{childNodes:tree}}:new Node(tag);},createDocumentFragment:()=>new Node('fragment'),createTextNode:text};
const clean=prepareContent('fixture');
assert.equal(clean.text,'Un mot suivant');
assert.equal(clean.fragment.children.length,2);
assert.equal(clean.fragment.children[0].className,'rule');
assert.deepEqual(clean.fragment.children[0].attrs,{});
assert.equal(clean.fragment.children[0].children[1].tag,'strong');
console.log('OK : recherche bilingue, accents, catégories facultatives, validation et filtrage HTML sur DOM simulé.');
