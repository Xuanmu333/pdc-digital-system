import assert from 'node:assert/strict';
import {test} from 'node:test';
import {registerHooks} from 'node:module';
import {existsSync,readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import ts from 'typescript';
import {act,createElement,createRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {renderToStaticMarkup} from 'react-dom/server';
import {JSDOM} from 'jsdom';

const sourceRoot=new URL('../src/',import.meta.url);
const hook=registerHooks({resolve(s,c,next){
 if(s.startsWith('@/')||(s.startsWith('.')&&c.parentURL?.startsWith(sourceRoot.href)&&! /\.(tsx?|jsx?|mjs)$/.test(s))){
  const file=s.startsWith('@/')?new URL(s.slice(2),sourceRoot):new URL(s,c.parentURL);
  return next(file.href+(existsSync(fileURLToPath(file)+'.tsx')?'.tsx':'.ts'),c);
 }
 return next(s,c);
},load(url,context,next){
 if(url.startsWith(sourceRoot.href)&&url.endsWith('.tsx'))return {format:'module',shortCircuit:true,source:ts.transpileModule(readFileSync(new URL(url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX}}).outputText};
 return next(url,context);
}});
const {default:ProjectStatusSchedule}=await import('../src/components/ProjectStatusSchedule.tsx');
const {default:SwTimelineFields}=await import('../src/components/SwTimelineFields.tsx');
const {importLegacySchedules}=await import('../src/lib/project-schedule.ts');
const {patchDomainSchedule}=await import('../src/lib/project-schedule.ts');
const {catalogFromFields,DEFAULT_STANDARD_FIELDS}=await import('../src/lib/standard-milestone-library.ts');
hook.deregister();
for(const category of ['Phone','IoT'])test(`shared SW ${category} Fields applies to every row, new rows and saved schedules without losing dates`,async()=>{
 const dom=new JSDOM('<div id="root"></div>',{url:'http://localhost',pretendToBeVisual:true});
 const previous=Object.fromEntries(['window','document','fetch','requestAnimationFrame','cancelAnimationFrame','IS_REACT_ACT_ENVIRONMENT'].map(key=>[key,globalThis[key]]));
 Object.assign(globalThis,{window:dom.window,document:dom.window.document,requestAnimationFrame:dom.window.requestAnimationFrame.bind(dom.window),cancelAnimationFrame:dom.window.cancelAnimationFrame.bind(dom.window),IS_REACT_ACT_ENVIRONMENT:true});
 const catalog=catalogFromFields(DEFAULT_STANDARD_FIELDS),fields=catalog[`SW ${category}`];
 let {plan}=importLegacySchedules('Test',null,{hw:{},sw:{'Regions Config':'["ROW","NA"]'},camera:{}},catalog,category);
 const lanes=plan.timelines.filter(l=>l.scheduleDomain==='SW');
 lanes[0].milestones=lanes[0].milestones.slice(0,2);lanes[1].milestones=lanes[1].milestones.slice(1,3);
 lanes[0].milestones[0].date='2026-01-01';lanes[1].milestones[0].date='2026-02-02';
 const original=structuredClone(plan),ref=createRef(),writes=[];
 globalThis.fetch=async(url,options)=>{
  if(options?.method==='POST'){const payload=JSON.parse(options.body);writes.push(payload);plan=patchDomainSchedule(plan,payload.changes,catalog,category);return {ok:true,json:async()=>({ok:true,version:1})};}
  return {ok:true,json:async()=>({plan,version:0,library:{catalog,fields:DEFAULT_STANDARD_FIELDS,version:1},category,conflicts:[]})};
 };
 const root=createRoot(document.getElementById('root'));
 const click=async el=>{assert.ok(el);await act(async()=>el.click());};
 const choose=async(label,value)=>{const trigger=document.querySelector(`[aria-label="${label}"]`);await click(trigger);await click([...document.querySelectorAll('[role="option"]')].find(el=>el.textContent===value));await act(async()=>document.dispatchEvent(new dom.window.KeyboardEvent('keydown',{key:'Escape',bubbles:true})));};
 const render=async editing=>act(async()=>root.render(createElement(ProjectStatusSchedule,{ref,project:'Test',domain:'SW',editing,onDirty:()=>{}})));
 try{
  await render(true);
  assert.deepEqual([...document.querySelector('[aria-label="SW standard fields"]').closest('.grid').querySelectorAll('label > span')].map(el=>el.textContent),['SW PD','Optional Regions','Fields']);
  assert.equal(document.querySelectorAll('[aria-label$="standard fields"]').length,1);
  assert.equal(document.querySelector('[aria-label="SW standard fields"]').textContent,'Fields · 3 selected');
  await choose('SW standard fields',fields[0].name);
  assert.equal(document.querySelectorAll('thead th').length,5);
  for(const body of document.querySelectorAll('tbody'))assert.equal(body.querySelectorAll('tr')[0].querySelectorAll('td button[aria-haspopup="dialog"]').length,2);
  await choose('SW standard fields','No fields');assert.equal(document.querySelectorAll('thead th').length,3);
  await choose('SW standard fields',fields[0].name);
  await choose('SW PD','NJ');await choose('Optional regions','ROW');await choose('Optional regions','PRC');
  await click([...document.querySelectorAll('button')].find(el=>el.textContent==='Add region + SW PD'));
  assert.equal(document.querySelectorAll('tbody').length,3);assert.equal(document.querySelectorAll('thead th').length,4);
  await act(async()=>ref.current.cancel());assert.equal(document.querySelectorAll('tbody').length,2);assert.equal(document.querySelectorAll('thead th').length,6);assert.equal(writes.length,0);
  await choose('SW standard fields',fields[0].name);await act(async()=>ref.current.save());
  const saved=plan.timelines.filter(l=>l.scheduleDomain==='SW');
  for(const row of saved)assert.deepEqual(row.milestones.filter(p=>!p.scheduleExcluded&&!p.standardHidden).map(p=>p.standardFieldId),fields.slice(1,3).map(f=>f.id));
  assert.equal(saved[0].milestones.find(p=>p.standardFieldId===fields[0].id).date,'2026-01-01');
  assert.equal(saved[1].milestones.find(p=>p.standardFieldId===fields[1].id).date,'2026-02-02');
  assert.deepEqual(plan.timelines.filter(l=>l.scheduleDomain!=='SW'),original.timelines.filter(l=>l.scheduleDomain!=='SW'));
  await render(false);await render(true);assert.equal(document.querySelector('[aria-label="SW standard fields"]').textContent,'Fields · 2 selected');
  await choose('SW standard fields',fields[0].name);await act(async()=>ref.current.save());
  assert.equal(plan.timelines.find(l=>l.id===lanes[0].id).milestones.find(p=>p.standardFieldId===fields[0].id).date,'2026-01-01');
 }finally{await act(async()=>root.unmount());Object.assign(globalThis,previous);dom.window.close();}
});
test('SW PD supports all four locations in timeline creation and Status editing, including save payload',async()=>{
 const dom=new JSDOM('<div id="root"></div>',{url:'http://localhost',pretendToBeVisual:true});
 const previous=Object.fromEntries(['window','document','fetch','requestAnimationFrame','cancelAnimationFrame','IS_REACT_ACT_ENVIRONMENT'].map(key=>[key,globalThis[key]]));
 Object.assign(globalThis,{window:dom.window,document:dom.window.document,requestAnimationFrame:dom.window.requestAnimationFrame.bind(dom.window),cancelAnimationFrame:dom.window.cancelAnimationFrame.bind(dom.window),IS_REACT_ACT_ENVIRONMENT:true});
 const root=createRoot(document.getElementById('root')),ref=createRef();
 const locations=['NJ','SH','XM','BJ'];let selected=[],saved;
 function Fields(){const [pd,setPd]=useState([]);return createElement(SwTimelineFields,{regions:['ROW'],pd,onRegions:()=>{},onPd:values=>{selected=values;setPd(values);}});}
 const click=async element=>{assert.ok(element);await act(async()=>element.click());};
 const selectAll=async trigger=>{
  await click(trigger);
  for(const location of locations)await click([...document.querySelectorAll('[role="option"]')].find(el=>el.textContent===location));
  assert.equal(document.querySelectorAll('[role="option"][aria-selected="true"]').length,4);
  await act(async()=>document.dispatchEvent(new dom.window.KeyboardEvent('keydown',{key:'Escape',bubbles:true})));
  assert.equal(document.querySelector('[role="listbox"]'),null);
  assert.equal(trigger.textContent,'4 selected');
 };
 try{
  await act(async()=>root.render(createElement(Fields)));
  assert.equal(document.querySelectorAll('label > span')[1].textContent,'SW PD');
  await selectAll(document.querySelector('[aria-label="SW PD"]'));
  assert.deepEqual(selected,locations);
  const catalog=catalogFromFields(DEFAULT_STANDARD_FIELDS);
  const {plan}=importLegacySchedules('Test',null,{hw:{},sw:{},camera:{}},catalog,'Phone');
  globalThis.fetch=async(url,options)=>{
   if(options?.method==='POST'){saved=JSON.parse(options.body);return {ok:true,json:async()=>({ok:true,version:1})};}
   return {ok:true,json:async()=>({plan,version:0,library:{catalog,fields:DEFAULT_STANDARD_FIELDS,version:1},category:'Phone',conflicts:[]})};
  };
  await act(async()=>root.render(createElement(ProjectStatusSchedule,{ref,project:'Test',domain:'SW',editing:true,onDirty:()=>{}})));
  await selectAll(document.querySelector('tbody td[rowspan="3"] [role="combobox"]'));
  await act(async()=>ref.current.save());
  assert.deepEqual(saved.changes.lanes[0].swPd,locations);
 }finally{await act(async()=>root.unmount());Object.assign(globalThis,previous);dom.window.close();}
});
for(const domain of ['Main','SW','Camera'])test(`${domain} keeps Owner in the schedule header in read and edit modes`,()=>{
 for(const editing of [false,true]){
  const owner=createElement('div',null,'Owner',editing?createElement('input',{'aria-label':'Schedule owner',value:'Test owner',readOnly:true}):createElement('span',null,'Test owner'));
  const html=renderToStaticMarkup(createElement(ProjectStatusSchedule,{project:'Test',domain,editing,onDirty:()=>{},owner}));
  const dom=new JSDOM(html),header=dom.window.document.querySelector('header');
  assert.ok(header.querySelector('h3'));
  assert.ok(header.textContent.includes('Owner'));
  assert.equal(dom.window.document.querySelectorAll('header').length,1);
  if(editing)assert.equal(header.querySelector('input').value,'Test owner');
  else assert.ok(header.textContent.includes('Test owner'));
  assert.ok(!html.includes('Shared with Schedule Generator'));
  dom.window.close();
 }
});
test('SW PD and optional region occupy two three-row merged cells before Plan, with no lane heading',async()=>{
 const dom=new JSDOM('<div id="root"></div>',{url:'http://localhost'});
 const previous={window:globalThis.window,document:globalThis.document,fetch:globalThis.fetch,IS_REACT_ACT_ENVIRONMENT:globalThis.IS_REACT_ACT_ENVIRONMENT};
 Object.assign(globalThis,{window:dom.window,document:dom.window.document,IS_REACT_ACT_ENVIRONMENT:true});
 const catalog=catalogFromFields(DEFAULT_STANDARD_FIELDS);
 const {plan}=importLegacySchedules('Test',null,{hw:{},sw:{'Regions Config':'["ROW","NA"]'},camera:{}},catalog,'Phone');
 const lanes=plan.timelines.filter(l=>l.scheduleDomain==='SW');lanes[0].swPd=['NJ','SH'];
 lanes[0].milestones=lanes[0].milestones.slice(0,3);
 lanes[1].milestones=lanes[1].milestones.slice(1,4);
 lanes[0].milestones[0].date='2026-01-01';
 lanes[1].milestones[0].date='2026-02-02';
 lanes[1].milestones[1].scheduleExcluded=true;
 globalThis.fetch=async()=>({ok:true,json:async()=>({plan,version:0,library:{catalog,fields:DEFAULT_STANDARD_FIELDS,version:1},category:'Phone',conflicts:[]})});
 const root=createRoot(dom.window.document.getElementById('root'));
 try{
  for(const editing of [false,true]){
   await act(async()=>{root.render(createElement(ProjectStatusSchedule,{project:'Test',domain:'SW',editing,onDirty:()=>{}}));});
   assert.equal(dom.window.document.querySelectorAll('h4').length,0);
   const tables=[...dom.window.document.querySelectorAll('table')];assert.equal(tables.length,1);
   assert.equal(dom.window.document.querySelectorAll('.overflow-x-auto').length,1,'Only one horizontal scroll area');
   const table=tables[0];
   assert.equal(table.querySelectorAll('thead').length,1);
   assert.deepEqual([...table.querySelectorAll('thead th')].slice(3).map(el=>el.textContent),DEFAULT_STANDARD_FIELDS['SW Phone'].slice(0,4));
   for(const [i,body]of [...table.querySelectorAll('tbody')].entries()){
    const headers=[...table.querySelectorAll('thead th')].slice(0,3);
    assert.deepEqual(headers.map(el=>el.textContent),['SW PD','Region','Plan']);
    for(const header of headers.slice(0,2))for(const width of ['w-36','min-w-36','max-w-36'])assert.ok(header.classList.contains(width));
    assert.ok(headers[1].classList.contains('left-36'));
    assert.ok(headers[2].classList.contains('left-72'));
    const merged=[...body.querySelectorAll('td[rowspan="3"]')];assert.equal(merged.length,2);
    for(const cell of merged)for(const width of ['w-36','min-w-36','max-w-36'])assert.ok(cell.classList.contains(width));
    assert.deepEqual([...body.querySelectorAll('th')].map(el=>el.textContent),['POR','CWV','Gap']);
    assert.ok([...body.rows].every(row=>row.cells.length===(row===body.rows[0]?7:5)),'All rows align to the shared columns');
    if(editing){assert.ok(merged[0].querySelector('[role="combobox"]'));assert.ok(merged[1].querySelector('[role="combobox"]'));assert.equal(body.querySelector('[aria-label$="standard fields"]'),null);assert.equal(document.querySelectorAll('[aria-label="SW standard fields"]').length,1);}
    else {assert.equal(merged[0].textContent,i===0?'NJ+SH':'');assert.equal(merged[1].textContent,i===0?'ROW':'NA');}
    if(!editing)assert.deepEqual([...body.rows[0].cells].slice(3).map(el=>el.textContent),i===0?['2026-01-01','—','—','—']:['—','2026-02-02','—','—']);
    if(i===1)assert.equal(body.rows[0].cells[3].querySelector('button'),null,'Missing field is not editable or silently created');
   }
  }
  for(const domain of ['Main','Camera'])for(const editing of [false,true]){
   await act(async()=>{root.render(createElement(ProjectStatusSchedule,{project:'Test',domain,editing,onDirty:()=>{}}));});
   assert.equal(dom.window.document.querySelectorAll('h4').length,0,'No redundant lane label');
   assert.equal(dom.window.document.querySelector('h3').textContent,domain==='Main'?'HW Schedule':'Camera Schedule');
   assert.equal(dom.window.document.querySelectorAll('thead th').length,domain==='Main'?(editing?19:18):16,'Fields unchanged');
   if(domain==='Main')assert.equal(document.querySelector('thead th').textContent,editing?'Configuration':'Plan');
   if(editing)assert.ok(dom.window.document.querySelector(`[aria-label="${domain==='Main'?'HW':domain} standard fields"]`),'Fields remains available');
   else assert.ok(dom.window.document.querySelector('section').firstElementChild.querySelector('table'),'No empty heading strip');
  }
 }finally{await act(async()=>root.unmount());Object.assign(globalThis,previous);dom.window.close();}
});
