import assert from 'node:assert/strict';
import {test,after} from 'node:test';
import {registerHooks} from 'node:module';
import {existsSync,readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import ts from 'typescript';
import {JSDOM} from 'jsdom';
import {act,createElement} from 'react';
import {readPlan} from '../src/lib/schedule-generator-model.ts';

const dom=new JSDOM('<!doctype html><html><body></body></html>',{url:'https://test.invalid',pretendToBeVisual:true});
for(const name of ['window','document','navigator','HTMLElement','Node','Event','MouseEvent','FocusEvent'])Object.defineProperty(globalThis,name,{value:dom.window[name],configurable:true});
globalThis.requestAnimationFrame=dom.window.requestAnimationFrame.bind(dom.window);globalThis.cancelAnimationFrame=dom.window.cancelAnimationFrame.bind(dom.window);globalThis.IS_REACT_ACT_ENVIRONMENT=true;
globalThis.ResizeObserver=class {observe(){} disconnect(){}};
const {createRoot}=await import('react-dom/client');
const sourceRoot=new URL('../src/',import.meta.url);
const hook=registerHooks({resolve(s,c,next){
 if(s.endsWith('.css')&&c.parentURL?.startsWith(sourceRoot.href))return {url:'data:text/javascript,',shortCircuit:true};
 if(s.startsWith('@/')){const file=new URL(s.slice(2),sourceRoot);return next(file.href+(existsSync(fileURLToPath(file)+'.tsx')?'.tsx':'.ts'),c);}
 if(s.startsWith('.')&&c.parentURL?.startsWith(sourceRoot.href)&&! /\.(ts|tsx|js)$/.test(s))return next(s+'.ts',c);
 return next(s,c);
},load(url,context,next){
 if(url.startsWith(sourceRoot.href)&&url.endsWith('.tsx'))return {format:'module',shortCircuit:true,source:ts.transpileModule(readFileSync(new URL(url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX}}).outputText};
 return next(url,context);
}});
const {default:Chart}=await import('../src/components/ScheduleGeneratorChart.tsx');
const {default:Overview}=await import('../src/components/ScheduleOverviewWorkspace.tsx');hook.deregister();
after(()=>dom.window.close());
const noop=()=>{};

test('Product Status schedule overview opens published plans in dual-track mode',async t=>{
 const plan=readPlan({timelines:[{id:'hw',name:'Main',milestones:[{id:'tr',name:'TR',date:'2027-01-05',cwvDate:'2027-01-07'},{id:'evb',name:'EVB',date:'2027-01-08',cwvDate:'2027-01-08'}]}]});
 t.mock.method(globalThis,'fetch',async()=>Response.json({plan,canEdit:false}));
 const container=document.createElement('div');document.body.append(container);const root=createRoot(container);
 try{
  await act(async()=>root.render(createElement(Overview,{project:'Example'})));
  assert.deepEqual([...container.querySelectorAll('[data-date-track]')].map(track=>[track.dataset.dateTrack,track.querySelector('[data-track-date]').dataset.trackDate]),[['POR','2027-01-05'],['CWV','2027-01-07']]);
  for(const track of container.querySelectorAll('[data-date-track]')) assert.equal(track.querySelectorAll('line[data-track-link]').length,1);
  const delayed=container.querySelector('[data-date-track="CWV"] [data-point-id="tr"] tspan');
  assert.equal(delayed.textContent.trim(),'(+2)');assert.equal(delayed.getAttribute('fill'),'#b34d51');
  assert.equal(container.querySelector('[data-date-track="CWV"] [data-point-id="evb"] path').getAttribute('fill'),'#238636');
 }finally{await act(async()=>root.unmount());container.remove();}
});

test('template comparison connects every adjacent date with a horizontal line on its own track',async()=>{
 const container=document.createElement('div');document.body.append(container);const root=createRoot(container),selected=[];
 const plan=readPlan({timelines:[{id:'main',name:'Main',milestones:[
  {id:'a',name:'A',date:'2027-04-01',cwvDate:'2027-04-01'},
  {id:'b',name:'B',date:'2027-04-02',cwvDate:'2027-04-01'},
  {id:'c',name:'C',date:'2027-04-29'},
  {id:'d',name:'D',cwvDate:'2027-04-02'},
  {id:'e',name:'E',cwvDate:'2027-04-28'},
  {id:'hidden',name:'Hidden',date:'2027-04-07',cwvDate:'2027-04-08',visible:false},
 ]}]});
 try{
  await act(async()=>root.render(createElement(Chart,{templateMode:true,splitTemplateDates:true,plan,selected:null,selectedEdge:null,zoom:1,timeScale:'month',showToday:false,svgRef:{current:null},onSelect:id=>selected.push(id)})));
  const tracks=[...container.querySelectorAll('[data-date-track]')];assert.equal(tracks.length,2);
  assert.deepEqual(tracks.map(t=>[...t.querySelectorAll('[data-track-date]')].map(p=>p.dataset.trackDate)),[
   ['2027-04-01','2027-04-02','2027-04-29'],['2027-04-01','2027-04-02','2027-04-28']]);
  for(const track of tracks){
   const centers=[...track.querySelectorAll('[data-point-id] > circle:first-child')];
   const lines=track.querySelectorAll('line[data-track-link]');assert.equal(lines.length,centers.length-1);
   lines.forEach((line,i)=>{
    for(const [n,center] of [[1,centers[i]],[2,centers[i+1]]]){
     assert.equal(line.getAttribute('x'+n),center.getAttribute('cx'));
     assert.equal(line.getAttribute('y'+n),center.getAttribute('cy'));
    }
    assert.equal(line.getAttribute('y1'),line.getAttribute('y2'));
   });
  }
  assert.equal(container.querySelector('[data-gap-connector],[data-connection-id]'),null);
  assert.equal(tracks[1].querySelector('[data-point-id="a"] path').getAttribute('fill'),'#238636');
  assert.equal(tracks[1].querySelector('[data-point-id="d"] path').getAttribute('fill'),'#537da3');
  await act(async()=>tracks[1].querySelector('[data-point-id="d"]').dispatchEvent(new MouseEvent('click',{bubbles:true})));
  assert.deepEqual(selected,['d']);
 }finally{await act(async()=>root.unmount());container.remove();}
});

for(const mode of [{templateMode:true,readOnly:false},{templateMode:false,readOnly:false},{templateMode:false,readOnly:true}])test(`${mode.templateMode?'template':mode.readOnly?'overview':'project editor'} milestone hover and focus have the appropriate details`,async()=>{
 const container=document.createElement('div');document.body.append(container);const root=createRoot(container),selected=[];
 const plan=readPlan({settings:{},holidays:[],timelines:[{id:'main',name:'Main',isMain:true,milestones:[{id:'evb',name:'EVB',date:'2027-04-24',cwvDate:'2027-04-26'}]}]});
 try{
  await act(async()=>root.render(createElement(Chart,{...mode,splitTemplateDates:mode.readOnly,plan,selected:null,selectedEdge:null,showAll:false,showOffsetDays:false,zoom:1,timeScale:'month',showToday:false,disabled:false,svgRef:{current:null},onSelect:id=>selected.push(id),onSelectEdge:noop,onConnect:noop,onMove:noop,onRemove:noop,onAdd:noop,onAddTimeline:noop,onRemoveTimeline:noop,onReorderTimeline:noop,onInteractionStart:noop})));
  if(mode.readOnly){
   assert.deepEqual([...container.querySelectorAll('[data-date-track]')].map(g=>[g.dataset.dateTrack,g.querySelector('[data-track-date]').dataset.trackDate]),[['POR','2027-04-24'],['CWV','2027-04-26']]);
   assert.equal(container.querySelector('[data-gap-connector]'),null);
  }
  const point=container.querySelector('[data-point-id="evb"]');assert.ok(point);
  for(const event of [new MouseEvent('pointerover',{bubbles:true}),new FocusEvent('focusin',{bubbles:true})]){
   await act(async()=>point.dispatchEvent(event));
   const tooltip=document.querySelector('[role="tooltip"]');
   if(mode.templateMode){assert.equal(tooltip,null);assert.equal(point.hasAttribute('aria-describedby'),false);}
   else {assert.ok(tooltip);assert.ok(tooltip.textContent.includes('POR: 2027-04-24'));assert.ok(tooltip.textContent.includes('CWV: 2027-04-26'));assert.equal(point.getAttribute('aria-describedby'),tooltip.id);}
   await act(async()=>point.dispatchEvent(new FocusEvent('focusout',{bubbles:true})));
  }
  await act(async()=>point.dispatchEvent(new MouseEvent('click',{bubbles:true})));
  assert.deepEqual(selected,mode.readOnly?[]:['evb']);
  await act(async()=>container.querySelector('[data-timeline-id="main"]').dispatchEvent(new MouseEvent('pointerover',{bubbles:true})));
  if(!mode.readOnly)assert.ok(document.querySelector('[role="tooltip"]')?.textContent.includes('Drag to reorder'));
 }finally {await act(async()=>root.unmount());container.remove();}
});
