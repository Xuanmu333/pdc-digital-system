import assert from 'node:assert/strict';
import {test,after} from 'node:test';
import {registerHooks} from 'node:module';
import {existsSync,readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import ts from 'typescript';
import {JSDOM} from 'jsdom';
import {act,createElement,useState} from 'react';
import {Reorder} from 'framer-motion';
import {readIssueDocument} from '../src/lib/issue-rich-text.ts';

const dom=new JSDOM('<!doctype html><html><body></body></html>',{url:'https://test.invalid',pretendToBeVisual:true});
for(const name of ['window','document','navigator','HTMLElement','HTMLInputElement','Node','Text','DOMParser','MutationObserver','Event','MouseEvent'])Object.defineProperty(globalThis,name,{value:dom.window[name],configurable:true});
globalThis.getComputedStyle=dom.window.getComputedStyle.bind(dom.window);globalThis.requestAnimationFrame=dom.window.requestAnimationFrame.bind(dom.window);globalThis.cancelAnimationFrame=dom.window.cancelAnimationFrame.bind(dom.window);globalThis.IS_REACT_ACT_ENVIRONMENT=true;
dom.window.Range.prototype.getClientRects=()=>[];
dom.window.Range.prototype.getBoundingClientRect=()=>({left:0,right:0,top:0,bottom:0,width:0,height:0});
const {createRoot}=await import('react-dom/client');
const {flushSync}=await import('react-dom');
const sourceRoot=new URL('../src/',import.meta.url);
const hook=registerHooks({resolve(s,c,next){
 if(s.startsWith('@/')){const file=new URL(s.slice(2),sourceRoot);return next(file.href+(existsSync(fileURLToPath(file)+'.tsx')?'.tsx':'.ts'),c);}
 if(s==='./issue-rich-text'&&c.parentURL?.endsWith('/issue-editor-extensions.ts'))return next(s+'.ts',c);
 return next(s,c);
},load(url,context,next){
 if(url.startsWith(sourceRoot.href)&&url.endsWith('.css'))return {format:'module',shortCircuit:true,source:'export {};'};
 if(url.startsWith(sourceRoot.href)&&url.endsWith('.tsx'))return {format:'module',shortCircuit:true,source:ts.transpileModule(readFileSync(new URL(url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX}}).outputText};
 return next(url,context);
}});
const {default:IssueEditor,IssueDocumentView}=await import('../src/components/IssueEditor.tsx');hook.deregister();
after(()=>dom.window.close());
async function click(element){assert.ok(element);await act(async()=>{element.dispatchEvent(new MouseEvent('mousedown',{bubbles:true,cancelable:true}));element.click();});}

test('placeholder appears only for a truly empty editor, even when the empty flag is stale',()=>{
 const selector='.issue-editor-body[data-empty=true]:has(.tiptap > ul:only-child > li:only-child > p:only-child > br:only-child)';
 assert.ok(readFileSync(new URL('../src/components/IssueEditor.css',import.meta.url),'utf8').includes(`${selector}::before`));
 const body=document.createElement('div');body.className='issue-editor-body';body.dataset.empty='true';document.body.append(body);
 body.innerHTML='<div class="tiptap"><ul><li><p><br></p></li></ul></div>';assert.equal(body.matches(selector),true);
 body.innerHTML='<div class="tiptap"><ol><li><p>1. Milestone</p></li></ol></div>';assert.equal(body.matches(selector),false);
 body.innerHTML='<div class="tiptap"><p>Existing summary</p></div>';assert.equal(body.matches(selector),false);
 body.remove();
});

test('toolbar keeps the selected word through bold, color and link controls; read-only output stays bulleted without size overrides',async()=>{
 const container=document.createElement('div');document.body.append(container);const root=createRoot(container),saved={};let finish;
 function Host(){const [fields,setFields]=useState({Schedule:'Alpha Beta','Schedule Format':''}),[editing,setEditing]=useState(true);finish=()=>setEditing(false);return createElement(IssueEditor,{field:'Schedule',sheet:'HW Issues',project:'Project',value:fields.Schedule,formatValue:fields['Schedule Format'],canEdit:editing,onSave:(_sheet,_project,field,value)=>{saved[field]=value;setFields(previous=>({...previous,[field]:value}));}});}
 await act(async()=>root.render(createElement(Host)));
 const editor=container.querySelector('[contenteditable=true]');assert.ok(editor);
 await act(async()=>{
  editor.focus();const text=editor.querySelector('p').firstChild,range=document.createRange();range.setStart(text,6);range.setEnd(text,10);window.getSelection().removeAllRanges();window.getSelection().addRange(range);document.dispatchEvent(new Event('selectionchange'));await new Promise(resolve=>setTimeout(resolve,40));
 });
 await click(container.querySelector('[aria-label=Bold]'));
 assert.equal(editor.querySelector('strong')?.textContent,'Beta');
 await click(container.querySelector('[aria-label="Text color"]'));
 await click(document.querySelector('[aria-label="Use text color #DC2626"]'));
 assert.equal(container.querySelector('[aria-label="Font size"], [aria-label="Numbered list"]'),null);
 await click(container.querySelector('button[aria-label="Insert link"]'));
 const url=document.querySelector('input[inputmode=url]');
 await act(async()=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(url,'example.test');url.dispatchEvent(new Event('input',{bubbles:true}));});
 await act(async()=>url.closest('form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})));
 const doc=readIssueDocument(saved.Schedule,saved['Schedule Format']),[alpha,beta]=doc.content[0].content[0].content[0].content;
 assert.equal(alpha.text,'Alpha ');assert.equal(alpha.marks,undefined);assert.equal(beta.text,'Beta');assert.ok(beta.marks.some(mark=>mark.type==='bold'));assert.deepEqual(beta.marks.find(mark=>mark.type==='textStyle').attrs,{color:'#DC2626'});
 assert.equal(beta.marks.find(mark=>mark.type==='link').attrs.href,'https://example.test');
 await act(async()=>finish());assert.equal(container.querySelector('[contenteditable=true]'),null);assert.equal(container.querySelector('li strong')?.textContent,'Beta');
 const styled=container.querySelector('li strong span[style]');assert.equal(styled.style.fontSize,'');assert.equal(styled.style.color,'rgb(220, 38, 38)');
 await act(async()=>root.unmount());container.remove();
});
test('read-only output renders lists and escapes HTML while rejecting executable links',async()=>{
 const container=document.createElement('div');document.body.append(container);const root=createRoot(container);
 const doc=readIssueDocument('<img src=x onerror=alert(1)>\nNext','');
 doc.content[0].content[0].marks=[{type:'link',attrs:{href:'javascript:alert(1)'}}];
 doc.content[1]={type:'orderedList',attrs:{start:3},content:[{type:'listItem',content:[{type:'paragraph',content:[{type:'text',text:'Next'}]}]}]};
 await act(async()=>root.render(createElement(IssueDocumentView,{doc})));
 assert.equal(container.querySelector('img'),null);assert.equal(container.querySelector('a'),null);assert.equal(container.querySelector('ol').start,3);assert.equal(container.querySelector('li').textContent,'Next');assert.ok(container.textContent.includes('<img src=x onerror=alert(1)>'));
 await act(async()=>root.unmount());container.remove();
});
test('separate parent echoes cannot overwrite formatting while the editor is active',async()=>{
 const container=document.createElement('div');document.body.append(container);const root=createRoot(container);
 function Host(){const [fields,setFields]=useState({Schedule:'Alpha Beta','Schedule Format':''});return createElement(IssueEditor,{field:'Schedule',sheet:'HW Issues',project:'Project',value:fields.Schedule,formatValue:fields['Schedule Format'],canEdit:true,onSave:(_sheet,_project,field,value)=>flushSync(()=>setFields(previous=>({...previous,[field]:value})))});}
 await act(async()=>root.render(createElement(Host)));
 const editor=container.querySelector('[contenteditable=true]');
 await act(async()=>{editor.focus();const text=editor.querySelector('p').firstChild,range=document.createRange();range.setStart(text,6);range.setEnd(text,10);window.getSelection().removeAllRanges();window.getSelection().addRange(range);document.dispatchEvent(new Event('selectionchange'));await new Promise(resolve=>setTimeout(resolve,40));});
 await click(container.querySelector('[aria-label=Bold]'));
 assert.equal(editor.querySelector('strong')?.textContent,'Beta');
 await act(async()=>root.unmount());container.remove();
});
test('block title can be renamed in edit mode and is shown read-only after saving',async()=>{
 const container=document.createElement('div');document.body.append(container);const root=createRoot(container);let finish;
 function Host(){const [title,setTitle]=useState('Production Blocker Issues'),[editing,setEditing]=useState(true);finish=()=>setEditing(false);return createElement(IssueEditor,{field:'Production Blocker Issues',sheet:'Camera Issues',project:'Project',value:'Status',formatValue:'',title,canEdit:editing,onTitleChange:setTitle,onDelete:()=>{},onSave:()=>{}});}
 await act(async()=>root.render(createElement(Host)));
 const input=container.querySelector('[aria-label="Text block title"]');assert.equal(input.value,'Production Blocker Issues');
 await act(async()=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'Factory blockers');input.dispatchEvent(new Event('input',{bubbles:true}));});
 assert.equal(input.value,'Factory blockers');
 await act(async()=>finish());assert.equal(container.querySelector('.issue-readonly h3').textContent,'Factory blockers');
 await act(async()=>root.unmount());container.remove();
});

test('text block exposes reorder keyboard control and recoverable delete action',async()=>{
 const container=document.createElement('div');document.body.append(container);const root=createRoot(container);let moved=0,deleted=0;
 await act(async()=>root.render(createElement(Reorder.Group,{as:'div',axis:'y',values:['default:Schedule'],onReorder:()=>{}},createElement(IssueEditor,{field:'Schedule',sheet:'HW Issues',project:'Project',value:'Status',formatValue:'',canEdit:true,reorderId:'default:Schedule',onMove:offset=>{moved+=offset;},onDelete:()=>{deleted++;},onSave:()=>{}}))));
 const handle=container.querySelector('[aria-label="Reorder Schedule; drag or use arrow keys"]');
 await act(async()=>handle.dispatchEvent(new window.KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true,cancelable:true})));
 assert.equal(moved,1);
 await click(container.querySelector('[aria-label="Delete Schedule text block"]'));
 assert.equal(deleted,1);
 await act(async()=>root.unmount());container.remove();
});
