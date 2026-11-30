import assert from 'node:assert/strict';
import {test} from 'node:test';
import {registerHooks} from 'node:module';
import {existsSync,readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import ts from 'typescript';
import {JSDOM} from 'jsdom';
import {act,createElement,useState} from 'react';
const dom=new JSDOM('<main></main>',{url:'https://test.invalid',pretendToBeVisual:true});
for(const k of ['window','document','navigator','Node','HTMLElement','Element','SVGElement','Event'])Object.defineProperty(globalThis,k,{value:dom.window[k],configurable:true});
globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.requestAnimationFrame=window.requestAnimationFrame.bind(window);globalThis.cancelAnimationFrame=window.cancelAnimationFrame.bind(window);
window.matchMedia=()=>({matches:true,addListener(){},removeListener(){},addEventListener(){},removeEventListener(){}});
const src=new URL('../src/',import.meta.url);
const hook=registerHooks({resolve(s,c,n){
 if(s==='next/script')return {url:'mock:script',shortCircuit:true};if(s==='react'&&c.parentURL==='mock:script')return n(s,{...c,parentURL:import.meta.url});
 if(s.startsWith('@/')||s.startsWith('.')&&c.parentURL?.startsWith(src.href)){const f=s.startsWith('@/')?new URL(s.slice(2),src):new URL(s,c.parentURL);for(const ext of['','.tsx','.ts'])if(existsSync(fileURLToPath(f)+ext))return n(f.href+ext,c);}return n(s,c);
},load(u,c,n){if(u==='mock:script')return {format:'module',shortCircuit:true,source:'import {useEffect} from "react";export default function Script({onReady}){useEffect(onReady,[]);return null;}'};
 if(u.startsWith(src.href)&&u.endsWith('.tsx'))return {format:'module',shortCircuit:true,source:ts.transpileModule(readFileSync(new URL(u),'utf8'),{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText};return n(u,c);}});
const {default:Project}=await import('../src/components/ProjectAltDvt.tsx');hook.deregister();
const {createRoot}=await import('react-dom/client');
test('Generate in Add test case; import preview, cancel, apply and explicit save',async()=>{
 let db={version:'v1',projectType:'Phone',tests:[{id:'template-2',source:'standard',category:'HW',standard:'ALT',name:'ALT2019',productType:'Phone'}],
  stages:['PVT'],suppliers:{PVT:1},selected:['template-2'],results:{}};
 let created,posts=0,originalFetch=globalThis.fetch;
 globalThis.fetch=async(url,options={})=>{
  if(url==='/api/alt-dvt/template-access')return Response.json({clientId:'test',email:'user@example.invalid'});
  if(String(url).startsWith('https://sheets.googleapis.com/')){created=JSON.parse(options.body);return Response.json({spreadsheetId:'fixture'});}
  if(String(url).startsWith('/api/alt-dvt')){if(options.method==='POST'){posts++;db=JSON.parse(options.body).draft;}return Response.json(db);}
  throw Error('Unexpected URL');
 };
 window.google={accounts:{oauth2:{initTokenClient:o=>({requestAccessToken:()=>o.callback({access_token:'test-only'})})}}};
 const root=createRoot(document.querySelector('main')),button=t=>[...document.querySelectorAll('button')].find(x=>x.textContent===t);
 const click=async t=>{assert.ok(button(t),t);await act(async()=>button(t).click());};
 function App(){const [editing,set]=useState(false);return createElement(Project,{project:'Demo',canEdit:true,editing,onEdit:set});}
 try{
  await act(async()=>root.render(createElement(App)));assert.equal(button('Import CSV'),undefined);
  await click('Edit');assert.equal(button('Edit standard library'),undefined);await click('Add test case');await click('Generate Google Sheet');
  assert.equal(document.querySelector('a[target="_blank"]').href,'https://docs.google.com/spreadsheets/d/fixture/edit');assert.equal(posts,0);
  const rows=created.sheets[0].data[0].rowData.map(r=>r.values.map(c=>c.userEnteredValue?.stringValue??(c.userEnteredValue?.boolValue?'TRUE':'')));
  rows[1][rows[0].indexOf('PVT · 1st')]='0';
  const csv=rows.map(r=>r.map(s=>'"'+s.replaceAll('"','""')+'"').join(',')).join('\r\n');
  async function importFile(){await click('Import CSV');const el=document.querySelector('input[type=file]');Object.defineProperty(el,'files',{value:[{size:csv.length,text:async()=>csv}]});await act(async()=>el.dispatchEvent(new Event('change',{bubbles:true})));assert.match(document.body.textContent,/1 results updated/);}
  await importFile();await act(async()=>document.querySelector('[aria-label="Close CSV import"]').click());assert.equal(posts,0);
  await importFile();await click('Apply to draft');assert.equal(document.querySelector('input[type=number]').value,'0');assert.equal(posts,0);
  await click('Cancel');await click('Edit');assert.equal(document.querySelector('input[type=number]').value,'');
  await importFile();await click('Apply to draft');await click('Save');assert.equal(posts,1);assert.equal(db.results['["template-2","PVT",1]'],0);
  db={...db,canEditLibrary:true};
  await act(async()=>root.render(createElement(Project,{project:'Owner fixture',canEdit:true,editing:true,onEdit:()=>{}})));
  await click('Edit standard library');assert.ok(button('Add standard case'));
 }finally{await act(async()=>root.unmount());globalThis.fetch=originalFetch;dom.window.close();}
});
