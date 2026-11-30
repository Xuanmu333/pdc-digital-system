import assert from 'node:assert/strict';
import {test} from 'node:test';
import {registerHooks} from 'node:module';
import {existsSync,readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import ts from 'typescript';
import {act,createElement} from 'react';
import {createRoot} from 'react-dom/client';
import {JSDOM} from 'jsdom';
import {cardOrderScope,orderedCards,moveCard,normalizeCardOrder} from '../src/lib/component-card-order.ts';

test('order is scoped by grouping fields and category; missing cards are ignored and new ones appended',()=>{
 const config={categoryBy:['Type'],groupBy:['Size']};
 assert.notEqual(cardOrderScope(config,'A'),cardOrderScope(config,'B'));
 assert.notEqual(cardOrderScope(config,'A'),cardOrderScope({...config,groupBy:['Name']},'A'));
 const cards=[{key:'a',data:1},{key:'b',data:2},{key:'c',data:3}];
 assert.deepEqual(orderedCards(cards,['missing','b','a']).map(c=>c.key),['b','a','c']);
 assert.deepEqual(cards.map(c=>c.key),['a','b','c']);
 assert.equal(orderedCards(cards,['b'])[0],cards[1]);
 assert.deepEqual(moveCard(['a','b','c'],'a','c'),['b','c','a']);
 assert.deepEqual(moveCard(['a','b'],'a','other-group'),['a','b']);
 assert.deepEqual(normalizeCardOrder({one:['b','b',null,3,'a'],bad:42}),{one:['b','a']});
 assert.deepEqual(normalizeCardOrder(null),{});
});

const sourceRoot=new URL('../src/',import.meta.url);
const hook=registerHooks({resolve(s,c,next){
 if(s==='next/navigation')return next('data:text/javascript,export const usePathname=()=>"/component/display"',c);
 if(s==='@/components/ComponentStandardOverview')return next('data:text/javascript,export default function Overview(){return null}',c);
 if(s.startsWith('@/')||(s.startsWith('.')&&c.parentURL?.startsWith(sourceRoot.href)&&! /\.(tsx?|jsx?|mjs)$/.test(s))){
  const file=s.startsWith('@/')?new URL(s.slice(2),sourceRoot):new URL(s,c.parentURL);
  return next(file.href+(existsSync(fileURLToPath(file)+'.tsx')?'.tsx':'.ts'),c);
 }
 return next(s,c);
},load(url,c,next){
 if(url.startsWith(sourceRoot.href)&&url.endsWith('.tsx'))return {format:'module',shortCircuit:true,source:ts.transpileModule(readFileSync(new URL(url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX}}).outputText};
 return next(url,c);
}});
const {default:Workspace}=await import('../src/components/ComponentStandardsWorkspace.tsx');
hook.deregister();

test('Component edit reorders only one group, Cancel restores, Save/reload keeps order, failure keeps draft and read mode opens details',async()=>{
 const dom=new JSDOM('<div id="root"></div>',{url:'http://localhost/component/display',pretendToBeVisual:true});
 const names=['window','document','fetch','HTMLElement','Element','SVGElement','requestAnimationFrame','cancelAnimationFrame','IS_REACT_ACT_ENVIRONMENT'];
 const previous=Object.fromEntries(names.map(k=>[k,globalThis[k]]));
 Object.assign(globalThis,{window:dom.window,document:dom.window.document,HTMLElement:dom.window.HTMLElement,Element:dom.window.Element,SVGElement:dom.window.SVGElement,requestAnimationFrame:dom.window.requestAnimationFrame.bind(dom.window),cancelAnimationFrame:dom.window.cancelAnimationFrame.bind(dom.window),IS_REACT_ACT_ENVIRONMENT:true});
 let payload={sheet:'Display',headers:['Project','Type','Size'],rows:[['P1','A','one'],['P2','A','two'],['P3','B','one'],['P4','B','three']],config:{groupName:'',categoryBy:['Type'],groupBy:['Size'],cardFields:['Project'],detailGroupBy:[],detailMetric:'count',detailMetricField:''},permissions:{canConfigureAggregation:true,canEditColumns:false,canEditDetails:false}};
 const original=structuredClone(payload),writes=[];let fail=false;
 globalThis.fetch=async(url,options)=>{
  if(options?.method==='PATCH'){
   const request=JSON.parse(options.body);writes.push(request);
   if(fail)return {ok:false,json:async()=>({error:'Test save failure'})};
   payload={...payload,config:request.config};return {ok:true,json:async()=>({ok:true})};
  }
  return {ok:true,json:async()=>structuredClone(payload)};
 };
 let root=createRoot(document.getElementById('root'));
 const click=async text=>{const button=[...document.querySelectorAll('button')].find(b=>b.textContent===text);assert.ok(button,text);await act(async()=>button.click());};
 const groups=()=>[...document.querySelectorAll('[data-component-card-group]')].map(el=>[...el.children].map(c=>c.dataset.cardKey));
 const move=async()=>{const handle=document.querySelector('[aria-label="Reorder one"]');assert.ok(handle);await act(async()=>handle.dispatchEvent(new dom.window.KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true})));};
 try{
  await act(async()=>root.render(createElement(Workspace)));
  assert.deepEqual(groups(),[['one','two'],['one','three']]);
  assert.equal(document.querySelector('[aria-label^="Reorder "]'),null);
  await click('Edit');await move();assert.deepEqual(groups(),[['two','one'],['one','three']]);
  assert.equal(document.querySelector('[aria-label="Close aggregate table"]'),null);
  await click('Cancel');assert.deepEqual(groups(),[['one','two'],['one','three']]);assert.equal(writes.length,0);
  await click('Edit');await move();fail=true;await click('Save');
  assert.ok(document.body.textContent.includes('Test save failure'));assert.deepEqual(groups(),[['two','one'],['one','three']]);
  assert.ok(document.querySelector('[aria-label^="Reorder "]'));
  fail=false;await click('Save');assert.deepEqual(groups(),[['two','one'],['one','three']]);
  assert.deepEqual(writes.at(-1).cells,[]);assert.deepEqual(writes.at(-1).rowsToAppend,[]);assert.equal(writes.at(-1).columnLayout,undefined);
  assert.deepEqual(payload.rows,original.rows);assert.deepEqual(payload.headers,original.headers);
  const {cardOrder,...otherConfig}=payload.config;assert.deepEqual(otherConfig,original.config);
  assert.deepEqual(cardOrder[cardOrderScope(original.config,'A')],['two','one']);
  await act(async()=>root.unmount());root=createRoot(document.getElementById('root'));
  await act(async()=>root.render(createElement(Workspace)));assert.deepEqual(groups(),[['two','one'],['one','three']]);
  const card=document.querySelector('[data-card-key="two"] button');await act(async()=>card.click());
  assert.ok(document.querySelector('[aria-label="Close aggregate table"]'));
 }finally{await act(async()=>root.unmount());Object.assign(globalThis,previous);dom.window.close();}
});
