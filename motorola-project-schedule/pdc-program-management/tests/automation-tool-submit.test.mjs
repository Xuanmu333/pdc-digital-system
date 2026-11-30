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
const mocks={gsap:'export default {registerPlugin(){}}','@gsap/react':'export function useGSAP(){}','gsap/ScrollTrigger':'export const ScrollTrigger={refresh(){}}'};
const hook=registerHooks({
 resolve(s,c,next){if(mocks[s])return{url:'mock:'+s,shortCircuit:true};if(s.startsWith('@/')||s.startsWith('.')&&c.parentURL?.startsWith(source.href)){const file=s.startsWith('@/')?new URL(s.slice(2),source):new URL(s,c.parentURL);for(const ext of['','.tsx','.ts'])if(existsSync(fileURLToPath(file)+ext))return next(file.href+ext,c)}return next(s,c)},
 load(url,c,next){if(url.startsWith('mock:'))return{format:'module',shortCircuit:true,source:mocks[url.slice(5)]};if(url.endsWith('.css'))return{format:'module',shortCircuit:true,source:''};if(url.startsWith(source.href)&&url.endsWith('.tsx'))return{format:'module',shortCircuit:true,source:ts.transpileModule(readFileSync(new URL(url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX}}).outputText};return next(url,c)}
});
const {default:Workspace}=await import('../src/components/automation/AutomationWorkspace.tsx');hook.deregister();
const {createRoot}=await import('react-dom/client');
after(()=>dom.window.close());
const button=(text,scope=document)=>[...scope.querySelectorAll('button')].find(b=>b.textContent.trim()===text);
async function click(el){assert.ok(el);await act(async()=>el.click())}
async function fill(el,value){assert.ok(el);await act(async()=>{Object.getOwnPropertyDescriptor(el.tagName==='INPUT'?HTMLInputElement.prototype:HTMLTextAreaElement.prototype,'value').set.call(el,value);el.dispatchEvent(new Event('input',{bubbles:true}))})}
async function setup(owner){
 const writes=[];let uploadFailure=false,saveFailure=false;
 let collection={tools:[],categories:['Engineering'],revision:'c1',canEdit:true,canManage:owner},plan={tasks:[],revision:'p1'};
 globalThis.fetch=async(url,init={})=>{
  const name=url.split('/').at(-1);if(!init.method||init.method==='GET')return Response.json({collection,plan});
  writes.push({name,body:init.body});
  if(name==='covers')return uploadFailure?Response.json({error:'Upload failed'},{status:503}):Response.json({url:'/api/automation/covers/12345678-1234-4123-8123-123456789abc.png'});
  if(saveFailure)return Response.json({error:'Sheets unavailable'},{status:503});
  const body=JSON.parse(init.body);
  if(name==='tools')collection={...collection,tools:[body.tool],revision:'c2'};
  if(name==='categories')collection={...collection,categories:body.categories.map(r=>r.name),revision:'c2'};
  return Response.json({collection,plan});
 };
 const container=document.createElement('div');document.body.append(container);const root=createRoot(container);
 await act(async()=>root.render(createElement(Workspace)));
 return {writes,failUpload:v=>uploadFailure=v,failSave:v=>saveFailure=v,dispose:async()=>{await act(async()=>root.unmount());container.remove()}};
}
test('all page viewers can add tools; Apply uploads then saves directly and Cancel writes nothing',async()=>{
 const app=await setup(false);
 try{
  assert.equal(document.querySelector('[aria-label="Workspace editing"]'),null);
  await click(button('Add tool'));assert.ok(document.querySelector('.tool-editor-dialog'));assert.equal(document.querySelector('.category-editor'),null);
  await click(button('Cancel'));assert.equal(app.writes.length,0);
  await click(button('Add tool'));
  await fill(document.querySelector('input[placeholder="e.g. Report Studio"]'),'New tool');
  await fill(document.querySelector('textarea[maxlength="220"]'),'Tool introduction');
  const file=document.querySelector('input[type="file"]');
  Object.defineProperty(file,'files',{value:[new File(['image'],'cover.png',{type:'image/png'})]});
  await act(async()=>file.dispatchEvent(new Event('change',{bubbles:true})));
  app.failUpload(true);await click(button('Apply'));assert.match(document.querySelector('.tool-editor-message').textContent,/Upload failed/);assert.deepEqual(app.writes.map(w=>w.name),['covers']);
  app.failUpload(false);app.failSave(true);await click(button('Apply'));
  assert.ok(document.querySelector('.tool-editor-dialog'));assert.match(document.querySelector('.tool-editor-message').textContent,/Sheets unavailable/);
  app.failSave(false);await click(button('Apply'));
  assert.equal(document.querySelector('.tool-editor-dialog'),null);
  assert.deepEqual(app.writes.map(w=>w.name),['covers','covers','tools','tools'],'Retry reuses the uploaded cover');
  const body=JSON.parse(app.writes.at(-1).body);assert.equal(body.tool.name,'New tool');assert.equal(body.tool.cover,'/api/automation/covers/12345678-1234-4123-8123-123456789abc.png');assert.ok(body.plan.startDate);assert.equal(body.collectionRevision,'c1');
 }finally{await app.dispose()}
});
test('owner Add tool does not start global editing; Edit only manages categories/workstreams',async()=>{
 const app=await setup(true);
 try{
  const dock=()=>document.querySelector('[aria-label="Workspace editing"]');
  await click(button('Add tool'));assert.equal(dock().textContent.trim(),'Edit');await click(button('Cancel'));
  await click(button('Edit',dock()));assert.ok(document.querySelector('.category-editor'));assert.equal(document.querySelector('.plan-editor'),null);
  await fill(document.querySelector('input[aria-label="Category 1"]'),'Delivery');
  await click(button('Save changes'));assert.equal(document.querySelector('.category-editor'),null);assert.deepEqual(app.writes.map(w=>w.name),['categories']);
  assert.deepEqual(JSON.parse(app.writes[0].body).categories,[{original:'Engineering',name:'Delivery'}]);
 }finally{await app.dispose()}
});


test('Workstreams counts categories including Skill without a delivery plan, and updates on refresh',async()=>{
 const categories=['Foundation','Automation','Intelligence','Governance'];
 const plan={tasks:categories.map((name,i)=>({id:'root-'+i,parentId:'',name,startDate:'2026-11-02',endDate:'2026-11-09',progress:0,owner:'',notes:''})),revision:'p1'};
 let collection={tools:[],categories,revision:'c1',canEdit:true,canManage:false};
 globalThis.fetch=async()=>Response.json({collection,plan});
 const container=document.createElement('div');document.body.append(container);const root=createRoot(container);
 const count=()=>[...container.querySelectorAll('.collection-metrics > div')].find(el=>el.querySelector('span').textContent==='Workstreams').querySelector('b').textContent;
 try{
  await act(async()=>root.render(createElement(Workspace)));
  assert.equal(count(),'04');
  collection={...collection,categories:[...categories,'Skill'],revision:'c2'};
  await click(container.querySelector('[aria-label="Refresh tools"]'));
  assert.equal(count(),'05');
  assert.equal(plan.tasks.length,4);
  assert.ok(button('Skill',container));
  await click(button('Skill',container));
  assert.equal(count(),'05','Filtering tools must not change the collection workstream count');
 }finally{await act(async()=>root.unmount());container.remove()}
});

test('initial loading and failures never render demo cards; refresh retains real cards and prioritizes six covers',async()=>{
 const requests=[];let pending;
 globalThis.fetch=(url)=>{requests.push(url);return new Promise(resolve=>{pending=resolve})};
 const container=document.createElement('div');document.body.append(container);const root=createRoot(container);
 const collection={tools:Array.from({length:8},(_,i)=>({id:'real-'+i,name:'Real tool '+i,summary:'Saved description',category:'Engineering',status:'Planned',workstreamIds:[],cover:'https://example.test/cover'+i+'.png'})),categories:['Engineering'],revision:'c1',canEdit:true,canManage:false};
 const plan={tasks:[],revision:'p1'};
 try{
  await act(async()=>root.render(createElement(Workspace)));
  assert.deepEqual(requests,['/api/automation/workspace']);
  assert.equal(container.querySelectorAll('.tool-skeleton').length,12);
  assert.equal(container.querySelectorAll('.tool-open').length,0);
  assert.doesNotMatch(container.textContent,/Field mapping|Sync validation|No tools found|No linked workstreams/);
  await act(async()=>pending(Response.json({error:'Temporary failure'},{status:503})));
  assert.equal(container.querySelectorAll('.tool-skeleton').length,0);
  assert.match(container.querySelector('[role="alert"]').textContent,/Temporary failure/);
  await click(button('Retry'));assert.equal(requests.at(-1),'/api/automation/workspace?refresh=1');
  await act(async()=>pending(Response.json({collection,plan})));
  assert.equal(container.querySelectorAll('.tool-open').length,8);
  assert.equal(container.querySelectorAll('img[loading="eager"][fetchpriority="high"]').length,6);
  assert.equal(container.querySelectorAll('img[loading="lazy"]').length,2);
  await click(container.querySelector('[aria-label="Refresh tools"]'));
  assert.equal(container.querySelectorAll('.tool-open').length,8);
  assert.equal(container.querySelectorAll('.tool-skeleton').length,0);
  await act(async()=>pending(Response.json({error:'Refresh failed'},{status:503})));
  assert.equal(container.querySelectorAll('.tool-open').length,8);
  await click(button('Retry'));
  await act(async()=>pending(Response.json({collection:{...collection,tools:[]},plan})));
  assert.match(container.textContent,/No tools found/);assert.equal(container.querySelectorAll('.tool-open').length,0);
 }finally{await act(async()=>root.unmount());container.remove()}
});
