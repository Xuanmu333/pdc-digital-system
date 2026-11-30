import {test} from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {act,createElement} from 'react';
import {JSDOM} from 'jsdom';

const hook=registerHooks({resolve(s,c,next){return next(s==='@/lib/read-cache'?new URL('../src/lib/read-cache.ts',import.meta.url).href:s,c);}});
const {useClassificationOrder,invalidateClassificationOrder}=await import('../src/lib/use-classification-order.ts');hook.deregister();
test('different project filters share one catalog read, preserve placeholders and use saved order for their subset',async()=>{
 const dom=new JSDOM('<main></main>');globalThis.window=dom.window;globalThis.document=dom.window.document;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const {createRoot}=await import('react-dom/client');
 let calls=0,names=['Tag','Watch/Band','Glasses','Earbuds'];
 globalThis.fetch=async()=>{calls++;return Response.json({family:names,team:['ODM','Inhouse']});};
 function Filter({kind,values}){return useClassificationOrder(values.map(value=>({value})),kind).map(r=>r.value).join('|');}
 const render=(root)=>act(async()=>root.render(createElement('section',{},createElement('p',{},createElement(Filter,{kind:'family',values:['All','Earbuds','Tag','Uncategorized']})),createElement('p',{},createElement(Filter,{kind:'team',values:['Inhouse','ODM']})))));
 const node=document.querySelector('main');let root=createRoot(node);
 try{
   await render(root);assert.deepEqual([...node.querySelectorAll('p')].map(p=>p.textContent),['All|Tag|Earbuds|Uncategorized','ODM|Inhouse']);assert.equal(calls,1);
   await act(async()=>root.unmount());invalidateClassificationOrder();names=['Earbuds','Glasses','Tag','Watch/Band'];root=createRoot(node);await render(root);
   assert.equal(node.firstChild.firstChild.textContent,'All|Earbuds|Tag|Uncategorized');assert.equal(calls,2);
 }finally{await act(async()=>root.unmount());dom.window.close();}
});
