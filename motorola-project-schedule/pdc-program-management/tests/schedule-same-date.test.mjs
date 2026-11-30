import assert from 'node:assert/strict';
import {test} from 'node:test';
import {registerHooks} from 'node:module';
import {existsSync,readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import ts from 'typescript';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {readPlan,serializePlan} from '../src/lib/schedule-generator-model.ts';
import {sameDateMilestones} from '../src/lib/schedule-generator-display.ts';

const root=new URL('../src/',import.meta.url);
const hook=registerHooks({resolve(s,c,next){
 if(s.startsWith('@/')){const file=new URL(s.slice(2),root);return next(file.href+(existsSync(fileURLToPath(file)+'.tsx')?'.tsx':'.ts'),c);}
 if(s.startsWith('.')&&c.parentURL?.startsWith(root.href)&&existsSync(fileURLToPath(new URL(s+'.ts',c.parentURL))))return next(s+'.ts',c);
 return next(s,c);
},load(url,context,next){
 if(url.startsWith(root.href)&&url.endsWith('.tsx'))return {format:'module',shortCircuit:true,source:ts.transpileModule(readFileSync(new URL(url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX}}).outputText};
 return next(url,context);
}});
const {default:Chart}=await import('../src/components/ScheduleGeneratorChart.tsx');
const {default:Details}=await import('../src/components/ScheduleMilestoneDetails.tsx');
const {templateDraft}=await import('../src/lib/schedule-templates.ts');hook.deregister();
const fixture=()=>readPlan({settings:{},holidays:[],generator:{version:1,connections:[{id:'por-tr',source:'por',target:'tr',offset:0},{id:'tr-evt',source:'tr',target:'evt',offset:42}]},timelines:[{id:'main',name:'Main',isMain:true,milestones:[{id:'por',name:'POR',date:'2027-02-15'},{id:'tr',name:'TR',date:'2027-02-15'},{id:'evt',name:'EVT',date:'2027-03-29'}]}]});
const noop=()=>{};
function markup(plan,selected=null,readOnly=false,options={}){return renderToStaticMarkup(createElement(Chart,{plan,selected,selectedEdge:null,showAll:true,showOffsetDays:true,zoom:1,timeScale:'month',disabled:false,readOnly,svgRef:{current:null},onSelect:noop,onSelectEdge:noop,onConnect:noop,onMove:noop,onRemove:noop,onAdd:noop,onAddTimeline:noop,onRemoveTimeline:noop,onReorderTimeline:noop,onInteractionStart:noop,...options}));}
const dates=(html,text)=>(html.match(new RegExp('>'+text+'</text>','g'))||[]).length;

test('annotations render as escaped SVG text in editor and read-only/export views and follow timeline visibility',()=>{
 const p=fixture();p.generator.annotations=[{id:'note',timelineId:'main',date:'2027-02-20',offsetY:20,text:'<script>not HTML</script>\n等待 RF 结果'}];
 for(const readOnly of [false,true]){
  const html=markup(p,null,readOnly);assert.ok(html.includes('data-annotation-id="note"'));assert.ok(html.includes('&lt;script&gt;not HTML&lt;/script&gt;'));
  assert.ok(html.includes('等待 RF 结果'));assert.equal(html.includes('<script>'),false);
 }
 p.timelines[0].visible=false;assert.equal(markup(p).includes('data-annotation-id='),false);
});

test('same-date display groups maintain source order, omit hidden/undated nodes and separate planned from actual-only dates',()=>{
 const points=[{id:1,name:'POR',date:'2027-02-15'},{id:2,name:'TR',date:'2027-02-15'},{id:3,name:'Hidden',date:'2027-02-15',visible:false},{id:4,name:'Unset',date:null},{id:5,name:'Actual only',date:null,cwvDate:'2027-02-15'}];
 const before=structuredClone(points),groups=sameDateMilestones(points);
 assert.deepEqual(groups.map(g=>g.map(p=>p.id)),[[1,2],[5]]);assert.deepEqual(points,before);
});
test('Generator, overview and exported SVG contain POR/TR and a single date and glyph, while preserving both IDs and connections in saved data',()=>{
 const p=fixture(),before=serializePlan(p);
 for(const readOnly of [false,true]){const html=markup(p,null,readOnly);assert.ok(html.includes('>POR/TR</text>'));assert.equal(dates(html,'2/15'),1);assert.equal((html.match(/data-milestone-dot=/g)||[]).length,2);assert.equal(html.includes('data-testid="arrow-por-tr"'),false);}
 assert.equal(serializePlan(p),before);assert.deepEqual(p.timelines[0].milestones.map(p=>p.id),['por','tr','evt']);assert.equal(p.generator.connections.length,2);
});
test('either original milestone can be the selected representative without changing the grouped label or dates',()=>{
 for(const id of ['por','tr']){const html=markup(fixture(),id);assert.ok(html.includes(`data-milestone-dot="${id}"`));assert.ok(html.includes('>POR/TR</text>'));assert.equal(dates(html,'2/15'),1);}
});
test('shared CWV dates and gap labels render once; different actual dates and variances remain independent',()=>{
 const p=fixture();p.timelines[0].milestones[0].cwvDate='2027-02-17';p.timelines[0].milestones[1].cwvDate='2027-02-17';
 let html=markup(p);assert.equal(dates(html,'2/15'),1);assert.equal(dates(html,'2/17'),1);assert.equal((html.match(/data-gap-days="2"/g)||[]).length,1);
 p.timelines[0].milestones[0].cwvDate='2027-02-14';html=markup(p);assert.equal(dates(html,'2/15'),1);assert.equal(dates(html,'2/14'),1);assert.equal(dates(html,'2/17'),1);assert.equal((html.match(/data-cwv-dot=/g)||[]).length,2);
});
test('grouping is per timeline and automatically splits when dates change or a member is hidden',()=>{
 const p=fixture();p.timelines.push({id:'ee',name:'EE',milestones:[{id:'ee-point',name:'Review',date:'2027-02-15',deps:[]}]});assert.equal(dates(markup(p),'2/15'),2);
 p.timelines[0].milestones[1].date='2027-02-16';let html=markup(p);assert.equal(html.includes('>POR/TR</text>'),false);assert.equal(dates(html,'2/16'),1);
 p.timelines[0].milestones[1].visible=false;html=markup(p);assert.equal(html.includes('>TR</text>'),false);assert.equal(dates(html,'2/16'),0);
});
test('Generator, overview and SVG hide cropped standard nodes without changing saved dates',()=>{
 const p=fixture();
 p.timelines[0].milestones.push(...['CF','LE','TA'].map((name,index)=>({id:`hw-${name}`,name,date:`2029-01-0${index+1}`,cwvDate:`2029-02-0${index+1}`,scheduleExcluded:true,deps:[]})));
 p.generator.connections.push({id:'hw-dependency',source:'evt',target:'hw-CF',offset:1});
 const before=serializePlan(p);
 for(const readOnly of [false,true]){
  const html=markup(p,null,readOnly);
  for(const name of ['CF','LE','TA'])assert.equal(html.includes(`data-milestone-dot="hw-${name}"`),false);
  assert.equal(html.includes('>2029<'),false);assert.equal(html.includes('data-testid="arrow-hw-dependency"'),false);
  assert.ok(html.includes('>EVT</text>'));assert.ok(html.includes('>POR/TR</text>'));
 }
 assert.equal(serializePlan(p),before);
});
test('template charts and exports omit Today while actual project charts and overview retain it',()=>{
 const p=fixture();p.timelines[0].milestones[0].date=new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Shanghai'});
 for(const readOnly of [false,true]){
  assert.ok(markup(p,null,readOnly).includes('data-today-marker='));
  const template=markup(p,null,readOnly,{showToday:false});
  assert.equal(template.includes('data-today-marker='),false);assert.equal(template.includes('sg-today-axis'),false);
 }
});
test('both template date bases occupy the main line without actual-date diamonds or gap connectors',()=>{
 const source=fixture();source.timelines[0].milestones[0].cwvDate='2027-02-17';source.timelines[0].milestones[1].cwvDate='2027-02-17';source.timelines[0].milestones[2].cwvDate='2027-04-01';
 assert.ok(markup(source).includes('data-cwv-dot='));
 for(const basis of ['POR','CWV']){
  const draft=templateDraft(source,'Destination',undefined,basis),html=markup(draft,null,false,{showToday:false});
  assert.equal(html.includes('data-cwv-dot='),false);assert.equal(html.includes('data-gap-connector='),false);
  assert.equal(dates(html,basis==='POR'?'2/15':'2/17'),1);
 }
});
test('template inspector edits one date; project editing retains POR, CWV and Gap',()=>{
 const point=fixture().timelines[0].milestones[0];
 const props={point,editable:true,onPorDate:noop,onActualDate:noop};
 const template=renderToStaticMarkup(createElement(Details,{...props,templateMode:true}));
 assert.ok(template.includes('aria-label="Template milestone date"'));assert.equal(template.includes('aria-label="CWV date"'),false);assert.equal(template.includes('data-gap='),false);
 const project=renderToStaticMarkup(createElement(Details,props));
 assert.ok(project.includes('aria-label="POR date"'));assert.ok(project.includes('aria-label="CWV date"'));assert.ok(project.includes('data-gap='));
});
test('POR/CWV template comparison uses offset actual nodes and orthogonal gap lines; identical dates share one point',()=>{
 const source=fixture();source.timelines[0].milestones[0].cwvDate='2027-02-13';source.timelines[0].milestones[1].cwvDate='2027-02-18';source.timelines[0].milestones[2].cwvDate='2027-03-29';
 const html=markup(templateDraft(source,'Destination',undefined,'POR/CWV'),null,false,{templateMode:true,showToday:false});
 assert.equal((html.match(/data-cwv-dot=/g)||[]).length,2);assert.ok(html.includes('data-gap-days="-2"'));assert.ok(html.includes('data-gap-days="3"'));
 assert.equal(dates(html,'3/29'),1);assert.equal(html.includes('data-cwv-dot="evt"'),false);assert.equal(html.includes('data-today-marker='),false);
 for(const match of html.matchAll(/data-gap-connector="[^"]+" d="([^"]+)"/g))assert.equal(/[Ll]/.test(match[1]),false);
});
