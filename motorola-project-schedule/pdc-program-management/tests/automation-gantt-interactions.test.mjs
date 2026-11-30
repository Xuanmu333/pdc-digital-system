import assert from 'node:assert/strict';
import {test,after} from 'node:test';
import {registerHooks} from 'node:module';
import {existsSync,readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import ts from 'typescript';
import {JSDOM} from 'jsdom';
import {act,createElement,createRef} from 'react';

const dom=new JSDOM('<!doctype html><html><body></body></html>',{url:'https://test.invalid',pretendToBeVisual:true});
for(const name of ['window','document','navigator','Element','HTMLElement','SVGElement','Node','Event','MouseEvent','KeyboardEvent'])Object.defineProperty(globalThis,name,{value:dom.window[name],configurable:true});
globalThis.requestAnimationFrame=dom.window.requestAnimationFrame.bind(dom.window);globalThis.cancelAnimationFrame=dom.window.cancelAnimationFrame.bind(dom.window);globalThis.IS_REACT_ACT_ENVIRONMENT=true;
HTMLElement.prototype.scrollIntoView=()=>{};globalThis.matchMedia=window.matchMedia=()=>({matches:true});
const source=new URL('../src/',import.meta.url);
const mocks={gsap:'export default {registerPlugin(){}}','@gsap/react':'export function useGSAP(){}','gsap/ScrollTrigger':'export const ScrollTrigger={refresh(){}}'};
const hook=registerHooks({resolve(s,c,next){if(mocks[s])return{url:'mock:'+s,shortCircuit:true};if(s.startsWith('@/')||s.startsWith('.')&&c.parentURL?.startsWith(source.href)){const file=s.startsWith('@/')?new URL(s.slice(2),source):new URL(s,c.parentURL);for(const ext of['','.tsx','.ts'])if(existsSync(fileURLToPath(file)+ext))return next(file.href+ext,c);}return next(s,c);},load(url,c,next){if(url.startsWith('mock:'))return{format:'module',shortCircuit:true,source:mocks[url.slice(5)]};if(url.startsWith(source.href)&&url.endsWith('.tsx'))return{format:'module',shortCircuit:true,source:ts.transpileModule(readFileSync(new URL(url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX}}).outputText};return next(url,c);}});
const{default:Gantt}=await import('../src/components/automation/Gantt.tsx');hook.deregister();
const{createRoot}=await import('react-dom/client');
after(()=>dom.window.close());
const base={startDate:'2026-11-01',endDate:'2026-11-30',progress:0,owner:'Team',notes:''};
const tasks=[{...base,id:'parent',parentId:'',name:'Engineering'},{...base,id:'one',parentId:'parent',name:'First tool'},{...base,id:'two',parentId:'parent',name:'Second tool'}];
const tools=tasks.slice(1).map(task=>({id:'tool-'+task.id,name:task.name,category:'Engineering',status:'Planned',summary:'Shared card introduction',owner:'Team',cover:'/covers/test.png',workstreamIds:[task.id]}));
const fire=async(el,type,options={})=>{assert.ok(el);await act(async()=>el.dispatchEvent(new MouseEvent(type,{bubbles:true,...options})));};

test('Gantt hover previews the matching card, supports focus/Escape and hover transfer without a dialog',async()=>{
 const container=document.createElement('div');document.body.append(container);const root=createRoot(container);
 try{
  await act(async()=>root.render(createElement(Gantt,{tasks,tools,categories:['Engineering'],title:'',loading:false,onRefresh(){}})));
  const bar=container.querySelector('[data-task-id="one"] .bar');
  await fire(bar,'mouseover');
  let preview=document.querySelector('[role="tooltip"]');assert.ok(preview);assert.match(preview.textContent,/First tool/);assert.match(preview.textContent,/Shared card introduction/);assert.equal(preview.querySelector('img').getAttribute('src'),'/api/automation/covers/test.png');assert.equal(bar.getAttribute('aria-describedby'),preview.id);assert.equal(document.querySelector('[role="dialog"]'),null);
  await fire(bar,'mouseout',{relatedTarget:document.body});await fire(preview.querySelector('[data-automation-preview]'),'mouseover');
  await act(async()=>new Promise(resolve=>setTimeout(resolve,210)));assert.ok(document.querySelector('[role="tooltip"]'),'Moving onto the preview keeps it readable');
  await act(async()=>document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})));assert.equal(document.querySelector('[role="tooltip"]'),null);
  await act(async()=>bar.focus());assert.ok(document.querySelector('[role="tooltip"]'),'Keyboard focus also previews');
  await fire(container.querySelector('[data-task-id="parent"] .bar'),'mouseover');assert.equal(document.querySelector('[role="tooltip"]'),null,'Parent bars do not show a subtask card');
  await fire(bar,'mouseover');await fire(bar,'mouseout',{relatedTarget:document.body});await act(async()=>new Promise(resolve=>setTimeout(resolve,210)));assert.equal(document.querySelector('[role="tooltip"]'),null);
 }finally{await act(async()=>root.unmount());container.remove();}
});

test('View delivery plan highlights linked tasks; clicking replaces selection and blank/outside clicks clear it',async()=>{
 const container=document.createElement('div');document.body.append(container);const root=createRoot(container),ref=createRef();
 try{
  await act(async()=>root.render(createElement(Gantt,{ref,tasks,tools,categories:['Engineering'],title:'',loading:false,onRefresh(){}})));
  const selected=()=>[...container.querySelectorAll('.plan-highlighted')].map(row=>row.dataset.taskId);
  const bar=id=>container.querySelector(`[data-task-id="${id}"] .bar`);
  await act(async()=>container.querySelector('.task-toggle').click());assert.ok(container.querySelector('[inert]'));
  await act(async()=>ref.current.focusSubtasks(['one']));assert.deepEqual(selected(),['one']);assert.equal(container.querySelector('[inert]'),null);
  await fire(bar('two'),'pointerdown');await fire(bar('two'),'click');assert.deepEqual(selected(),['two']);assert.equal(bar('two').getAttribute('aria-pressed'),'true');assert.equal(bar('one').getAttribute('aria-pressed'),'false');assert.equal(document.querySelector('[role="dialog"]'),null);
  await fire(container.querySelector('.dates'),'pointerdown');assert.deepEqual(selected(),[]);
  await fire(bar('parent'),'click');assert.deepEqual(selected(),['parent']);
  await fire(document.body,'pointerdown');assert.deepEqual(selected(),[]);
  await act(async()=>ref.current.focusSubtasks(['one','two']));assert.deepEqual(selected(),['one','two']);
  await fire(bar('one'),'click');assert.deepEqual(selected(),['one']);
 }finally{await act(async()=>root.unmount());container.remove();}
});
