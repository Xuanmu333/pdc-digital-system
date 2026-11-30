import assert from 'node:assert/strict';
import {test,after} from 'node:test';
import {registerHooks} from 'node:module';
import {existsSync,readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import ts from 'typescript';
import {JSDOM} from 'jsdom';
import {act,createElement} from 'react';

const dom=new JSDOM('<!doctype html><html><body></body></html>',{pretendToBeVisual:true});
for(const name of ['window','document','navigator','HTMLElement','Node','Event','KeyboardEvent'])Object.defineProperty(globalThis,name,{value:dom.window[name],configurable:true});
globalThis.requestAnimationFrame=dom.window.requestAnimationFrame.bind(dom.window);globalThis.cancelAnimationFrame=dom.window.cancelAnimationFrame.bind(dom.window);globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const src=new URL('../src/',import.meta.url),hook=registerHooks({resolve(s,c,next){
 if(s.startsWith('@/')||s.startsWith('.')&&c.parentURL?.startsWith(src.href)){
  const path=s.startsWith('@/')?new URL(s.slice(2),src):new URL(s,c.parentURL);
  for(const ext of ['','.tsx','.ts'])if(existsSync(fileURLToPath(path)+ext))return next(path.href+ext,c);
 }return next(s,c);
},load(url,c,next){
 if(url.startsWith(src.href)&&url.endsWith('.tsx'))return {format:'module',shortCircuit:true,source:ts.transpileModule(readFileSync(new URL(url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX}}).outputText};
 return next(url,c);
}});
const {default:Picker}=await import('../src/components/AppleDatePicker.tsx');
const {statusWeekStart,statusWeekNumber}=await import('../src/lib/status-week.ts');hook.deregister();
const {createRoot}=await import('react-dom/client');after(()=>dom.window.close());
test('save-week calendar stays inline inside a transformed modal; last-row selection returns the right Monday',async()=>{
 const host=document.createElement('section');host.setAttribute('aria-modal','true');host.style.transform='scale(0.98)';host.style.backdropFilter='blur(24px)';document.body.append(host);
 const root=createRoot(host),changes=[];let escaped=false;const parentEscape=()=>{escaped=true;};
 try{
  await act(async()=>root.render(createElement(Picker,{inlineCalendar:true,ariaLabel:'Choose save week',value:'2026-10-26',max:'2026-11-01',onChange:date=>changes.push(statusWeekStart(date))})));
  const trigger=host.querySelector('.apple-date-trigger');await act(async()=>trigger.click());
  const calendar=host.querySelector('.apple-calendar-inline');assert.ok(calendar);assert.ok(trigger.parentElement.contains(calendar));assert.equal(host.querySelector('[data-apple-popover]'),null);assert.equal(calendar.style.top,'');assert.equal(calendar.style.left,'');
  assert.equal(calendar.querySelectorAll('button[role="gridcell"]').length,31);
  const lastDay=calendar.querySelector('[aria-label="2026-10-31"]');assert.ok(lastDay);assert.equal(lastDay.disabled,false);
  await act(async()=>lastDay.click());assert.deepEqual(changes,['2026-10-26']);assert.equal(statusWeekNumber(changes[0]),'W44');assert.equal(host.querySelector('.apple-calendar-inline'),null);assert.equal(document.activeElement,trigger);
  await act(async()=>trigger.click());document.addEventListener('keydown',parentEscape);
  await act(async()=>host.querySelector('[aria-label="2026-10-26"]').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})));
  assert.equal(escaped,false);assert.equal(host.querySelector('.apple-calendar-inline'),null);assert.equal(document.activeElement,trigger);
  await act(async()=>trigger.click());await act(async()=>host.querySelector('[aria-label="Next month"]').click());assert.equal(host.querySelector('[aria-label="2026-11-02"]').disabled,true);
 }finally{document.removeEventListener('keydown',parentEscape);await act(async()=>root.unmount());host.remove();}
});
test('all three Status pages use inline week selection and a viewport-bounded scrollable save dialog',()=>{
 const source=readFileSync(new URL('../src/app/schedule/page.tsx',import.meta.url),'utf8');
 assert.match(source,/<AppleDatePicker inlineCalendar ariaLabel="Choose save week"/);
 assert.match(source,/max-h-\[calc\(100dvh-32px\)\].*overflow-y-auto overscroll-contain/);
});
