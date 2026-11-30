import assert from 'node:assert/strict';
import {test,after} from 'node:test';
import {registerHooks} from 'node:module';
import {existsSync,readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import ts from 'typescript';
import {JSDOM} from 'jsdom';
import {act,createElement} from 'react';

const dom=new JSDOM('<!doctype html><html><body></body></html>',{url:'https://test.invalid',pretendToBeVisual:true});
for(const name of ['window','document','navigator','Element','HTMLElement','HTMLInputElement','HTMLTextAreaElement','SVGElement','Node','Event','MouseEvent','KeyboardEvent','DOMException'])Object.defineProperty(globalThis,name,{value:dom.window[name],configurable:true});
globalThis.requestAnimationFrame=dom.window.requestAnimationFrame.bind(dom.window);globalThis.cancelAnimationFrame=dom.window.cancelAnimationFrame.bind(dom.window);globalThis.IS_REACT_ACT_ENVIRONMENT=true;
globalThis.ResizeObserver=class{observe(){}disconnect(){}};
HTMLElement.prototype.scrollIntoView=()=>{};
window.matchMedia=()=>({matches:true,addListener(){},removeListener(){},addEventListener(){},removeEventListener(){}});
const source=new URL('../src/',import.meta.url);
const hook=registerHooks({resolve(s,c,next){if(s.startsWith('@/')||s.startsWith('.')&&c.parentURL?.startsWith(source.href)){const file=s.startsWith('@/')?new URL(s.slice(2),source):new URL(s,c.parentURL);for(const ext of['','.tsx','.ts'])if(existsSync(fileURLToPath(file)+ext))return next(file.href+ext,c);}return next(s,c);},load(url,c,next){if(url.startsWith(source.href)&&url.endsWith('.tsx'))return{format:'module',shortCircuit:true,source:ts.transpileModule(readFileSync(new URL(url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX}}).outputText};return next(url,c);}});
const{default:Workspace}=await import('../src/components/FunctionDataWorkspace.tsx');hook.deregister();
const{createRoot}=await import('react-dom/client');
after(()=>dom.window.close());
const click=async el=>{assert.ok(el);await act(async()=>{el.focus();el.click();});};
const type=async(el,value)=>act(async()=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,value);el.dispatchEvent(new Event('input',{bubbles:true}));});

test('NFC Edit shows numeric fields for the chosen shape, validates saves, and Cancel restores values',async()=>{
 const previousFetch=globalThis.fetch,container=document.createElement('div');document.body.append(container);const root=createRoot(container);const writes=[];
 const headers=['Project','NFC Shape','NFC Diameter (mm)','NFC Length (mm)','NFC Width (mm)','NFC Area (mm²)'];
 globalThis.fetch=async(url,options={})=>{
  if(options.method==='PATCH'){writes.push(JSON.parse(options.body));return Response.json({ok:true});}
  if(String(url).startsWith('/api/projects?'))return Response.json({projects:['NewProject']});
  return Response.json({sheet:'Phone',headers,rows:[['Dimensions','Rectangle','','25','33',''],['Circle','Circle','55','','',''],['Area','Irregular','','','','750'],['C shape','C-shaped','','30','40','']],hasHeaderRow:true,permissions:{canEdit:true}});
 };
 const button=name=>[...container.querySelectorAll('button')].find(el=>el.textContent===name);
 const input=(row,field)=>container.querySelector('[aria-label="NFC '+field+' row '+row+'"]');
 const shape=row=>container.querySelector('[aria-label="NFC shape row '+row+'"]');
 const choose=async(row,label)=>{await click(shape(row));await click([...document.querySelectorAll('[role="option"]')].find(el=>el.textContent===label));};
 try{
  await act(async()=>root.render(createElement(Workspace,{moduleLabel:'ANT',dataSource:'ant',categories:[{id:'phone',label:'Phone'}]})));
  await click(button('Edit'));assert.ok(container.textContent.includes('NFC entry rules'));
  assert.equal(input(1,'length').value,'25');assert.equal(input(1,'width').value,'33');assert.equal(input(1,'diameter'),null);assert.ok(shape(1).textContent.includes('Rectangle'));
  assert.equal(input(2,'diameter').value,'55');assert.equal(input(2,'length'),null);assert.equal(input(3,'area').value,'750');assert.equal(input(3,'width'),null);assert.equal(input(4,'length').value,'30');
  assert.ok(shape(2).textContent.includes('Circle'));assert.ok(shape(3).textContent.includes('Irregular'));
  await click(shape(1));
  assert.deepEqual([...document.querySelectorAll('[role="option"]')].map(el=>el.textContent),['Choose shape','Circle · 圆形','Rectangle · 长方形','Irregular · 不规则外形','C-shaped · C 型']);
  await act(async()=>document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})));
  assert.equal(shape(1).getAttribute('aria-expanded'),'false');
  await type(input(1,'length'),'');assert.equal(input(1,'length').value,'','Editing must allow an empty draft');
  await type(input(1,'length'),'25*33');await click(button('Save'));assert.equal(writes.length,0);assert.ok(container.textContent.includes('positive number only'));
  await type(input(1,'length'),'30');await choose(1,'C-shaped · C 型');assert.equal(input(1,'length').value,'30');assert.equal(input(1,'width').value,'33');
  await click(button('Save'));assert.equal(writes.length,1);
  assert.equal(writes[0].columnLayout,undefined);assert.deepEqual(writes[0].expectedHeaders,headers);
  assert.deepEqual(writes[0].cells,[{row:0,column:1,value:'C-shaped'},{row:0,column:3,value:'30'}]);
  await click(button('Edit'));await choose(1,'Circle · 圆形');assert.equal(input(1,'length'),null);assert.equal(input(1,'diameter').value,'');
  await type(input(1,'diameter'),'60');await click(button('Cancel'));await click(button('Edit'));assert.equal(input(1,'length').value,'30');assert.equal(writes.length,1);
  await click(button('Add'));
  const newShape=document.querySelector('[aria-label="New NFC shape"]');
  assert.ok(newShape);assert.equal(document.querySelector('[aria-label="New NFC area"]'),null);
  await click(newShape);await click([...document.querySelectorAll('[role="option"]')].find(el=>el.textContent==='Irregular · 不规则外形'));
  const newArea=document.querySelector('[aria-label="New NFC area"]');assert.ok(newArea);assert.equal(document.querySelector('[aria-label="New NFC length"]'),null);
  await type(newArea,'750mm²');assert.ok(container.textContent.includes('positive number only'));assert.equal(button('Add row').disabled,true);
  await type(newArea,'750');assert.ok(!container.textContent.includes('positive number only'));
 }finally{await act(async()=>root.unmount());container.remove();globalThis.fetch=previousFetch;}
});

