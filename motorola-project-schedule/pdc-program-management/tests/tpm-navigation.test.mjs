import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import {JSDOM} from 'jsdom';
import ts from 'typescript';
import {act,createElement} from 'react';

test('Function remains open on the first mouse click after hover and opens on the first touch',async()=>{
  const dom=new JSDOM('<div id="root"></div>',{url:'https://test.invalid/schedule',pretendToBeVisual:true});
  for(const key of ['window','document','HTMLElement','SVGElement','Element','Node','MouseEvent'])
    Object.defineProperty(globalThis,key,{value:dom.window[key],configurable:true});
  globalThis.requestAnimationFrame=window.requestAnimationFrame.bind(window);
  globalThis.cancelAnimationFrame=window.cancelAnimationFrame.bind(window);
  globalThis.IS_REACT_ACT_ENVIRONMENT=true;
  const original=globalThis.fetch;
  globalThis.fetch=async()=>Response.json({canAdmin:false});
  const navURL=new URL('../src/components/TopNav.tsx',import.meta.url);
  const stubs={'next/link':'export default "a"','next/navigation':'export const usePathname=()=>"/schedule"',
    '@/components/AppleSelect':'export default function RoadmapSelect(){return null}',
    '@/lib/roadmap-controls':'export const useRoadmapControls=()=>({}),ALL="",UNCATEGORIZED=""'};
  const hook=registerHooks({resolve(s,c,next){
    if(s in stubs)return next('data:text/javascript,'+encodeURIComponent(stubs[s]),c);
    if(s==='@/lib/nav')return next(new URL('../src/lib/nav.ts',import.meta.url).href,c);
    return next(s,c);
  },load(url,c,next){
    if(url===navURL.href)return {format:'module',shortCircuit:true,source:ts.transpileModule(readFileSync(navURL,'utf8'),{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.ESNext}}).outputText};
    return next(url,c);
  }});
  const {createRoot}=await import('react-dom/client');
  const root=createRoot(document.getElementById('root'));
  try{
    const {default:TopNav}=await import(navURL);
    await act(()=>root.render(createElement(TopNav)));
    const button=document.querySelector('[aria-controls="topnav-menu-function"]');
    const enter=type=>button.dispatchEvent(Object.assign(new MouseEvent('pointerover',{bubbles:true}),{pointerType:type}));
    const expanded=()=>button.getAttribute('aria-expanded');
    await act(()=>enter('mouse'));assert.equal(expanded(),'true');
    await act(()=>button.click());assert.equal(expanded(),'true');
    assert.equal(document.querySelector('#topnav-menu-function a').pathname,'/function/tpm');
    await act(()=>button.click());assert.equal(expanded(),'false');
    await act(()=>enter('touch'));assert.equal(expanded(),'false');
    await act(()=>button.click());assert.equal(expanded(),'true');
    await act(()=>document.dispatchEvent(new window.KeyboardEvent('keydown',{key:'Escape'})));
    assert.equal(expanded(),'false');
  }finally{
    await act(()=>root.unmount());hook.deregister();globalThis.fetch=original;dom.window.close();
  }
});
