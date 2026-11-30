import assert from 'node:assert/strict';
import {test,after} from 'node:test';
import {registerHooks} from 'node:module';
import {JSDOM} from 'jsdom';
import {Editor} from '@tiptap/core';
import {issueFormatValue,issuePlainText,readIssueDocument,statusBulletDocument} from '../src/lib/issue-rich-text.ts';

const dom=new JSDOM('<!doctype html><html><body></body></html>',{url:'https://test.invalid',pretendToBeVisual:true});
for(const name of ['window','document','navigator','HTMLElement','Node','DOMParser','MutationObserver','KeyboardEvent'])Object.defineProperty(globalThis,name,{value:dom.window[name],configurable:true});
globalThis.getComputedStyle=dom.window.getComputedStyle.bind(dom.window);
globalThis.requestAnimationFrame=dom.window.requestAnimationFrame.bind(dom.window);globalThis.cancelAnimationFrame=dom.window.cancelAnimationFrame.bind(dom.window);
const hook=registerHooks({resolve(s,c,next){return next(s==='./issue-rich-text'&&c.parentURL?.endsWith('/issue-editor-extensions.ts')?s+'.ts':s,c);}});
const {issueEditorExtensions}=await import('../src/lib/issue-editor-extensions.ts');hook.deregister();
const editors=[];
function create(doc){const element=document.createElement('div');document.body.append(element);const editor=new Editor({element,extensions:issueEditorExtensions,content:statusBulletDocument(doc),editorProps:{handleScrollToSelection:()=>true}});editors.push(editor);return editor;}
after(()=>{editors.forEach(editor=>editor.destroy());dom.window.close();});
const textAt=(editor,str)=>{let at;editor.state.doc.descendants((node,pos)=>{if(node.isText && node.text.includes(str)) at=pos+node.text.indexOf(str);});return at;};
const mark=(run,type)=>run.marks?.find(m=>m.type===type);
const rows=editor=>[...editor.view.dom.querySelectorAll('li>p')].map(p=>p.textContent);
const reopen=editor=>{const doc=editor.getJSON();const second=create(readIssueDocument(issuePlainText(doc),issueFormatValue(doc)));assert.deepEqual(second.getJSON(),doc);return second;};
const paste=(editor,html,plain)=>{const e=new dom.window.Event('paste',{bubbles:true,cancelable:true});Object.defineProperty(e,'clipboardData',{value:{types:html?['text/html','text/plain']:['text/plain'],getData:t=>t==='text/html'?html:plain}});editor.view.dom.dispatchEvent(e);};

test('every new box starts as one bullet; Enter, deleting everything, and typing again never leave plain paragraphs',()=>{
 const e=create(readIssueDocument('',''));assert.deepEqual(rows(e),['']);
 e.commands.insertContent('First');e.commands.keyboardShortcut('Enter');e.commands.insertContent('Second');
 assert.deepEqual(rows(e),['First','Second']);
 e.commands.selectAll();e.commands.deleteSelection();assert.deepEqual(rows(e),['']);
 e.commands.insertContent('New');e.commands.keyboardShortcut('Shift-Enter');e.commands.insertContent('More');
 assert.deepEqual(rows(reopen(e)),['New','More']);
 assert.equal(e.commands.toggleOrderedList,undefined);assert.equal(e.commands.setFontSize,undefined);
});

test('Tab and Shift-Tab nest and lift bullets, never allowing a fourth level',()=>{
 const e=create(readIssueDocument('One\nTwo\nThree\nFour',''));
 for(const [name,count] of [['Two',1],['Three',2],['Four',3]]){
  e.commands.setTextSelection(textAt(e,name));for(let i=0;i<count;i++) e.commands.keyboardShortcut('Tab');
 }
 assert.deepEqual(rows(e),['One','Two','Three','Four']);
 assert.equal(e.view.dom.querySelectorAll('ul ul ul > li').length,2);
 assert.equal(e.view.dom.querySelector('ul ul ul ul'),null);
 e.commands.keyboardShortcut('Shift-Tab');
 assert.equal(e.view.dom.querySelectorAll('ul ul ul > li').length,1);reopen(e);
});

const key=(editor,name)=>editor.view.dom.dispatchEvent(new dom.window.KeyboardEvent('keydown',{key:name,bubbles:true,cancelable:true}));
test('Backspace removes an empty bullet after Enter and puts the caret at the end of the preceding text',()=>{
 const e=create(readIssueDocument('HW update\nSW: SR5 1/8',''));
 const end=textAt(e,'SW: SR5 1/8')+'SW: SR5 1/8'.length;e.commands.setTextSelection(end);
 key(e,'Enter');assert.deepEqual(rows(e),['HW update','SW: SR5 1/8','']);
 key(e,'Backspace');assert.deepEqual(rows(e),['HW update','SW: SR5 1/8']);
 assert.equal(e.state.selection.from,end);e.commands.insertContent('!');assert.equal(rows(reopen(e)).at(-1),'SW: SR5 1/8!');
});
test('consecutive empty bullets delete one at a time, and a sole empty nested bullet returns to its parent',()=>{
 const e=create(readIssueDocument('Parent\n\n',''));e.commands.focus('end');
 key(e,'Backspace');assert.deepEqual(rows(e),['Parent','']);
 key(e,'Backspace');assert.deepEqual(rows(e),['Parent']);
 key(e,'Enter');key(e,'Tab');assert.ok(e.view.dom.querySelector('ul ul'));
 key(e,'Backspace');assert.deepEqual(rows(e),['Parent']);assert.equal(e.view.dom.querySelector('ul ul'),null);
 assert.equal(e.state.selection.from,textAt(e,'Parent')+6);
});

test('local marks, links and undo still work on selected text and newly typed text',()=>{
 const e=create(readIssueDocument('Alpha Beta','')),at=textAt(e,'Beta');
 e.chain().setTextSelection({from:at,to:at+4}).setColor('#DC2626').toggleBold().setLink({href:'https://example.test'}).run();
 const [a,b]=e.getJSON().content[0].content[0].content[0].content;
 assert.equal(a.text,'Alpha ');assert.equal(a.marks,undefined);assert.ok(mark(b,'bold'));
 assert.equal(mark(b,'textStyle').attrs.color,'#DC2626');assert.equal(mark(b,'link').attrs.href,'https://example.test');
 e.commands.undo();assert.equal(e.view.dom.querySelector('a'),null);e.commands.redo();assert.ok(e.view.dom.querySelector('a'));reopen(e);
});

test('pasted numbered lists, hard breaks, oversized text and 4-deep lists keep text and marks within the allowed outline',()=>{
 const e=create(readIssueDocument('',''));
 paste(e,'<h2><strong><span style="color:#DC2626;font-size:36pt">Decision</span></strong></h2><ol><li>First<br>Next<ul><li>Two<ul><li>Three<ul><li>Four</li></ul></li></ul></li></ul></li></ol>','');
 assert.deepEqual(rows(e),['Decision','First','Next','Two','Three','Four']);
 assert.match(e.view.dom.querySelector('strong').textContent,/Decision/);assert.ok(e.view.dom.querySelector('[style*="color"]'));
 assert.equal(e.view.dom.querySelector('ol,h2,[style*="font-size"],ul ul ul ul'),null);
 e.commands.insertContent('!');assert.equal(rows(e).at(-1),'Four!');reopen(e);
});
test('multiline plain-text paste keeps one bullet per line',()=>{
 const e=create(readIssueDocument('',''));paste(e,'','One\nTwo\nThree');assert.deepEqual(rows(reopen(e)),['One','Two','Three']);
});
