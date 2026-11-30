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
for(const name of ['window','document','navigator','Element','HTMLElement','HTMLInputElement','HTMLTextAreaElement','SVGElement','Node','Event','MouseEvent','KeyboardEvent','FormData','XMLSerializer'])Object.defineProperty(globalThis,name,{value:dom.window[name],configurable:true});
globalThis.requestAnimationFrame=dom.window.requestAnimationFrame.bind(dom.window);globalThis.cancelAnimationFrame=dom.window.cancelAnimationFrame.bind(dom.window);globalThis.IS_REACT_ACT_ENVIRONMENT=true;
globalThis.ResizeObserver=class {observe(){} disconnect(){}};
window.matchMedia=()=>({matches:true,addListener(){},removeListener(){},addEventListener(){},removeEventListener(){}});
window.confirm=()=>true;HTMLElement.prototype.scrollIntoView=()=>{};
const {createRoot}=await import('react-dom/client');
const sourceRoot=new URL('../src/',import.meta.url);
const hook=registerHooks({resolve(s,c,next){
 if(s.startsWith('@/')||s.startsWith('.')&&c.parentURL?.startsWith(sourceRoot.href)){
  const file=s.startsWith('@/')?new URL(s.slice(2),sourceRoot):new URL(s,c.parentURL);
  for(const ext of ['','.tsx','.ts'])if(existsSync(fileURLToPath(file)+ext))return next(file.href+ext,c);
 }
 return next(s,c);
},load(url,context,next){
 if(url.startsWith(sourceRoot.href)&&url.endsWith('.css'))return {format:'module',shortCircuit:true,source:'export {};'};
 if(url.startsWith(sourceRoot.href)&&url.endsWith('.tsx'))return {format:'module',shortCircuit:true,source:ts.transpileModule(readFileSync(new URL(url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX}}).outputText};
 return next(url,context);
}});
const {default:Workspace}=await import('../src/components/ScheduleGeneratorWorkspace.tsx');
const {default:AdminSettings}=await import('../src/app/admin/ProductStatusSettings.tsx');
const {default:Annotation}=await import('../src/components/ScheduleChartAnnotation.tsx');
const {default:Shape}=await import('../src/components/ScheduleChartShape.tsx');
const {default:Chart}=await import('../src/components/ScheduleGeneratorChart.tsx');
const {ScheduleTextControls}=await import('../src/components/ScheduleDecorationControls.tsx');
const {DEFAULT_STANDARD_FIELDS,catalogFromFields}=await import('../src/lib/standard-milestone-library.ts');
const {projectStandardFields}=await import('../src/lib/project-schedule.ts');hook.deregister();
const library={fields:DEFAULT_STANDARD_FIELDS,catalog:catalogFromFields(DEFAULT_STANDARD_FIELDS),version:1};
after(()=>dom.window.close());
async function click(element){assert.ok(element);await act(async()=>{element.focus();element.click();});}
async function chooseBasis(container,basis){await click(container.querySelector('[aria-label="Template date basis"]'));await click([...document.querySelectorAll('[role="option"]')].find(option=>option.textContent===basis));}
async function mount(initialProject,destinationCategory='Phone',libraryCanEdit=false,admin=false){
 const container=document.createElement('div');document.body.append(container);const root=createRoot(container),posts=[],libraryPosts=[],previousFetch=globalThis.fetch;
 const source=readPlan({settings:{startDate:'2027-04-24'},holidays:[],timelines:[{id:'main',name:'Main',isMain:true,milestones:[{id:'evb',name:'EVB',date:'2027-04-24',cwvDate:'2027-04-26'},{id:'evt',name:'EVT',date:'2027-05-27',cwvDate:'2027-05-25'}]}]});
 source.timelines.push({id:'sw',name:'SW Unclassified · ROW · BJ',scheduleDomain:'SW',swRegion:'ROW',swPd:['BJ'],milestones:[]});
 globalThis.fetch=async(input,options={})=>{
  const url=new URL(input,'https://test.invalid');
  if(url.pathname==='/api/admin/product-status'){
   if(options.method==='POST'){posts.push(JSON.parse(options.body));return Response.json({ok:true});}
   return Response.json({options:[{value:'phone',label:'Phone'}],templates:[]});
  }
  if(url.pathname==='/api/schedule-standard-fields'){
   if(options.method==='POST'){assert.equal(libraryCanEdit,true);const body=JSON.parse(options.body);libraryPosts.push(body);return Response.json({fields:body.fields,catalog:catalogFromFields(body.fields),version:2});}
   return Response.json({...library,canEdit:libraryCanEdit});
  }
  if(options.method==='POST'){assert.equal(url.pathname,'/api/schedule-overview');posts.push(JSON.parse(options.body));return Response.json({ok:true,version:2});}
  if(url.pathname==='/api/projects')return Response.json({projects:['Destination','Source','IoTSource']});
  if(url.pathname==='/api/me')return Response.json({canEdit:true});
  if(url.pathname==='/api/schedule-templates')return Response.json({templates:['Source','IoTSource','Unknown'].map(project=>({kind:'project',project,version:1}))});
  if(url.pathname==='/api/schedule-overview'){
   const project=url.searchParams.get('project'),category=project==='Destination'?destinationCategory:project==='IoTSource'?'IoT':project==='Unknown'?null:'Phone';
   return Response.json({plan:project==='Destination'?null:projectStandardFields(source,library.catalog,category),version:1,canEdit:true,category,conflicts:[],library});
  }
  throw new Error(`Unexpected test request: ${url.pathname}`);
 };
 await act(async()=>root.render(admin?createElement(AdminSettings):createElement(Workspace,{initialProject})));
 return {container,source,posts,libraryPosts,async close(){await act(async()=>root.unmount());container.remove();globalThis.fetch=previousFetch;}};
}
async function selectTemplate(container){
 await selectDestination(container);
 await chooseTemplate(container,'Source');
}
async function selectDestination(container,name='Destination'){
 const project=container.querySelector('[aria-label="Roadmap project"]');
 await act(async()=>{project.focus();Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(project,name);project.dispatchEvent(new Event('input',{bubbles:true}));});
 await click([...document.querySelectorAll('[role="option"]')].find(option=>option.textContent===name));
}
test('Project without a template shows separate published POR and CWV tracks',async()=>{
 const view=await mount();try{
  await selectDestination(view.container,'Source');
  for(const [track,date] of [['POR','2027-04-24'],['CWV','2027-04-26']]){
   assert.ok(view.container.querySelector(`[data-date-track="${track}"] [data-track-date="${date}"][data-point-id="evb"]`));
  }
  assert.equal(view.container.querySelector('[data-gap-connector]'),null);
  assert.equal(view.posts.length,0);
 }finally{await view.close();}
});
test('clearing Project and selecting an empty project never reuses the previous schedule',async()=>{
 const view=await mount();try{
  await selectDestination(view.container,'Source');
  assert.ok(view.container.querySelector('[data-point-id="evb"]'));
  await click(view.container.querySelector('[aria-label="Clear Roadmap project"]'));
  assert.equal(view.container.querySelector('[data-timeline-id]'),null);
  await selectDestination(view.container);
  assert.equal(view.container.querySelector('[data-timeline-id]'),null);
  await selectDestination(view.container,'Source');
  assert.ok(view.container.querySelector('[data-point-id="evb"]'));
  await selectDestination(view.container);
  assert.equal(view.container.querySelector('[data-timeline-id]'),null);
  assert.equal(view.posts.length,0);
 }finally{await view.close();}
});
async function chooseTemplate(container,name){
 const template=container.querySelector('[aria-label="Search schedule templates"]');
 await act(async()=>{template.focus();Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(template,name);template.dispatchEvent(new Event('input',{bubbles:true}));});
 await click([...document.querySelectorAll('[role="option"]')].find(option=>option.textContent===name));
}
for(const key of ['Delete','Backspace'])test(`${key} deletes only the focused milestone, annotation or frame with Cancel and Undo support`,async()=>{
 const view=await mount(),oldFocus=SVGElement.prototype.focus,focusCalls=[];
 SVGElement.prototype.focus=function(){focusCalls.push(this);};
 const send=async(element,value,options={})=>act(async()=>element.dispatchEvent(new KeyboardEvent('keydown',{key:value,bubbles:true,cancelable:true,...options})));
 const confirm=()=>view.container.querySelector('[aria-labelledby="sg-delete-title"]');
 const confirmButton=name=>[...confirm().querySelectorAll('button')].find(button=>button.textContent===name);
 try{
  await selectTemplate(view.container);const original=JSON.stringify(view.source);
  let node=view.container.querySelector('[data-point-id="evb"]');
  await act(async()=>node.dispatchEvent(new MouseEvent('click',{bubbles:true})));assert.equal(focusCalls.at(-1),node,'Click explicitly focuses the milestone for keyboard input');
  await send(node,key);assert.ok(confirm());await click(confirmButton('Cancel'));assert.ok(view.container.querySelector('[data-point-id="evb"]'));
  await send(node,key);await click(confirmButton('Delete'));assert.equal(view.container.querySelector('[data-point-id="evb"]'),null);
  await click(view.container.querySelector('[aria-label="Undo"]'));assert.ok(view.container.querySelector('[data-point-id="evb"]'));
  await click(view.container.querySelector('[aria-label="Add text annotation"]'));
  const text=view.container.querySelector('[aria-label="Annotation text"]');await act(async()=>{Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(text,'Delete test note');text.dispatchEvent(new Event('input',{bubbles:true}));});
  await send(text,key);assert.equal(confirm(),null,'Editing text never deletes an object');
  await click(view.container.querySelector('[aria-labelledby="sg-annotation-title"] button[type="submit"]'));
  let note=view.container.querySelector('[data-annotation-id]');await act(async()=>note.dispatchEvent(new MouseEvent('click',{bubbles:true})));
  assert.equal(focusCalls.at(-1),note);assert.ok(view.container.querySelector('aside[aria-labelledby="sg-annotation-title"]'),'Single click opens the shared right-side inspector');
  await send(note,key);assert.match(confirm().textContent,/Delete test note/);await click(confirmButton('Cancel'));assert.ok(view.container.querySelector('[data-annotation-id]'));
  await send(note,key);await click(confirmButton('Delete'));assert.equal(view.container.querySelector('[data-annotation-id]'),null);
  await click(view.container.querySelector('[aria-label="Undo"]'));note=view.container.querySelector('[data-annotation-id]');assert.ok(note);
  await act(async()=>note.dispatchEvent(new MouseEvent('dblclick',{bubbles:true})));assert.ok(view.container.querySelector('[aria-labelledby="sg-annotation-title"]'));
  await click([...view.container.querySelectorAll('[aria-labelledby="sg-annotation-title"] button')].find(button=>button.textContent==='Delete'));
  assert.ok(view.container.querySelector('[data-annotation-id]'));assert.equal(document.activeElement,confirmButton('Cancel'));
  await click(confirmButton('Cancel'));assert.ok(view.container.querySelector('[aria-labelledby="sg-annotation-title"]'));
  assert.equal(view.container.querySelector('[aria-label="Annotation text"]').value,'Delete test note');
  await click([...view.container.querySelectorAll('[aria-labelledby="sg-annotation-title"] button')].find(button=>button.textContent==='Close'));
  await click(view.container.querySelector('[aria-label="Add rectangle frame"]'));const frame=view.container.querySelector('[data-shape-id]');assert.ok(frame);
  await send(frame,key);assert.match(confirm().textContent,/Rectangle frame/);await click(confirmButton('Delete'));assert.equal(view.container.querySelector('[data-shape-id]'),null);
  await click(view.container.querySelector('[aria-label="Undo"]'));assert.ok(view.container.querySelector('[data-shape-id]'));assert.ok(view.container.querySelector('[data-annotation-id]'));assert.ok(view.container.querySelector('[data-point-id="evb"]'));
  assert.equal(JSON.stringify(view.source),original);assert.equal(view.posts.length,0);
 }finally{SVGElement.prototype.focus=oldFocus;await view.close();}
});
for(const key of ['Delete','Backspace'])test(`${key} confirms timeline and connection deletion without touching dates, and ignores modified keys`,async()=>{
 const view=await mount();
 const send=async(element,options={})=>act(async()=>element.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true,...options})));
 const confirm=()=>view.container.querySelector('[aria-labelledby="sg-delete-title"]');
 const confirmButton=name=>[...confirm().querySelectorAll('button')].find(button=>button.textContent===name);
 try{
  await selectTemplate(view.container);const original=JSON.stringify(view.source),dates=[...view.container.querySelectorAll('[data-point-id]')].map(node=>node.getAttribute('aria-label'));
  const connection=()=>view.container.querySelector('[data-connection-id]');assert.ok(connection());const id=connection().dataset.connectionId;
  for(const flags of [{ctrlKey:true},{metaKey:true},{altKey:true},{isComposing:true}])await send(connection(),flags);
  assert.equal(confirm(),null);
  await send(connection());assert.match(confirm().textContent,/Delete connection/);assert.ok(connection());
  assert.equal(document.activeElement,confirmButton('Cancel'),'Confirmation initially focuses the safe choice');
  await click(confirmButton('Cancel'));assert.equal(confirm(),null);assert.ok(connection());
  await send(connection());await click(confirmButton('Delete'));assert.equal(view.container.querySelector(`[data-connection-id="${id}"]`),null);
  assert.deepEqual([...view.container.querySelectorAll('[data-point-id]')].map(node=>node.getAttribute('aria-label')),dates);
  await click(view.container.querySelector('[aria-label="Undo"]'));assert.ok(view.container.querySelector(`[data-connection-id="${id}"]`));
  const canvas=view.container.querySelector('.sg-chart-scroll');await act(async()=>canvas.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:20,clientY:900})));
  await click([...document.querySelectorAll('[role="menuitem"]')].find(el=>el.textContent==='＋ Add timeline'));
  const name=view.container.querySelector('[role="dialog"] [name="name"]');await act(async()=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(name,'Delete timeline check');name.dispatchEvent(new Event('input',{bubbles:true}));});
  await click(view.container.querySelector('[role="dialog"] button[type="submit"]'));
  const lane=()=>[...view.container.querySelectorAll('[data-timeline-id]')].find(el=>el.getAttribute('aria-label')==='Delete timeline check timeline');assert.ok(lane());
  for(const flags of [{ctrlKey:true},{metaKey:true},{altKey:true},{isComposing:true}])await send(lane(),flags);
  assert.equal(confirm(),null);
  await send(lane());assert.match(confirm().textContent,/Delete timeline/);assert.ok(lane());
  await act(async()=>confirmButton('Cancel').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})));assert.equal(confirm(),null);assert.ok(lane());
  await send(lane());await click(confirmButton('Delete'));assert.equal(lane(),undefined);
  await click(view.container.querySelector('[aria-label="Undo"]'));assert.ok(lane());assert.equal(JSON.stringify(view.source),original);assert.equal(view.posts.length,0);
 }finally{await view.close();}
});
test('disabled/read-only decorations ignore deletion, and modifiers/IME do not trigger object deletion',async()=>{
 const container=document.createElement('div');document.body.append(container);const root=createRoot(container);let removed=0;
 try{
  for(const flag of [{disabled:true,readOnly:false},{disabled:false,readOnly:true},{disabled:false,readOnly:false}]){
   await act(async()=>root.render(createElement('svg',null,createElement(Annotation,{annotation:{id:'note',text:'Note',timelineId:'main',date:'2026-10-28',offsetY:10},x:0,y:0,...flag,local:()=>({x:0,y:0}),positionAt:()=>null,onRemove:()=>removed++}),createElement(Shape,{shape:{id:'frame'},box:{x:0,y:0,width:100,height:100},...flag,local:()=>({x:0,y:0}),onRemove:()=>removed++}))));
   for(const element of container.querySelectorAll('[data-annotation-id],[data-shape-id]'))for(const key of ['Delete','Backspace'])for(const options of flag.disabled||flag.readOnly?[{}]:[{ctrlKey:true},{metaKey:true},{altKey:true},{isComposing:true}])await act(async()=>element.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true,...options})));
  }
  assert.equal(removed,0);
 }finally{await act(async()=>root.unmount());container.remove();}
});
test('toolbar drop selects the timeline and date, validates standards, and text annotations save independently',async()=>{
 const view=await mount();
 const previousPoint=globalThis.DOMPoint;
 globalThis.DOMPoint=class {constructor(x,y){this.x=x;this.y=y;}matrixTransform(){return this;}};
 SVGElement.prototype.getScreenCTM=()=>({inverse(){return {};}});
 SVGElement.prototype.setPointerCapture=()=>{};SVGElement.prototype.hasPointerCapture=()=>false;SVGElement.prototype.focus=()=>{};
 try{
  const tools=view.container.querySelector('.sg-insert-tools');
  assert.equal(tools.previousElementSibling.getAttribute('aria-label'),'Show all dependencies');
  assert.deepEqual([...tools.querySelectorAll('button')].map(button=>button.textContent),['','','']);
  assert.ok([...tools.querySelectorAll('button')].every(button=>button.querySelector('svg')&&button.dataset.tooltip));
  assert.equal(view.container.querySelector('[aria-label="Add milestone"]').disabled,true);
  assert.equal(view.container.querySelector('[aria-label="Add text annotation"]').disabled,true);
  await selectTemplate(view.container);
  const canvas=view.container.querySelector('[data-testid="schedule-canvas"]');
  const drop=async(kind,x,y,type='drop')=>{const event=new MouseEvent(type,{clientX:x,clientY:y,bubbles:true,cancelable:true});Object.defineProperty(event,'dataTransfer',{value:{types:[`application/x-pdc-schedule-insert-${kind}`],dropEffect:'none'}});await act(async()=>canvas.dispatchEvent(event));return event;};
  await drop('milestone',220,120,'dragover');assert.ok(view.container.querySelector('[data-insert-preview="milestone"]'));
  const pointIds=new Set([...canvas.querySelectorAll('[data-point-id]')].map(node=>node.dataset.pointId));
  await drop('milestone',220,120);assert.ok(!view.container.querySelector('[role="dialog"]'));assert.ok(view.container.querySelector('aside[aria-label="Selected milestone details"]'));
  const created=[...canvas.querySelectorAll('[data-point-id]')].find(node=>!pointIds.has(node.dataset.pointId));assert.ok(created);
  const defaultName=view.container.querySelector('[aria-label="Standard milestone name"]').value;assert.ok(library.fields.Main.includes(defaultName));assert.notEqual(defaultName,'EVB');assert.notEqual(defaultName,'EVT');
  assert.match(created.getAttribute('aria-label'),/^Main: .* POR 2027-\d{2}-\d{2}/);
  await drop('text',250,110);
  const textarea=view.container.querySelector('[aria-label="Annotation text"]');assert.ok(textarea);
  assert.equal(textarea.value,'Text');assert.ok(canvas.querySelector('[data-annotation-id]'));assert.ok(view.container.querySelector('aside[aria-labelledby="sg-annotation-title"]'));assert.ok(!view.container.querySelector('[role="dialog"]'));
  await act(async()=>{Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(textarea,'Check RF validation\n确认时间');textarea.dispatchEvent(new Event('input',{bubbles:true}));});
  await click(view.container.querySelector('[aria-labelledby="sg-annotation-title"] button[type="submit"]'));
  let note=canvas.querySelector('[data-annotation-id]');assert.ok(note);assert.equal(note.querySelectorAll('tspan').length,2);
  const transform=note.getAttribute('transform');
  for(const [type,x,y]of [['pointerdown',250,110],['pointermove',290,130],['pointerup',290,130]])await act(async()=>note.dispatchEvent(new MouseEvent(type,{clientX:x,clientY:y,button:0,bubbles:true,cancelable:true})));
  note=canvas.querySelector('[data-annotation-id]');assert.notEqual(note.getAttribute('transform'),transform);
  await act(async()=>note.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true})));
  await click([...view.container.querySelectorAll('[aria-labelledby="sg-annotation-title"] button')].find(e=>e.textContent==='Delete'));
  await click([...view.container.querySelectorAll('[aria-labelledby="sg-delete-title"] button')].find(e=>e.textContent==='Delete'));
  assert.equal(canvas.querySelector('[data-annotation-id]'),null);await click(view.container.querySelector('[aria-label="Undo"]'));assert.ok(canvas.querySelector('[data-annotation-id]'));
  await click(view.container.querySelector('[aria-label="Save"]'));
  assert.equal(view.posts.length,1);const saved=view.posts[0].plan;
  assert.equal(saved.generator.annotations[0].text,'Check RF validation\n确认时间');assert.equal(readPlan(saved).generator.annotations.length,1);
  assert.equal(saved.timelines[0].milestones.find(p=>p.name==='EVB').date,'2027-04-24');
  await drop('text',10,20);assert.equal(view.container.querySelector('[aria-labelledby="sg-annotation-title"]'),null,'Dropping on a header is ignored');
 }finally{globalThis.DOMPoint=previousPoint;await view.close();}
});
test('text controls use icon-only alignment and bold/italic toggles without rewriting legacy styles on open',async()=>{
 const container=document.createElement('div');document.body.append(container);const root=createRoot(container);let value={fontWeight:500,fontColor:'#3566a8'},changes=0,disabled=false;
 const render=()=>root.render(createElement('fieldset',{disabled},createElement(ScheduleTextControls,{value,onChange:next=>{value=next;changes++;render();}})));
 const button=label=>container.querySelector(`button[aria-label="${label}"]`);
 try{
  await act(async()=>render());assert.equal(changes,0);assert.equal(value.fontWeight,500);
  assert.equal(container.querySelector('[aria-label="Font weight"]'),null);assert.equal(container.querySelector('[aria-label="Text alignment"]').getAttribute('role'),'group');
  for(const label of ['Bold','Italic','Align left','Align center','Align right']){const control=button(label);assert.ok(control.querySelector('svg'));assert.equal(control.textContent,'');assert.equal(control.dataset.tooltip,label);assert.equal(control.type,'button');assert.equal(control.hasAttribute('title'),false);}
  assert.equal(button('Align left').getAttribute('aria-pressed'),'true');assert.equal(button('Bold').getAttribute('aria-pressed'),'false');
  await click(button('Bold'));assert.equal(value.fontWeight,700);assert.equal(button('Bold').getAttribute('aria-pressed'),'true');
  await click(button('Bold'));assert.equal(value.fontWeight,400);assert.equal(button('Bold').getAttribute('aria-pressed'),'false');
  await click(button('Italic'));assert.equal(value.italic,true);await click(button('Italic'));assert.equal(value.italic,false);
  for(const [label,align]of [['Align center','center'],['Align right','right'],['Align left','left']]){await click(button(label));assert.equal(value.align,align);assert.equal(container.querySelectorAll('[aria-label="Text alignment"] [aria-pressed="true"]').length,1);}
  assert.equal(value.fontColor,'#3566a8');disabled=true;await act(async()=>render());const before=changes;await click(button('Bold'));assert.equal(changes,before);
  disabled=false;value={...value,fontWeight:600};await act(async()=>render());assert.equal(value.fontWeight,600);assert.equal(button('Bold').getAttribute('aria-pressed'),'true');
 }finally{await act(async()=>root.unmount());container.remove();}
});
test('default text and frames open non-modal inspectors, apply live and save without a separate creation dialog',async()=>{
 const view=await mount();
 const fill=async(input,text)=>act(async()=>{Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(input,text);input.dispatchEvent(new Event('input',{bubbles:true}));});
 try{
  await selectTemplate(view.container);await click(view.container.querySelector('[aria-label="Add text annotation"]'));
  assert.ok(view.container.querySelector('[data-annotation-id]'));assert.equal(view.container.querySelector('[aria-label="Annotation text"]').value,'Text');
  assert.ok(view.container.querySelector('aside[aria-labelledby="sg-annotation-title"]'));assert.ok(!view.container.querySelector('[aria-modal="true"]'));
  await fill(view.container.querySelector('[aria-label="Annotation text"]'),'');await click(view.container.querySelector('[aria-label="Save"]'));assert.equal(view.posts.length,0);assert.match(view.container.textContent,/Enter 1–1000 characters/);
  await fill(view.container.querySelector('[aria-label="Annotation text"]'),'Live text');assert.match(view.container.querySelector('[data-annotation-id]').textContent,/Live text/);
  await click(view.container.querySelector('[aria-label="Background color: Blue"]'));assert.equal(view.container.querySelector('[data-annotation-id] rect').getAttribute('fill'),'#3566a8');
  await click(view.container.querySelector('[aria-label="Save"]'));assert.equal(view.posts.length,1);assert.equal(view.posts[0].plan.generator.annotations[0].text,'Live text');
  await click(view.container.querySelector('[aria-label="Add rectangle frame"]'));assert.ok(view.container.querySelector('[data-shape-id]'));assert.ok(view.container.querySelector('aside[aria-labelledby="sg-shape-title"]'));assert.ok(!view.container.querySelector('aside[aria-labelledby="sg-annotation-title"]'));
  await click(view.container.querySelector('[aria-label="Border color: Red"]'));assert.equal(view.container.querySelector('[data-shape-border]').getAttribute('stroke'),'#b45b55');
  await click(view.container.querySelector('[aria-label="Save"]'));assert.equal(view.posts.length,2);assert.equal(view.posts[1].plan.generator.shapes[0].style.borderColor,'#b45b55');assert.ok(!view.container.querySelector('[aria-modal="true"]'));
  await act(async()=>view.container.querySelector('[data-annotation-id]').dispatchEvent(new MouseEvent('click',{bubbles:true})));assert.ok(view.container.querySelector('aside[aria-labelledby="sg-annotation-title"]'));
  assert.ok(!view.container.querySelector('aside[aria-labelledby="sg-shape-title"]'));
  await act(async()=>view.container.querySelector('[data-point-id="evb"]').dispatchEvent(new MouseEvent('click',{bubbles:true})));assert.ok(view.container.querySelector('aside[aria-label="Selected milestone details"]'));assert.ok(!view.container.querySelector('aside[aria-labelledby="sg-annotation-title"]'));
 }finally{await view.close();}
});
test('navigation opens a blank canvas without the moved administration control',async()=>{
 const view=await mount();try{
  assert.ok(view.container.querySelector('.sg-empty'));
  assert.equal(view.container.querySelector('[aria-label="Timelines"]'),null);
  assert.equal(view.container.querySelector('[data-testid="schedule-canvas"]'),null);
  assert.equal(view.container.querySelector('.sg-chart-axis'),null);
  assert.equal(view.container.querySelector('[aria-label="Standard field library"]'),null);
  assert.equal(view.posts.length,0);
 }finally{await view.close();}
});
test('standard fields are read-only for schedule editors without the server super-admin capability',async()=>{
 const view=await mount(undefined,'Phone',false,true);try{
  assert.equal(view.container.querySelector('[role="dialog"]'),null);
  const drawer=view.container.querySelector('section[aria-labelledby="sg-library-title"]');assert.ok(drawer);
  assert.match(drawer.textContent,/Only super administrators/);assert.equal(drawer.querySelector('.sg-library-save'),null);assert.equal(drawer.querySelector('.sg-library-add'),null);
  assert.ok([...drawer.querySelectorAll('.sg-library-row input,.sg-library-row button')].every(element=>element.disabled));
  const field=drawer.querySelector('[aria-label="Field 1"]'),before=field.value;
  await act(async()=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(field,'Unauthorized');field.dispatchEvent(new Event('input',{bubbles:true}));});
  assert.equal(field.value,before);assert.equal(view.libraryPosts.length,0);
  assert.equal(drawer.querySelector('h2').textContent,'Schedule standards');
 }finally{await view.close();}
});
test('Heatmap standards reorder stays local until Save and preserves Camera groups and stable IDs',async()=>{
 const view=await mount(undefined,'Phone',true,true);
 try{
  const panel=view.container.querySelector('[aria-labelledby="heatmap-standards-title"]');
  const button=name=>[...panel.querySelectorAll('button')].find(b=>b.textContent.trim()===name);
  await click([...panel.querySelectorAll('nav button')].find(b=>b.textContent.startsWith('Camera')));
  const order=()=>[...panel.querySelectorAll('[data-card]')].map(e=>e.dataset.card);
  const original=order();
  await click(panel.querySelector('[aria-label="Move Module down"]'));
  assert.deepEqual(order().slice(0,2),original.slice(0,2).reverse());assert.equal(view.posts.length,0);
  await click(button('Cancel'));assert.deepEqual(order(),original);
  await click(panel.querySelector('[aria-label="Delete Module"]'));assert.equal(view.posts.length,0);
  await click(button('Save and sync'));assert.equal(view.posts.length,0);
  let review=document.querySelector('[role="dialog"]');assert.match(review.textContent,/Remove \(1\): HW · Module/);
  await click(review.querySelector('.sg-library-cancel'));assert.equal(view.posts.length,0);
  await click(button('Cancel'));assert.deepEqual(order(),original);
  await click(panel.querySelector('[aria-label="Move Module down"]'));await click(button('Save and sync'));
  review=document.querySelector('[role="dialog"]');await click(review.querySelector('.sg-library-save'));
  assert.equal(view.posts.length,1);const body=view.posts[0];assert.equal(body.sheet,'Camera Heatmap');assert.equal(body.scope,'phone');
  assert.deepEqual(body.previous.map(row=>row.id),original);assert.deepEqual(body.fields.map(row=>row.id),order());
  assert.deepEqual(body.fields[1],body.previous[0]);assert.equal(body.fields[1].group,'HW');
 }finally{await view.close();}
});
test('server-authorized super admins retain rename, reorder, delete, add and Save fields',async()=>{
 const view=await mount(undefined,'Phone',true,true);try{
  assert.equal(view.container.querySelector('[role="dialog"]'),null);
  const drawer=view.container.querySelector('section[aria-labelledby="sg-library-title"]');
  const field=drawer.querySelector('[aria-label="Field 6"]');assert.equal(field.disabled,false);
  await act(async()=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(field,'evb');field.dispatchEvent(new Event('input',{bubbles:true}));});
  await click(drawer.querySelector('[aria-label="Move evb down"]'));await click(drawer.querySelector('[aria-label="Delete PCL"]'));
  const input=drawer.querySelector('[aria-label="New Main field"]');await act(async()=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'New gate');input.dispatchEvent(new Event('input',{bubbles:true}));});
  await click(drawer.querySelector('.sg-library-add button'));await click(drawer.querySelector('.sg-library-save'));
  assert.equal(view.libraryPosts.length,0);
  const review=document.querySelector('[role="dialog"]');assert.match(review.textContent,/New gate/);assert.match(review.textContent,/Remove \(1\): PCL/);
  await click(review.querySelector('.sg-library-save'));
  assert.equal(view.libraryPosts.length,1);assert.equal(view.libraryPosts[0].fields.Main[5],'evb');assert.equal(view.libraryPosts[0].fields.Main.includes('PCL'),false);assert.equal(view.libraryPosts[0].fields.Main.at(-1),'New gate');
  assert.ok(drawer.isConnected);assert.equal(drawer.querySelector('.sg-library-save').textContent,'Sync schedules');
 }finally{await view.close();}
});
test('New sits immediately left of Save and clears a clean canvas without confirmation or writes',async()=>{
 const view=await mount();try{
  const button=view.container.querySelector('[aria-label="New schedule"]');
  assert.equal(button.textContent,'New');assert.equal(button.nextElementSibling.getAttribute('aria-label'),'Save');
  await click(button);
  assert.ok(view.container.querySelector('.sg-empty'));assert.equal(view.container.querySelector('[role="alertdialog"]'),null);
  assert.equal(view.posts.length,0);
 }finally{await view.close();}
});
test('New confirms unsaved drafts, Cancel and Escape keep them, and confirmation resets all schedule content',async()=>{
 const view=await mount();try{
  const original=JSON.stringify(view.source);await selectTemplate(view.container);await chooseBasis(view.container,'CWV');
  await click(view.container.querySelector('[aria-label="Add rectangle frame"]'));assert.ok(view.container.querySelector('[data-shape-id]'));
  const newButton=()=>view.container.querySelector('[aria-label="New schedule"]');
  await click(newButton());
  const confirm=()=>view.container.querySelector('[aria-labelledby="sg-new-title"]');assert.ok(confirm());
  await click([...confirm().querySelectorAll('button')].find(b=>b.textContent==='Cancel'));
  assert.equal(confirm(),null);assert.ok(view.container.querySelector('[data-shape-id]'));
  assert.equal(view.container.querySelector('[aria-label="Search schedule templates"]').value,'Source');
  await click(newButton());await act(async()=>window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})));
  assert.equal(confirm(),null);assert.ok(view.container.querySelector('[data-shape-id]'));
  await click(newButton());await click([...confirm().querySelectorAll('button')].find(b=>b.textContent==='Start new'));
  assert.equal(confirm(),null);assert.ok(view.container.querySelector('.sg-empty'));
  for(const label of ['Roadmap project','Search schedule templates'])assert.equal(view.container.querySelector(`[aria-label="${label}"]`).value,'');
  assert.equal(view.container.querySelector('[aria-label="Template date basis"]').textContent,'POR');
  assert.equal(view.container.querySelector('[data-testid="schedule-canvas"]'),null);
  assert.equal(view.container.querySelector('[aria-label="Undo"]').disabled,true);
  assert.equal(view.container.querySelector('[aria-label="Redo"]').disabled,true);
  assert.equal(JSON.stringify(view.source),original);assert.equal(view.posts.length,0);
  await click(newButton());assert.equal(confirm(),null,'The new draft starts clean');
  await selectTemplate(view.container);await click(view.container.querySelector('[aria-label="Save"]'));
  assert.equal(view.posts.length,1);assert.equal(view.posts[0].project,'Destination');
 }finally{await view.close();}
});
test('New leaves a previously saved schedule alone and is unavailable in a locked project workspace',async()=>{
 const view=await mount();try{
  await selectTemplate(view.container);await click(view.container.querySelector('[aria-label="Save"]'));assert.equal(view.posts.length,1);
  await click(view.container.querySelector('[aria-label="New schedule"]'));
  assert.equal(view.container.querySelector('[role="alertdialog"]'),null);assert.ok(view.container.querySelector('.sg-empty'));assert.equal(view.posts.length,1);
 }finally{await view.close();}
 const locked=await mount('Source');try{assert.equal(locked.container.querySelector('[aria-label="New schedule"]'),null);}finally{await locked.close();}
});
for(const category of ['Phone','IoT'])test(`unbound custom diagrams export; choosing ${category} preserves the draft and validates its required domains`,async()=>{
 const view=await mount(undefined,category),oldCreate=URL.createObjectURL,oldRevoke=URL.revokeObjectURL,oldAnchorClick=dom.window.HTMLAnchorElement.prototype.click;
 let exported;URL.createObjectURL=blob=>{exported=blob;return 'blob:test';};URL.revokeObjectURL=()=>{};dom.window.HTMLAnchorElement.prototype.click=()=>{};
 const action=text=>[...document.querySelectorAll('[role="menuitem"]')].find(e=>e.textContent===text);
 const dialog=()=>view.container.querySelector('[aria-labelledby="sg-dialog-title"]');
 const setName=async value=>{const input=dialog().querySelector('[name="name"]');await act(async()=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,value);input.dispatchEvent(new Event('input',{bubbles:true}));});};
 const done=()=>click(dialog().querySelector('button[type="submit"]'));
 const add=async()=>{await act(async()=>view.container.querySelector('.sg-chart-scroll').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:20,clientY:100})));await click(action('＋ Add timeline'));};
 try{
  await add();assert.equal(dialog().querySelector('[aria-label="Timeline category"]'),null);await setName('Research');await done();
  const customRows=[...view.container.querySelectorAll('[data-timeline-id]')];assert.equal(customRows.length,1);assert.equal(customRows[0].getAttribute('aria-label'),'Research timeline');
  await click(view.container.querySelector('[aria-label="Add milestone"]'));
  const milestoneName=view.container.querySelector('[aria-label="Milestone name"]');await act(async()=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(milestoneName,'Prototype ready');milestoneName.dispatchEvent(new Event('input',{bubbles:true}));});
  assert.ok(view.container.querySelector('[data-point-id]').getAttribute('aria-label').includes('Prototype ready'));
  await click(view.container.querySelector('[aria-label="Export"]'));await click(action('SVG'));
  assert.match(await exported.text(),/Prototype ready/);assert.equal(view.posts.length,0);
  await click(view.container.querySelector('[aria-label="Save"]'));assert.match(view.container.textContent,/Choose a Roadmap project/);assert.equal(view.posts.length,0);
  await selectDestination(view.container);assert.ok(view.container.querySelector('[data-point-id]').getAttribute('aria-label').includes('Prototype ready'));
  assert.equal(view.container.querySelectorAll('[data-timeline-id]').length,1,'Binding preserves the custom diagram without silently adding domains');
  await click(view.container.querySelector('[aria-label="Save"]'));assert.match(view.container.textContent,/required timelines/);assert.equal(view.posts.length,0);
  for(const domain of category==='Phone'?['Main','Camera','SW']:['Main','SW']){
   await add();await click(dialog().querySelector('[aria-label="Timeline category"]'));await click([...document.querySelectorAll('[role="option"]')].find(e=>e.textContent===(domain==='Main'?'HW':domain)));
   if(domain==='SW'){await click(dialog().querySelector('[aria-label="SW PD"]'));await click([...document.querySelectorAll('[role="option"]')].find(e=>e.textContent==='NJ'));await click(dialog().querySelector('[aria-label="SW PD"]'));}
   await done();
  }
  await click(view.container.querySelector('[aria-label="Save"]'));assert.equal(view.posts.length,1);
  const saved=view.posts[0].plan;assert.equal(saved.timelines.find(l=>l.name==='Research').milestones[0].name,'Prototype ready');
  assert.equal(saved.timelines.some(l=>l.name==='Camera'),category==='Phone');
 }finally{URL.createObjectURL=oldCreate;URL.revokeObjectURL=oldRevoke;dom.window.HTMLAnchorElement.prototype.click=oldAnchorClick;await view.close();}
});
test('Export offers only SVG and PNG without Google authorization or cloud export requests',async()=>{
 const view=await mount();try{
  await chooseTemplate(view.container,'Source');const original=view.container.querySelector('[data-point-id]').getAttribute('aria-label');
  await click(view.container.querySelector('[aria-label="Export"]'));
  assert.deepEqual([...document.querySelectorAll('[role="menuitem"]')].map(el=>el.textContent),['SVG','PNG']);
  assert.equal(view.container.querySelector('[aria-labelledby="sg-google-export-title"]'),null);
  assert.equal(document.querySelector('script[src="https://accounts.google.com/gsi/client"]'),null);
  await act(async()=>document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})));
  assert.equal(view.container.querySelector('[data-point-id]').getAttribute('aria-label'),original);assert.equal(view.posts.length,0);
 }finally{await view.close();}
});
test('template-only selection uses the source category and updates it when switching Phone, IoT and unknown sources',async()=>{
 const view=await mount();try{
  const original=JSON.stringify(view.source);
  for(const [name,category]of [['Source','Phone'],['IoTSource','IoT'],['Unknown','Unclassified']]){
   await chooseTemplate(view.container,name);
   assert.ok(view.container.textContent.includes(`SW ${category} · ROW · BJ`),`${name} category should appear on its SW lane`);
   assert.equal(view.container.querySelector('[aria-label="Roadmap project"]').value,'');
  }
  assert.equal(JSON.stringify(view.source),original,'Source data and dates unchanged');
  assert.equal(view.posts.length,0);
 }finally{await view.close();}
});
test('a selected destination remains authoritative over the source category',async()=>{
 const view=await mount(undefined,'IoT');try{
  await selectTemplate(view.container);
  assert.ok(view.container.textContent.includes('SW IoT · ROW · BJ'));
 }finally{await view.close();}
});
test('selecting a destination after a template updates the SW category too',async()=>{
 const view=await mount(undefined,'IoT');try{
  await chooseTemplate(view.container,'Source');
  assert.ok(view.container.textContent.includes('SW Phone · ROW · BJ'));
  await selectDestination(view.container);
  assert.ok(view.container.textContent.includes('SW IoT · ROW · BJ'));
  assert.equal(view.posts.length,0);
 }finally{await view.close();}
});
test('HW configuration works from a project template alone and saves to its shared project without losing CWV',async()=>{
 const view=await mount();try{
  await chooseTemplate(view.container,'Source');
  assert.equal(view.container.querySelector('[aria-label="Roadmap project"]').value,'');
  for(const [action,name] of [['＋ Add timeline below','5G'],['Edit HW configuration','LTE']]){
   const main=view.container.querySelector('[data-timeline-id="main"]');
   await act(async()=>main.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,clientX:20,clientY:100})));
   assert.ok(![...document.querySelectorAll('[role="menuitem"]')].some(el=>el.textContent==='Add HW configuration'));
   await click([...document.querySelectorAll('[role="menuitem"]')].find(el=>el.textContent===action));
   if(action.includes('below')){await click(view.container.querySelector('[aria-label="Timeline category"]'));await click([...document.querySelectorAll('[role="option"]')].find(el=>el.textContent==='HW'));}
   const dialog=view.container.querySelector('[role="dialog"]');dialog.querySelector('input[name="name"]').value=name;
   await click([...dialog.querySelectorAll('button')].find(el=>el.textContent==='Done'));
  }
  assert.equal(view.container.querySelector('[aria-label="Roadmap project"]').value,'Source');
  assert.equal(view.posts.length,0);await click(view.container.querySelector('[aria-label="Save"]'));
  assert.equal(view.posts.length,1);const {project,plan}=view.posts[0];assert.equal(project,'Source');
  assert.deepEqual(plan.timelines.filter(l=>l.hwConfiguration).map(l=>l.hwConfiguration),['LTE','5G']);
  assert.equal(plan.timelines.find(l=>l.id==='main').milestones.find(p=>p.id==='evb').cwvDate,'2027-04-26');
 }finally{await view.close();}
});
test('only SW offers Region / SW PD editing; Cancel, Done, Undo and Save preserve the source and milestone dates',async()=>{
 const view=await mount();try{
  await selectTemplate(view.container);
  const original=JSON.stringify(view.source);
  const menuItem=()=>[...document.querySelectorAll('[role="menuitem"]')].find(el=>el.textContent==='Edit Region / SW PD');
  const openMenu=async label=>{const button=[...view.container.querySelectorAll('[data-timeline-id]')].find(el=>el.textContent.includes(label));assert.ok(button);await act(async()=>button.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,clientX:20,clientY:100})));};
  for(const label of ['Main','Camera']){await openMenu(label);assert.equal(menuItem(),undefined);}
  await openMenu('SW Phone');await click(menuItem());
  const dialog=()=>view.container.querySelector('[role="dialog"]');
  assert.equal(dialog().querySelector('[aria-label="Region"]').textContent,'ROW');
  assert.equal(dialog().querySelector('[aria-label="SW PD"]').textContent,'BJ');
  const choose=async(name,value)=>{await click(dialog().querySelector(`[aria-label="${name}"]`));await click([...document.querySelectorAll('[role="option"]')].find(el=>el.textContent===value));};
  await choose('Region','JP');await click([...dialog().querySelectorAll('button')].find(el=>el.textContent==='Cancel'));
  assert.ok(view.container.textContent.includes('SW Phone · ROW · BJ'));
  await openMenu('SW Phone');await click(menuItem());await choose('Region','JP');
  await click(dialog().querySelector('[aria-label="SW PD"]'));
  for(const name of ['NJ','SH','XM'])await click([...document.querySelectorAll('[role="option"]')].find(el=>el.textContent===name));
  await click(dialog().querySelector('[aria-label="SW PD"]'));
  await click([...dialog().querySelectorAll('button')].find(el=>el.textContent==='Done'));
  assert.equal(dialog(),null);assert.ok(view.container.textContent.includes('SW Phone · JP · NJ+SH+XM+BJ'));assert.equal(view.posts.length,0);
  await click(view.container.querySelector('[aria-label="Undo"]'));assert.ok(view.container.textContent.includes('SW Phone · ROW · BJ'));
  await click(view.container.querySelector('[aria-label="Redo"]'));assert.ok(view.container.textContent.includes('SW Phone · JP · NJ+SH+XM+BJ'));
  await click(view.container.querySelector('[aria-label="Save"]'));
  assert.equal(view.posts.length,1);const saved=view.posts[0].plan;
  assert.equal(saved.timelines.find(l=>l.id==='sw').swRegion,'JP');assert.deepEqual(saved.timelines.find(l=>l.id==='sw').swPd,['NJ','SH','XM','BJ']);
  assert.deepEqual(saved.timelines[0].milestones.map(p=>p.date),view.source.timelines[0].milestones.map(p=>p.date));assert.equal(JSON.stringify(view.source),original);
 }finally{await view.close();}
});

for(const basis of ['POR','CWV'])for(const order of ['project-first','template-first'])test(`same project/template works ${order} in ${basis} and preserves the other date basis across repeated saves`,async()=>{
 const view=await mount();try{
  const pickOwn=async()=>{const project=view.container.querySelector('[aria-label="Roadmap project"]');await act(async()=>{project.focus();Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(project,'Source');project.dispatchEvent(new Event('input',{bubbles:true}));});await click([...document.querySelectorAll('[role="option"]')].find(e=>e.textContent==='Source'));};
  if(order==='project-first'){await pickOwn();await chooseTemplate(view.container,'Source');}else{await chooseTemplate(view.container,'Source');await pickOwn();}
  await chooseBasis(view.container,basis);
  for(let i=0;i<2;i++)await click(view.container.querySelector('[aria-label="Save"]'));
  assert.equal(view.posts.length,2);for(const posted of view.posts){assert.equal(posted.project,'Source');assert.equal(posted.templateProject,'Source');const p=posted.plan.timelines[0].milestones.find(p=>p.id==='evb');assert.equal(p.date,'2027-04-24');assert.equal(p.cwvDate,'2027-04-26');}
  assert.equal(view.posts[0].version,1);assert.equal(view.posts[1].version,2);
 }finally{await view.close();}
});
test('text styles and rectangle resize/edit/delete persist and export without editing handles',async()=>{
 const view=await mount(),oldPoint=globalThis.DOMPoint,oldCreate=URL.createObjectURL,oldRevoke=URL.revokeObjectURL,oldAnchorClick=dom.window.HTMLAnchorElement.prototype.click;
 globalThis.DOMPoint=class {constructor(x,y){this.x=x;this.y=y;}matrixTransform(){return this;}};SVGElement.prototype.getScreenCTM=()=>({inverse(){return {};}});SVGElement.prototype.setPointerCapture=()=>{};SVGElement.prototype.hasPointerCapture=()=>false;SVGElement.prototype.focus=()=>{};
 const choose=async(label,value)=>{await click(view.container.querySelector(`[aria-label="${label}"]`));await click([...document.querySelectorAll('[role="option"]')].find(e=>e.textContent===value));};
 const formDone=id=>view.container.querySelector(`[aria-labelledby="${id}"] button[type="submit"]`);
 try{
  await selectTemplate(view.container);await click(view.container.querySelector('[aria-label="Add text annotation"]'));
  const text=view.container.querySelector('[aria-label="Annotation text"]');await act(async()=>{Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(text,'Styled comment');text.dispatchEvent(new Event('input',{bubbles:true}));});
  await choose('Font size','20px');await click(view.container.querySelector('[aria-label="Bold"]'));await click(view.container.querySelector('[aria-label="Align center"]'));await click(view.container.querySelector('[aria-label="Italic"]'));await click(view.container.querySelector('[aria-label="Text color: Red"]'));await click(view.container.querySelector('[aria-label="Background color: Blue"]'));await choose('Border style','Dashed');await choose('Border width','3px');await click(formDone('sg-annotation-title'));
  const annotation=view.container.querySelector('[data-annotation-id]'),label=annotation.querySelector('text');assert.equal(label.getAttribute('font-size'),'20');assert.equal(label.getAttribute('font-weight'),'700');assert.equal(label.getAttribute('font-style'),'italic');assert.equal(label.getAttribute('text-anchor'),'middle');assert.equal(label.getAttribute('fill'),'#b45b55');assert.equal(annotation.querySelector('rect').getAttribute('stroke-dasharray'),'8 5');
  assert.equal(annotation.querySelector('rect').getAttribute('fill'),'#3566a8');
  await click(view.container.querySelector('[aria-label="Add rectangle frame"]'));let frame=view.container.querySelector('[data-shape-id]');assert.ok(frame);
  await act(async()=>frame.dispatchEvent(new dom.window.FocusEvent('focusin',{bubbles:true})));
  const handle=view.container.querySelector('[data-shape-handle="se"]'),border=frame.querySelector('[data-shape-border]'),width=Number(border.getAttribute('width')),height=Number(border.getAttribute('height'));assert.ok(handle);
  const hx=Number(handle.getAttribute('x'))+6,hy=Number(handle.getAttribute('y'))+6;
  for(const [target,type,x,y]of [[handle,'pointerdown',hx,hy],[frame,'pointermove',hx+60,hy+10],[frame,'pointerup',hx+60,hy+10]])await act(async()=>target.dispatchEvent(new MouseEvent(type,{bubbles:true,cancelable:true,button:0,clientX:x,clientY:y})));
  frame=view.container.querySelector('[data-shape-id]');assert.ok(Number(frame.querySelector('[data-shape-border]').getAttribute('width'))>width);assert.ok(Number(frame.querySelector('[data-shape-border]').getAttribute('height'))>height);
  await act(async()=>frame.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true})));await choose('Border style','Dotted');await choose('Border width','4px');await click(view.container.querySelector('[aria-label="Border color: Blue"]'));await click(formDone('sg-shape-title'));
  frame=view.container.querySelector('[data-shape-id]');assert.equal(frame.querySelector('[data-shape-border]').getAttribute('stroke'),'#3566a8');
  let exported;URL.createObjectURL=blob=>{exported=blob;return 'blob:test';};URL.revokeObjectURL=()=>{};dom.window.HTMLAnchorElement.prototype.click=()=>{};
  await click(view.container.querySelector('[aria-label="Export"]'));await click([...document.querySelectorAll('[role="menuitem"]')].find(e=>e.textContent==='SVG'));
  const svg=await exported.text();assert.ok(svg.includes('font-style="italic"'));assert.ok(svg.includes('stroke-dasharray="2 4"'));assert.ok(!svg.includes('data-shape-handle'));assert.ok(!svg.includes('data-export-exclude'));
  const exportedSvg=new dom.window.DOMParser().parseFromString(svg,'image/svg+xml');assert.ok(!exportedSvg.querySelector('parsererror'),exportedSvg.querySelector('parsererror')?.textContent);assert.equal(exportedSvg.querySelector('[data-annotation-id] rect').getAttribute('fill'),'#3566a8');
  await act(async()=>frame.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true})));await click([...view.container.querySelectorAll('[aria-labelledby="sg-shape-title"] button')].find(e=>e.textContent==='Delete'));assert.ok(view.container.querySelector('[data-shape-id]'));await click([...view.container.querySelectorAll('[aria-labelledby="sg-delete-title"] button')].find(e=>e.textContent==='Delete'));assert.equal(view.container.querySelector('[data-shape-id]'),null);await click(view.container.querySelector('[aria-label="Undo"]'));assert.ok(view.container.querySelector('[data-shape-id]'));
  await click(view.container.querySelector('[aria-label="Save"]'));const saved=view.posts[0].plan;assert.equal(saved.generator.annotations[0].style.fontSize,20);assert.equal(saved.generator.shapes[0].style.borderWidth,4);assert.equal(readPlan(saved).generator.shapes.length,1);
  assert.equal(readPlan(saved).generator.annotations[0].style.backgroundColor,'#3566a8');
 }finally{globalThis.DOMPoint=oldPoint;URL.createObjectURL=oldCreate;URL.revokeObjectURL=oldRevoke;dom.window.HTMLAnchorElement.prototype.click=oldAnchorClick;await view.close();}
});
test('frames extend into the interval below the last timeline and retain their bounds in saved and read-only charts',async()=>{
 const view=await mount(),oldPoint=globalThis.DOMPoint,readonly=document.createElement('div');document.body.append(readonly);const readonlyRoot=createRoot(readonly);
 globalThis.DOMPoint=class {constructor(x,y){this.x=x;this.y=y;}matrixTransform(){return this;}};
 SVGElement.prototype.getScreenCTM=()=>({inverse(){return {};}});SVGElement.prototype.setPointerCapture=()=>{};SVGElement.prototype.hasPointerCapture=()=>false;SVGElement.prototype.focus=()=>{};
 try{
  await selectTemplate(view.container);await click(view.container.querySelector('[aria-label="Add rectangle frame"]'));
  const lanes=[...view.container.querySelectorAll('[data-timeline-id]')],canvas=view.container.querySelector('[data-testid="schedule-canvas"]'),rowHeight=Number(canvas.dataset.rowHeight),rowEnd=76+lanes.length*rowHeight;
  let frame=view.container.querySelector('[data-shape-id]');await act(async()=>frame.dispatchEvent(new dom.window.FocusEvent('focusin',{bubbles:true})));
  const handle=view.container.querySelector('[data-shape-handle="se"]'),hx=Number(handle.getAttribute('x'))+6,hy=Number(handle.getAttribute('y'))+6,targetY=rowEnd+100;
  for(const [element,type,y]of [[handle,'pointerdown',hy],[frame,'pointermove',targetY],[frame,'pointerup',targetY]])await act(async()=>element.dispatchEvent(new MouseEvent(type,{bubbles:true,cancelable:true,button:0,clientX:hx,clientY:y})));
  frame=view.container.querySelector('[data-shape-id]');let border=frame.querySelector('[data-shape-border]');assert.equal(Number(border.getAttribute('y'))+Number(border.getAttribute('height')),targetY);assert.equal(view.container.querySelectorAll('[data-timeline-id]').length,lanes.length);
  await click(view.container.querySelector('[aria-label="Undo"]'));await click(view.container.querySelector('[aria-label="Redo"]'));
  await click(view.container.querySelector('[aria-label="Save"]'));const saved=readPlan(view.posts[0].plan),shape=saved.generator.shapes[0];assert.equal(shape.to.timelineId,lanes.at(-1).dataset.timelineId);assert.equal(shape.to.offsetY,rowHeight+100);
  const noop=()=>{};await act(async()=>readonlyRoot.render(createElement(Chart,{plan:saved,selected:null,selectedEdge:null,showAll:false,showOffsetDays:false,zoom:1,timeScale:'month',onSelect:noop,onSelectEdge:noop,onConnect:noop,onMove:noop,onRemove:noop,onAdd:noop,onAddTimeline:noop,onRemoveTimeline:noop,onReorderTimeline:noop,onInteractionStart:noop,disabled:true,readOnly:true,svgRef:{current:null}})));
  border=readonly.querySelector('[data-shape-border]');assert.equal(Number(border.getAttribute('y'))+Number(border.getAttribute('height')),targetY);assert.ok(Number(readonly.querySelector('svg.sg-chart').getAttribute('height'))>=targetY+12);
  assert.deepEqual(saved.timelines[0].milestones.map(p=>p.date),view.source.timelines[0].milestones.map(p=>p.date));
 }finally{globalThis.DOMPoint=oldPoint;await act(async()=>readonlyRoot.unmount());readonly.remove();await view.close();}
});
test('transparent text boxes resize directly, undo, retain dimensions after text edits and save without moving milestones',async()=>{
 const view=await mount(),oldPoint=globalThis.DOMPoint;
 globalThis.DOMPoint=class {constructor(x,y){this.x=x;this.y=y;}matrixTransform(){return this;}};
 SVGElement.prototype.getScreenCTM=()=>({inverse(){return {};}});SVGElement.prototype.setPointerCapture=()=>{};SVGElement.prototype.hasPointerCapture=()=>false;SVGElement.prototype.focus=()=>{};
 const done=()=>view.container.querySelector('[aria-labelledby="sg-annotation-title"] button[type="submit"]');
 try{
  await selectTemplate(view.container);await click(view.container.querySelector('[aria-label="Add text annotation"]'));
  const text=view.container.querySelector('[aria-label="Annotation text"]');await act(async()=>{Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(text,'Resizable comment');text.dispatchEvent(new Event('input',{bubbles:true}));});
  await click(view.container.querySelector('[aria-label="Border style"]'));await click([...document.querySelectorAll('[role="option"]')].find(e=>e.textContent==='Transparent'));await click(done());
  let annotation=view.container.querySelector('[data-annotation-id]');const originalPosition=annotation.getAttribute('transform'),originalHeight=Number(annotation.querySelector('rect').getAttribute('height'));
  assert.equal(annotation.querySelector('rect').getAttribute('stroke'),'none');
  await act(async()=>annotation.dispatchEvent(new dom.window.FocusEvent('focusin',{bubbles:true})));
  const handle=view.container.querySelector('[data-annotation-resize]');assert.ok(handle);assert.ok(handle.closest('[data-export-exclude]'));
  const hx=Number(handle.getAttribute('x'))+6,hy=Number(handle.getAttribute('y'))+6;
  for(const [target,type,x,y]of [[handle,'pointerdown',hx,hy],[annotation,'pointermove',hx+100,hy+60],[annotation,'pointerup',hx+100,hy+60]])await act(async()=>target.dispatchEvent(new MouseEvent(type,{bubbles:true,cancelable:true,button:0,clientX:x,clientY:y})));
  annotation=view.container.querySelector('[data-annotation-id]');assert.equal(annotation.querySelector('rect').getAttribute('width'),'340');assert.equal(Number(annotation.querySelector('rect').getAttribute('height')),originalHeight+60);assert.equal(annotation.getAttribute('transform'),originalPosition);
  await click(view.container.querySelector('[aria-label="Undo"]'));assert.equal(view.container.querySelector('[data-annotation-id] rect').getAttribute('width'),'240');
  await click(view.container.querySelector('[aria-label="Redo"]'));annotation=view.container.querySelector('[data-annotation-id]');assert.equal(annotation.querySelector('rect').getAttribute('width'),'340');
  await act(async()=>annotation.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true})));await click(done());
  await click(view.container.querySelector('[aria-label="Save"]'));assert.equal(view.posts.length,1);
  const saved=view.posts[0].plan,note=readPlan(saved).generator.annotations[0];assert.equal(note.width,340);assert.equal(note.height,originalHeight+60);assert.equal(note.style.borderLineType,'none');
  assert.deepEqual(saved.timelines[0].milestones.map(p=>p.date),view.source.timelines[0].milestones.map(p=>p.date));
 }finally{globalThis.DOMPoint=oldPoint;await view.close();}
});
test('IoT Camera can be added, removed, undone and saved as absent; Phone Camera cannot be removed',async()=>{
 const view=await mount('IoTSource');
 const menu=async element=>act(async()=>element.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:20,clientY:100})));
 const item=name=>[...document.querySelectorAll('[role="menuitem"]')].find(e=>e.textContent===name);
 const camera=()=>[...view.container.querySelectorAll('[data-timeline-id]')].find(e=>e.getAttribute('aria-label')==='Camera timeline');
 try{
  assert.equal(camera(),undefined);
  await menu(view.container.querySelector('.sg-chart-scroll'));await click(item('＋ Add timeline'));
  await click(view.container.querySelector('[aria-label="Timeline category"]'));await click([...document.querySelectorAll('[role="option"]')].find(e=>e.textContent==='Camera'));
  assert.equal(view.container.querySelector('[role="dialog"] [name="name"]'),null,'Camera uses its fixed name');
  await click(view.container.querySelector('[role="dialog"] button[type="submit"]'));assert.ok(camera());
  await menu(camera());await click(item('Remove this timeline'));
  await click([...view.container.querySelectorAll('[role="alertdialog"] button')].find(e=>e.textContent==='Cancel'));assert.ok(camera());
  await menu(camera());await click(item('Remove this timeline'));
  await click([...view.container.querySelectorAll('[role="alertdialog"] button')].find(e=>e.textContent==='Delete'));assert.equal(camera(),undefined);
  await click(view.container.querySelector('[aria-label="Undo"]'));assert.ok(camera());await click(view.container.querySelector('[aria-label="Redo"]'));assert.equal(camera(),undefined);
  await click(view.container.querySelector('[aria-label="Save"]'));assert.equal(view.posts.length,1);assert.equal(view.posts[0].plan.timelines.some(l=>l.scheduleDomain==='Camera'),false);
 }finally{await view.close();}
 const phone=await mount();try{
  await selectTemplate(phone.container);
  const lane=[...phone.container.querySelectorAll('[data-timeline-id]')].find(e=>e.getAttribute('aria-label')==='Camera timeline');assert.ok(lane);
  await menu(lane);await click(item('Remove this timeline'));await click([...phone.container.querySelectorAll('[role="alertdialog"] button')].find(e=>e.textContent==='Delete'));
  assert.ok(phone.container.textContent.includes('Camera timelines are required'));assert.ok(phone.container.querySelector(`[data-timeline-id="${lane.dataset.timelineId}"]`));assert.equal(phone.posts.length,0);
 }finally{await phone.close();}
});
test('dropping Milestone below all rows creates one custom timeline atomically, supports rename, undo, and save',async()=>{
 const view=await mount(),previousPoint=globalThis.DOMPoint;
 globalThis.DOMPoint=class {constructor(x,y){this.x=x;this.y=y;}matrixTransform(){return this;}};
 SVGElement.prototype.getScreenCTM=()=>({inverse(){return {};}});
 try{
  await selectTemplate(view.container);const original=JSON.stringify(view.source);
  const rows=()=>[...view.container.querySelectorAll('[data-timeline-id]')],count=rows().length,area=view.container.querySelector('.sg-chart-scroll');
  const drop=async(kind='milestone',type='drop')=>{const e=new MouseEvent(type,{clientX:250,clientY:76+rows().length*180+50,bubbles:true,cancelable:true});Object.defineProperty(e,'dataTransfer',{value:{types:[`application/x-pdc-schedule-insert-${kind}`],dropEffect:'none'}});await act(async()=>area.dispatchEvent(e));return e;};
  const dialog=()=>view.container.querySelector('[role="dialog"]'),action=name=>[...dialog().querySelectorAll('button')].find(e=>e.textContent===name);
  const fill=async(input,value)=>act(async()=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,value);input.dispatchEvent(new Event('input',{bubbles:true}));});
  await drop('text');assert.equal(dialog(),null,'Text cannot create a timeline');
  await drop('milestone','dragover');assert.match(view.container.querySelector('[data-insert-preview]').textContent,/New timeline/);
  await drop();assert.ok(!dialog());assert.equal(rows().length,count+1);assert.ok(view.container.querySelector('aside[aria-label="Selected milestone details"]'));
  await click(view.container.querySelector('[aria-label="Undo"]'));assert.equal(rows().length,count);
  await drop();const created=[...view.container.querySelectorAll('[data-point-id]')].find(node=>node.getAttribute('aria-label').startsWith('Timeline: Milestone,'));assert.ok(created);
  const date=created.getAttribute('aria-label').match(/POR (\d{4}-\d{2}-\d{2})/)[1];
  await fill(view.container.querySelector('[aria-label="Milestone name"]'),'RF Review');
  assert.equal(dialog(),null);assert.equal(rows().length,count+1);let custom=rows().at(-1),id=custom.dataset.timelineId;
  assert.ok([...view.container.querySelectorAll('[data-point-id]')].some(e=>e.getAttribute('aria-label').includes(`Timeline: RF Review, POR ${date}`)));
  const menu=async lane=>act(async()=>lane.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:20,clientY:100})));
  for(const lane of rows().slice(0,-1)){await menu(lane);assert.ok(![...document.querySelectorAll('[role="menuitem"]')].some(e=>e.textContent==='Rename timeline'));await act(async()=>document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})));}
  await menu(custom);await click([...document.querySelectorAll('[role="menuitem"]')].find(e=>e.textContent==='Rename timeline'));
  assert.equal(dialog().querySelector('[name="name"]').value,'Timeline');await fill(dialog().querySelector('[name="name"]'),'Cancelled rename');await click(action('Cancel'));
  assert.equal(rows().at(-1).getAttribute('aria-label'),'Timeline timeline');
  await menu(rows().at(-1));await click([...document.querySelectorAll('[role="menuitem"]')].find(e=>e.textContent==='Rename timeline'));await fill(dialog().querySelector('[name="name"]'),'RF validation');await click(action('Done'));
  assert.equal(rows().at(-1).getAttribute('aria-label'),'RF validation timeline');
  await click(view.container.querySelector('[aria-label="Undo"]'));assert.equal(rows().at(-1).getAttribute('aria-label'),'Timeline timeline');
  await click(view.container.querySelector('[aria-label="Redo"]'));assert.equal(rows().at(-1).getAttribute('aria-label'),'RF validation timeline');
  await click(view.container.querySelector('[aria-label="Save"]'));assert.equal(view.posts.length,1);
  const saved=readPlan(view.posts[0].plan),lane=saved.timelines.find(lane=>lane.id===id);assert.equal(lane.name,'RF validation');assert.equal(lane.milestones[0].name,'RF Review');assert.equal(lane.milestones[0].date,date);assert.equal(lane.isMain,false);
  assert.equal(JSON.stringify(view.source),original);assert.equal(saved.timelines[0].milestones.find(p=>p.name==='EVB').date,'2027-04-24');
 }finally{globalThis.DOMPoint=previousPoint;await view.close();}
});
test('blank space below existing timelines opens Add timeline without changing lane-specific menus',async()=>{
 const view=await mount();try{
  await selectTemplate(view.container);
  const rows=()=>[...view.container.querySelectorAll('[data-timeline-id]')];const count=rows().length;
  const open=async element=>act(async()=>element.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:20,clientY:900})));
  await open(view.container.querySelector('.sg-chart-scroll'));
  let actions=[...document.querySelectorAll('[role="menuitem"]')];assert.deepEqual(actions.map(e=>e.textContent),['＋ Add timeline']);
  await click(actions[0]);assert.equal(view.container.querySelector('[role="dialog"] h2').textContent,'Add timeline');
  assert.equal(view.container.querySelector('[aria-label="Timeline category"]').textContent,'Other');
  assert.ok(view.container.querySelector('[role="dialog"] [name="name"]'));
  await click(view.container.querySelector('[aria-label="Timeline category"]'));
  await click([...document.querySelectorAll('[role="option"]')].find(e=>e.textContent==='SW'));
  assert.ok(view.container.querySelector('[aria-label="Optional regions"]'));
  await click([...view.container.querySelectorAll('[role="dialog"] button')].find(e=>e.textContent==='Cancel'));
  assert.equal(rows().length,count);assert.equal(view.posts.length,0);
  await open(view.container.querySelector('[data-timeline-id="sw"]'));
  actions=[...document.querySelectorAll('[role="menuitem"]')];assert.ok(actions.some(e=>e.textContent==='Edit Region / SW PD'));assert.ok(actions.some(e=>e.textContent==='＋ Add timeline below'));
  await click(actions.find(e=>e.textContent==='＋ Add timeline below'));
  assert.equal(view.container.querySelector('[aria-label="Timeline category"]').textContent,'Other','Every opening resets the default even after choosing SW');
  await click([...view.container.querySelectorAll('[role="dialog"] button')].find(e=>e.textContent==='Cancel'));
  await open(view.container.querySelector('[data-testid="schedule-canvas"]>rect'));
  assert.deepEqual([...document.querySelectorAll('[role="menuitem"]')].map(e=>e.textContent),['＋ Add timeline']);
 }finally{await view.close();}
});
test('Ctrl/Cmd C/V creates independent current-page timelines, preserves text shortcuts, supports undo, hide/restore and saved copies',async()=>{
 const view=await mount();
 const key=async(element,value,meta=false)=>{let event;await act(async()=>{element.focus();event=new KeyboardEvent('keydown',{key:value,ctrlKey:!meta,metaKey:meta,bubbles:true,cancelable:true});element.dispatchEvent(event);});return event.defaultPrevented;};
 const menu=async lane=>{await act(async()=>lane.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,clientX:20,clientY:100})));};
 const action=text=>[...document.querySelectorAll('[role="menuitem"]')].find(el=>el.textContent===text);
 const lanes=()=>[...view.container.querySelectorAll('[data-timeline-id]')];
 try{
  await selectTemplate(view.container);const count=lanes().length;
  const original=JSON.stringify(view.source),main=lanes().find(l=>l.dataset.timelineId==='main');
  const finish=async name=>{const dialog=view.container.querySelector('[role="dialog"]');assert.equal(dialog.querySelector('h2').textContent,'Edit HW configuration');dialog.querySelector('input[name="name"]').value=name;await click(dialog.querySelector('button[type="submit"]'));};
  assert.equal(await key(main,'c'),true);assert.equal(await key(main,'v'),true);assert.equal(lanes().length,count);await finish('LTE');assert.equal(lanes().length,count+1);
  const copy=lanes().find(l=>l.getAttribute('aria-label')==='HW · LTE timeline');assert.ok(copy);
  const project=view.container.querySelector('[aria-label="Roadmap project"]');
  assert.equal(await key(project,'c'),false);assert.equal(await key(project,'v'),false);assert.equal(lanes().length,count+1);
  await key(main,'c',true);await key(main,'v',true);await finish('WiFi');assert.equal(lanes().length,count+2);
  await click(view.container.querySelector('[aria-label="Undo"]'));assert.equal(lanes().length,count+1);
  await click(view.container.querySelector('[aria-label="Redo"]'));assert.equal(lanes().length,count+2);
  await menu(main);await click(action('Hide timeline'));assert.ok(!lanes().some(l=>l.dataset.timelineId==='main'));
  await click(view.container.querySelector('[aria-label="Hidden timelines"]'));await click(action('Show Main'));assert.ok(lanes().some(l=>l.dataset.timelineId==='main'));
  const copiedNode=view.container.querySelector('[data-point-id]:not([data-point-id="evb"]):not([data-point-id="evt"])');assert.ok(copiedNode);
  await act(async()=>copiedNode.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true})));
  const apply=[...view.container.querySelectorAll('button')].find(el=>el.textContent==='Apply change');assert.ok(apply);await click(apply);
  await click(view.container.querySelector('[aria-label="Save"]'));assert.equal(view.posts.length,1);
  const saved=view.posts[0].plan,copies=saved.timelines.filter(l=>l.hwConfiguration);
  assert.equal(copies.length,2);assert.ok(copies.every(l=>!l.isMain&&l.scheduleDomain==='Main'));
  assert.deepEqual(saved.timelines.find(l=>l.id==='main').milestones.map(p=>p.date),view.source.timelines[0].milestones.map(p=>p.date));
  assert.equal(JSON.stringify(view.source),original);assert.ok(copies.some(l=>l.milestones.some(p=>p.date==='2027-04-25')));
  // Hiding every row must leave the recovery menu accessible.
  for(const lane of lanes()){await menu(lane);await click(action('Hide timeline'));}
  assert.equal(lanes().length,0);assert.ok(view.container.querySelector('[aria-label="Hidden timelines"]'));
  await click(view.container.querySelector('[aria-label="Hidden timelines"]'));await click(action('Show Main'));assert.equal(lanes().length,1);
 }finally{await view.close();}
});

for(const basis of ['POR','CWV'])test(`comparison Save opens an English dialog and makes no write; choosing ${basis} then saves one baseline`,async()=>{
 const view=await mount();
 try{
  await selectTemplate(view.container);await chooseBasis(view.container,'POR / CWV');
  assert.deepEqual([...view.container.querySelectorAll('[data-date-track="CWV"] [data-track-date] tspan')].map(label=>label.textContent.trim()),['(+2)','(-2)']);
  const save=view.container.querySelector('button[aria-label="Save"]');assert.equal(save.disabled,false);await click(save);
  assert.equal(view.posts.length,0);
  const dialog=view.container.querySelector('[role="alertdialog"]');assert.ok(dialog);
  assert.ok(dialog.textContent.includes('for reference only and cannot be saved'));assert.ok(dialog.textContent.includes('select POR or CWV under Template dates'));
  assert.equal(document.activeElement.textContent,'OK');
  await act(async()=>document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Tab',bubbles:true,cancelable:true})));assert.ok(dialog.contains(document.activeElement));
  await act(async()=>document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})));
  assert.equal(view.container.querySelector('[role="alertdialog"]'),null);assert.equal(document.activeElement,save);
  await click(save);await click(view.container.querySelector('[role="alertdialog"] button'));assert.equal(document.activeElement,save);assert.equal(view.posts.length,0);
  await chooseBasis(view.container,basis);await click(save);
  assert.equal(view.posts.length,1);assert.equal(view.posts[0].project,'Destination');
  const points=view.posts[0].plan.timelines[0].milestones,original=view.source.timelines[0].milestones;
  assert.deepEqual(points.map(point=>point.date),original.map(point=>basis==='POR'?point.date:point.cwvDate));assert.ok(points.every(point=>point.cwvDate===null));
 }finally {await view.close();}
});
test('comparison guidance appears even before selecting a destination project',async()=>{
 const view=await mount();try{await chooseBasis(view.container,'POR / CWV');await click(view.container.querySelector('button[aria-label="Save"]'));assert.ok(view.container.querySelector('[role="alertdialog"]'));assert.equal(view.posts.length,0);}finally{await view.close();}
});
test('editing an existing project still saves its POR and CWV dates',async()=>{
 const view=await mount('Existing');try{
  assert.equal(view.container.querySelector('[aria-label="Template date basis"]'),null);
  await click(view.container.querySelector('button[aria-label="Save"]'));assert.equal(view.posts.length,1);assert.equal(view.posts[0].project,'Existing');assert.equal(view.posts[0].plan.timelines[0].milestones[0].cwvDate,'2027-04-26');
 }finally{await view.close();}
});
