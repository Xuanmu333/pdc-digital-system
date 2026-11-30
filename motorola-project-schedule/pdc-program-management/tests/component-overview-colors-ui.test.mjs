import assert from 'node:assert/strict';
import {test,after} from 'node:test';
import {registerHooks} from 'node:module';
import {existsSync,readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import ts from 'typescript';
import {JSDOM} from 'jsdom';
import {act,createElement} from 'react';
const dom=new JSDOM('<!doctype html><html><body></body></html>',{url:'https://test.invalid',pretendToBeVisual:true});
for(const name of ['window','document','navigator','Element','HTMLElement','HTMLInputElement','HTMLTextAreaElement','SVGElement','Node','Event','MouseEvent','KeyboardEvent'])Object.defineProperty(globalThis,name,{value:dom.window[name],configurable:true});
globalThis.requestAnimationFrame=dom.window.requestAnimationFrame.bind(dom.window);globalThis.cancelAnimationFrame=dom.window.cancelAnimationFrame.bind(dom.window);globalThis.IS_REACT_ACT_ENVIRONMENT=true;
HTMLElement.prototype.scrollIntoView=()=>{};
globalThis.matchMedia=window.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});
dom.window.HTMLDialogElement.prototype.showModal=function(){this.open=true};
dom.window.HTMLDialogElement.prototype.close=function(){this.open=false};
URL.createObjectURL=()=> 'blob:test-cover';URL.revokeObjectURL=()=>{};
const source=new URL('../src/',import.meta.url);
const mocks={'framer-motion': 'import {createElement,forwardRef} from "react";const cache={};export const motion=new Proxy({}, {get:(_,tag)=>cache[tag]||(cache[tag]=forwardRef(({children,initial,animate,exit,transition,layout,...props},ref)=>createElement(tag,{...props,ref},children)))});export const AnimatePresence=({children})=>children;'};
const hook=registerHooks({
 resolve(s,c,next){if(s==="react")return next(s,{...c,parentURL:import.meta.url});if(mocks[s])return{url:'mock:'+s,shortCircuit:true};if(s.startsWith('@/')||s.startsWith('.')&&c.parentURL?.startsWith(source.href)){const file=s.startsWith('@/')?new URL(s.slice(2),source):new URL(s,c.parentURL);for(const ext of['','.tsx','.ts'])if(existsSync(fileURLToPath(file)+ext))return next(file.href+ext,c)}return next(s,c)},
 load(url,c,next){if(url.startsWith('mock:'))return{format:'module',shortCircuit:true,source:mocks[url.slice(5)]};if(url.endsWith('.css'))return{format:'module',shortCircuit:true,source:''};if(url.startsWith(source.href)&&url.endsWith('.tsx'))return{format:'module',shortCircuit:true,source:ts.transpileModule(readFileSync(new URL(url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX}}).outputText};return next(url,c)}
});
const {default:Workspace}=await import('../src/components/ComponentStandardOverview.tsx');hook.deregister();
const {createRoot}=await import('react-dom/client');
after(()=>dom.window.close());
const button=(text,scope=document)=>[...scope.querySelectorAll('button')].find(b=>b.textContent.trim()===text);
async function click(el){assert.ok(el);await act(async()=>el.click())}
async function fill(el,value){assert.ok(el);await act(async()=>{Object.getOwnPropertyDescriptor(el.tagName==='INPUT'?HTMLInputElement.prototype:HTMLTextAreaElement.prototype,'value').set.call(el,value);el.dispatchEvent(new Event('input',{bubbles:true}))})}

test('value colors preview in cards, cancel restores them, save and reload preserve them',async()=>{
 const config={cardFields:{Display:['Standard or Special'],Audio:['Standard or Special']},cardTitleFields:{Display:'Standard or Special'},defaultFilters:{designTeams:[],productFamilies:[],launchYears:[]},defaultProjects:[],kpiRules:[]};
 const payload={config,tables:['Display','Audio'].map(sheet=>({sheet,headers:['Project','Standard or Special'],rows:[['Test','Standard'],['Test','Special']]})),projects:[{project:'Test',designTeam:'Team',productFamily:'Phone',launchYear:'2026',launchDate:'2026-11'}],permissions:{canEdit:true}};
 let writes=0,failed=false;
 globalThis.fetch=async(url,init={})=>{
  if(init.method==='PATCH'){writes++;if(failed)return Response.json({error:'Save unavailable'},{status:503});payload.config=JSON.parse(init.body).config;return Response.json({ok:true})}
  return Response.json(payload);
 };
 const container=document.createElement('div');document.body.append(container);let root=createRoot(container);
 const mount=async()=>{await act(async()=>root.render(createElement(Workspace)));await act(async()=>new Promise(resolve=>setTimeout(resolve,10)))};
 async function setColor(label,value){await click(document.querySelector('button[aria-label="'+label+'"]'));await fill(document.querySelector('input[aria-label="'+label+' hex"]'),value);await act(async()=>document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})))} 
 const displayBadges=()=>[...document.querySelectorAll('article span')].filter(e=>e.textContent==='Standard');
 try{
  await mount();await click(button('Edit'));
  await setColor('Display Standard background color','#ddeeff');await setColor('Display Standard text color','#112233');
  assert.ok(displayBadges().some(e=>e.style.backgroundColor==='rgb(221, 238, 255)'&&e.style.color==='rgb(17, 34, 51)'));
  await click(button('Cancel'));assert.equal(writes,0);assert.ok(displayBadges().every(e=>e.style.backgroundColor!=='rgb(221, 238, 255)'));
  await click(button('Edit'));await setColor('Display Standard background color','#ddeeff');await setColor('Display Standard text color','#112233');
  failed=true;await click(button('Save'));assert.ok(button('Cancel'));assert.match(document.body.textContent,/Save unavailable/);
  failed=false;await click(button('Save'));assert.equal(writes,2);assert.ok(button('Edit'));
  assert.deepEqual(payload.config.standardValueColors.Display.Standard,{backgroundColor:'#ddeeff',color:'#112233'});
  assert.equal(payload.config.standardValueColors.Audio,undefined,'Other tables are not recolored');
  await act(async()=>root.unmount());root=createRoot(container);await mount();
  const badges=displayBadges().filter(e=>e.style.backgroundColor==='rgb(221, 238, 255)');
  assert.equal(badges.length,2,'The title and field value both use the saved badge');
  assert.ok(badges.every(e=>e.className.includes('w-fit')&&e.className.includes('rounded-md')));
 }finally{await act(async()=>root.unmount());container.remove()}
});
