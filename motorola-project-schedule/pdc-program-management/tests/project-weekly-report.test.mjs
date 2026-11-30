import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import CFB from 'cfb';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';
import ts from 'typescript';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {issueFormatValue,issuePlainText,readIssueDocument,issueBlockRisk,withIssueBlockRisk} from '../src/lib/issue-rich-text.ts';
import {weeklyEmailHtml} from '../src/lib/weekly-chart-images.ts';
const hook = registerHooks({ resolve(specifier, context, next) {
  if(specifier.startsWith('@/lib/'))return next(new URL('../src/'+specifier.slice(2)+'.ts',import.meta.url).href,context);
  if(specifier==='./StageWeekTrend'||specifier==='./GapBadge')return next(specifier+'.tsx',context);
  if(specifier==='./ScheduleGenerator.css')return {url:'data:text/javascript,export default {};',shortCircuit:true};
  if (specifier.startsWith('./') && !specifier.includes('.', 2) && context.parentURL?.includes('/src/lib/')) return next(specifier + '.ts', context);
  return next(specifier, context);
},load(url,context,next){
  if(url.endsWith('.tsx'))return {format:'module',shortCircuit:true,source:ts.transpileModule(readFileSync(new URL(url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX}}).outputText};
  return next(url,context);
} });
const {IssueDocumentView,IssueBlockHeading}=await import('../src/components/IssueDocumentView.tsx');
const {WeeklyQuality}=await import('../src/components/WeeklyReportSections.tsx');
const {default:WeeklyReportBanner}=await import('../src/components/WeeklyReportBanner.tsx');
const {embedWeeklyBanner}=await import('../src/lib/weekly-banner.ts');
const { weeklyContent } = await import('../src/lib/project-weekly-report.ts');
const {standardCards,validStandardCards,resolveHeatmap,storedHeatmapConfig,heatmapScope}=await import('../src/lib/heatmap-standards.ts');
const {familySwHeatmap,parseHeatmapConfig,duplicateHeatmapModule}=await import('../src/lib/schedule-dashboard.ts');
const { parseIssueBlocksConfig, issueBlocks } = await import('../src/lib/issue-blocks.ts');
const { emptyDatabase, encodeReport, decodeReport } = await import('../src/lib/unified-database-model.ts');
const { outlookTemplate, weeklyBannerCid } = await import('../src/lib/outlook-template.ts');
const { weeklyProjectGroup, weeklyRecipients, weeklySubject, weeklyProgramName, weeklyOdmProjects, weeklyProjectLabel } = await import('../src/lib/weekly-email.ts');
hook.deregister();
test('ODM report names use current Roadmap display names and HW phase, independently of subject groups',()=>{
 const catalog=[{kind:'team',key:'ODM',name:'External'},{kind:'vendor',key:'v1',name:'Vendor A'}];
 const phone={designTeam:'External',productFamily:'Phone family',productCategory:'Phone',designAssignment:'vendor:v1'};
 const iot={...phone,productFamily:'Wearables',productCategory:'IoT',designAssignment:''};
 const meta={Phone:phone,Watch:iot,Inhouse:{...iot,designTeam:'Inhouse'},Unknown:{...phone,productCategory:null}};
 const details=weeklyOdmProjects(Object.keys(meta),meta,catalog);
 assert.deepEqual(Object.keys(details),['Phone','Watch']);
 assert.equal(weeklyProjectLabel('Phone',details.Phone,'DVT1'),'Phone (Phone family, Vendor A, DVT1)');
 assert.equal(weeklyProjectLabel('Watch',details.Watch,'PVT'),'Watch (Wearables, —, PVT)');
 assert.equal(weeklyProjectLabel('Inhouse',details.Inhouse,'EVT'),'Inhouse');
 assert.equal(weeklyProjectGroup(iot),'IOT');
});
test('admin standards keep Camera columns and project history when fields move or get renamed',()=>{
 const sheet='Camera Heatmap',scope='iot:New wearable',defaults=standardCards(scope,sheet);
 assert.deepEqual([...new Set(defaults.map(f=>f.group))],['HW','IQ','SW','UX']);
 assert.equal(heatmapScope('New wearable','IoT'),scope);
 const extra={id:'std:cdca55ad-7b94-4f47-837d-71d70f398140',label:'Lens',group:'QA'};
 const fields=[...defaults.map(f=>f.id==='HW · Module'?{...f,label:'Module QA',group:'QA'}:f),extra];
 assert.ok(validStandardCards(fields,defaults));assert.ok(!validStandardCards([...fields,{...extra}],defaults));
 const records={'HW · Module':'high','Comments Config':'{"HW · Module":"Follow up"}'};
 const resolved=resolveHeatmap([{scope,sheet,fields}],scope,sheet,records,parseHeatmapConfig(''));
 assert.equal(resolved.modules.find(f=>f.id==='HW · Module').group,'QA');
 const cfg=storedHeatmapConfig(resolved.config);cfg.custom.find(c=>c.id===extra.id).risk='middle';
 const updated=fields.map(f=>f===extra?{...f,label:'Lens QA'}:f);
 const versions={[sheet]:{'2026-11-16':{...records,'Options Config':JSON.stringify(cfg)}}};
 const content=weeklyContent({timelines:[]},versions,'2026-11-16','New wearable',[{scope,sheet,fields:updated}],scope);
 assert.deepEqual(content.maps[2].groups.find(g=>g.title==='QA').cells,[{label:'Module QA',risk:'high',note:'Follow up'},{label:'Lens QA',risk:'middle',note:''}]);
 assert.ok(!resolveHeatmap([{scope,sheet,fields}],'phone',sheet,{},parseHeatmapConfig('')).modules.some(f=>f.id===extra.id));
});

test('retired defaults disappear from blank heatmaps but keep local overrides and historical ratings',()=>{
 const scope='phone',sheet='HW Heatmap',built=standardCards(scope,sheet),removed=built[0];
 const extra={id:'std:cdca55ad-7b94-4f47-837d-71d70f398140',label:'Lens QA',group:'IQ'};
 const fields=built.slice(1),templates=[{scope,sheet,fields,retired:[removed,extra]}],cfg=parseHeatmapConfig('');
 assert.ok(validStandardCards(fields,built));assert.ok(validStandardCards([],built));
 assert.ok(!resolveHeatmap(templates,scope,sheet,{},cfg).modules.some(m=>m.id===removed.id));
 cfg.custom=[{id:'custom-local',label:'Project only',risk:null},{id:extra.id,label:'',risk:'middle'}];
 const map=resolveHeatmap(templates,scope,sheet,{[removed.id+' Label']:'Local ME'},cfg);
 assert.equal(map.modules.find(m=>m.id===removed.id).label,'Local ME');assert.ok(map.modules.some(m=>m.id==='custom-local'));
 assert.equal(map.modules.find(m=>m.id===extra.id).label,'Lens QA');
 cfg.custom[1].risk=null;
 assert.ok(!resolveHeatmap(templates,scope,sheet,{},cfg).modules.some(m=>m.id===extra.id));
 assert.ok(resolveHeatmap(templates,scope,sheet,{[removed.id]:'high'},cfg).modules.some(m=>m.id===removed.id));
});
test('both weekly banner titles are real text in the preview and OFT; only artwork is attached',async(t)=>{
  t.mock.method(globalThis,'fetch',async path=>new Response(readFileSync(new URL('../public'+path,import.meta.url))));
  const program='Inhouse / IOT', caption='Weekly '+program+' Program Progress Letter';
  const {document}=new JSDOM('<article>'+renderToStaticMarkup(createElement(WeeklyReportBanner,{program}))+'</article>').window;
  const art=await embedWeeklyBanner(document.body);
  assert.deepEqual(art.map(a=>a.cid),['weekly-banner-motorola@pdc','weekly-banner-texture@pdc','weekly-banner-lenovo@pdc']);
  const draft=CFB.read(new Uint8Array(outlookTemplate('Weekly',document.body.textContent,weeklyEmailHtml(document.body),undefined,art)),{type:'array'});
  const saved=new JSDOM(Buffer.from(CFB.find(draft,'/__substg1.0_10130102').content).toString()).window.document;
  for(const doc of [document,saved]){
    assert.equal(doc.querySelector('[data-weekly-art=texture]').style.fontFamily.split(',')[0], 'Montserrat');
    assert.equal(doc.querySelector('[data-weekly-art=texture]').style.fontSize, '18pt');
    assert.deepEqual([...doc.querySelector('[data-weekly-art=texture]').children].map(el=>el.textContent),['MBG Product Development Center, PDIII',caption]);
    assert.equal(doc.querySelectorAll('[data-weekly-banner] img').length,2);
  }
  for(const logo of saved.querySelectorAll('[data-weekly-banner] img')){
    assert.ok(logo.src.startsWith('cid:weekly-banner-'));assert.ok(logo.width<1230);
  }
});

test('weekly ALT/DVT renders stages and suppliers in one matrix beyond four columns',()=>{
  const alt={tests:[{id:'a',name:'Inspection'}],selected:['a'],stages:['EVT','DVT1','PVT'],suppliers:{EVT:2,DVT1:2,PVT:2},results:{'["a","PVT",2]':'Fail'}};
  const doc=new JSDOM(renderToStaticMarkup(createElement(WeeklyQuality,{quality:{alt}}))).window.document;
  assert.equal(doc.querySelectorAll('table').length,1);
  const [header,rate,item]=doc.querySelector('table').rows;
  assert.deepEqual([...header.cells].map(c=>c.textContent),['Testing item','EVT · 1st','EVT · 2nd','DVT1 · 1st','DVT1 · 2nd','PVT · 1st','PVT · 2nd']);
  assert.equal(rate.cells[0].textContent,'Pass rate');assert.equal(rate.cells[6].textContent,'0% (0/1)');
  assert.equal(item.cells[0].textContent,'Inspection');assert.equal(item.cells[6].querySelector('strong').textContent,'Fail');
});

test('weekly summary reads the two ordinary HW blocks and does not restore retired fields on save',()=>{
  const week='2026-11-16',sheet='HW Issues',version={domain:'HW',section:'summary',report_version_id:'test'};
  const custom=(id,title)=>({id,title,body:'Custom note',format:''});
  const record={Schedule:'Schedule update','Key Issue and Risk':'Risk update','Blocks Config':JSON.stringify({version:1,custom:[
    custom('custom:weekly-schedule','Schedule for weekly report'),custom('custom:weekly-risk','Key Issue and Risk for weekly report'),
    custom('custom:example','Schedule for weekly report')],order:['custom:weekly-risk'],hidden:['custom:weekly-schedule']})};
  const summary=r=>weeklyContent({timelines:[]},{[sheet]:{[week]:r}},week).summary;
  const encoded=encodeReport(version,record);
  assert.deepEqual(encoded.summary_blocks.map(row=>row.block_id),['default:Schedule','default:Key Issue and Risk','custom:example']);
  const restored=decodeReport({...emptyDatabase(),...encoded},version);
  const config=parseIssueBlocksConfig(record['Blocks Config'],sheet);
  assert.deepEqual(config.order,[]);assert.deepEqual(config.hidden,[]);
  assert.deepEqual(issueBlocks(sheet,restored,config).map(b=>b.body),['Schedule update','Risk update','Custom note']);
  assert.deepEqual(summary(restored),[{title:'Schedule',risk:null,doc:readIssueDocument('Schedule update','')},{title:'Key Issue and Risk',risk:null,doc:readIssueDocument('Risk update','')}]);
  assert.deepEqual(summary({...record,Schedule:'','Key Issue and Risk':' '}),[]);
});

test('optional block risk survives storage for defaults and custom blocks in every domain; only HW summary is exported',()=>{
  const week='2026-11-23',versions={},format='{"bold":true,"size":15}';
  assert.equal(issueBlockRisk('{"blockRisk":"Unknown"}'),null);
  for(const [domain,field] of [['HW','Schedule'],['SW','Executive Summary'],['Camera','Production Blocker Issues']]){
    const sheet=domain+' Issues',version={domain,section:'summary',report_version_id:domain};
    const cfg={version:1,custom:[{id:'custom:check',title:'Custom',body:'',format:withIssueBlockRisk('','High-Risk')}]};
    const original={[field]:'','Blocks Config':JSON.stringify(cfg),[field+' Format']:withIssueBlockRisk(format,'Low-Risk'),'Key Issue and Risk':'Retest','Key Issue and Risk Format':issueFormatValue(readIssueDocument('Retest',''),'Mid-Risk')};
    const restored=decodeReport({...emptyDatabase(),...encodeReport(version,original)},version);
    const blocks=issueBlocks(sheet,restored,parseIssueBlocksConfig(restored['Blocks Config'],sheet));
    assert.equal(issueBlockRisk(blocks.find(b=>b.id==='custom:check').format),'High-Risk');
    assert.equal(issueBlockRisk(restored[field+' Format']),'Low-Risk');
    assert.equal(withIssueBlockRisk(restored[field+' Format'],null),format);
    versions[sheet]={[week]:restored};
  }
  const blocks=weeklyContent({timelines:[]},versions,week).summary;
  assert.deepEqual(blocks.map(b=>[b.title,b.risk]),[['Schedule','Low-Risk'],['Key Issue and Risk','Mid-Risk']]);
  const doc=new JSDOM('<article>'+[...blocks,{title:'Blank',risk:null},{title:'Escalation',risk:'High-Risk'}].map(b=>renderToStaticMarkup(createElement(IssueBlockHeading,b))).join('')+'</article>').window.document;
  const draft=CFB.read(new Uint8Array(outlookTemplate('Weekly','',weeklyEmailHtml(doc.querySelector('article')),Uint8Array.of(255),[])),{type:'array'});
  const saved=new JSDOM(Buffer.from(CFB.find(draft,'/__substg1.0_10130102').content).toString()).window.document;
  const titles=Array.from(saved.querySelectorAll('strong'));
  assert.deepEqual(titles.map(h=>h.textContent),['Schedule: Low-Risk','Key Issue and Risk: Mid-Risk','Blank','Escalation: High-Risk']);
  assert.ok(titles.every(h=>h.style.fontSize==='12pt' && h.style.fontWeight==='700'));
  assert.equal(titles[2].querySelector('span'),null);
  assert.deepEqual([0,1,3].map(i=>titles[i].querySelector('span').style.color),['rgb(29, 114, 72)','rgb(143, 102, 0)','rgb(182, 51, 59)']);
});

test('multi-project summary subheadings preserve the risk color at 11pt bold in the Outlook body',()=>{
  const html=renderToStaticMarkup(createElement(IssueBlockHeading,{title:'Schedule',risk:'Low-Risk',fontSize:'11pt'}));
  const doc=new JSDOM('<article>'+html+'</article>').window.document;
  const draft=CFB.read(new Uint8Array(outlookTemplate('Weekly','',weeklyEmailHtml(doc.querySelector('article')),Uint8Array.of(255),[])),{type:'array'});
  const saved=new JSDOM(Buffer.from(CFB.find(draft,'/__substg1.0_10130102').content).toString()).window.document.querySelector('strong');
  assert.equal(saved.textContent,'Schedule: Low-Risk');
  assert.equal(saved.style.fontSize,'11pt');assert.equal(saved.style.fontWeight,'700');
  assert.equal(saved.querySelector('span').style.color,'rgb(29, 114, 72)');
});

test('weekly SW lanes stop at Wave1; SW lanes without waves and other domains stay intact', () => {
  const lane=(name,names,extra={})=>({name,...extra,milestones:names.map(name=>({name}))});
  const names=['Prep','Wave1 CF','Wave 1 LE','Wave1 TA','Custom follow-up','Wave2 CF','Wave10 LE','MR0'];
  const plan={timelines:[
    lane('Main',names),lane('SW Phone · ROW',names),lane('Camera',names),
    lane('SW IoT · ROW',['SR1 Exit','SR7 Exit','MR0 CF','MR0 RRR','MR0 FD','MR1 CF','MR8 FD']),
    lane('Regional software',['Prep','Wave 10 CF','MR2'],{scheduleDomain:'SW'}),
    lane('SW Phone · NA',['Prep','wave 1 cf','MR0']),
  ]};
  plan.timelines[1].milestones[2].visible=false;
  const snapshot=structuredClone(plan);
  const result=weeklyContent(plan,{},'2026-11-16');
  assert.deepEqual(result.integratedPlan.map(l=>l.columns.map(c=>c.name)),[
    ['Prep','Wave1 CF','Wave1 TA'],names,['SR1 Exit','SR7 Exit','MR0 CF','MR0 RRR','MR0 FD'],['Prep'],['Prep','wave 1 cf'],
  ]);
  assert.deepEqual(result.schedule.map(c=>c.name),names);
  assert.deepEqual(plan,snapshot);
  const iot={settings:{productCategory:'IoT'},timelines:[lane('SW · ROW',['SR1 Exit','MR1 CF','MR2 CF']),lane('SW · NA',['SR7 Exit'])]};
  assert.deepEqual(weeklyContent(iot,{},'2026-11-16').integratedPlan.map(l=>l.columns.map(c=>c.name)),[['SR1 Exit'],['SR7 Exit']]);
});

test('Roadmap groups and selected ISO week determine the subject; missing metadata never guesses a category', () => {
  const groups = Object.fromEntries([['A','Watch/Band','ODM'],['B','PIN','Inhouse'],['C','Moto G','ODM'],['D','FCNT','Inhouse'],['E','Unknown','']].map(([p,productFamily,designTeam])=>[p,weeklyProjectGroup({productFamily,designTeam})]));
  assert.deepEqual(groups,{A:'IOT',B:'IOT',C:'ODM',D:'Inhouse',E:''});
  for(const [items,expected] of [[[], ''],[['D'],'D'],[['A','B'],'IOT'],[['A','D'],'Inhouse / IOT'],[['C','A','D'],'Inhouse / ODM / IOT'],[['E','B'],'IOT / E']]){
    assert.equal(weeklyProgramName(items,groups),expected);
    if(items.length)assert.ok(weeklySubject(items,groups,'2026-11-23').includes('Weekly '+expected+' Program Progress Letter|'));
  }
  const subject = items => weeklySubject(items,groups,'2026-11-16');
  assert.equal(subject(['A','B']),'MBG PDC, PDⅢ - Weekly IOT Program Progress Letter| 2026.W47,11/16-11/22');
  assert.match(subject(['A']),/Weekly A Program/);
  assert.match(subject(['A','C','B']),/Weekly ODM \/ IOT Program/);
  assert.match(subject(['A','E']),/Weekly IOT \/ E Program/);
  assert.match(weeklySubject(['D'],groups,'2024-12-30'),/2025\.W01,12\/30-1\/5$/);
});

test('the OFT draft stores distinct SMTP To and Cc recipients and preserves the exact subject', () => {
  const recipients=weeklyRecipients('"Demo, QA | 测试" <first@example.invalid>; "-Group" <-group@example.invalid>; FIRST@example.invalid','First@example.invalid,copy@example.invalid');
  assert.deepEqual(recipients,{to:[{name:'Demo, QA | 测试',address:'first@example.invalid'},{name:'-Group',address:'-group@example.invalid'}],cc:[{name:'',address:'copy@example.invalid'}],invalid:[]});
  assert.deepEqual(weeklyRecipients('incomplete@','').invalid,['incomplete@']);
  const subject=weeklySubject(['A','B'],{A:'ODM',B:'IOT'},'2026-11-16');
  const doc=CFB.read(new Uint8Array(outlookTemplate(subject,'body','<p>body</p>',Uint8Array.of(255),[],recipients)),{type:'array'});
  const read=path=>Buffer.from(CFB.find(doc,path).content);
  const props=read('/__properties_version1.0');
  assert.deepEqual([8,12,16,20].map(n=>props.readUInt32LE(n)),[3,1,3,1]);
  assert.equal(read('/__substg1.0_0037001F').toString('utf16le'),subject);
  for(const [tag,people] of [['0E04001F',recipients.to],['0E03001F',recipients.cc]]) assert.equal(read('/__substg1.0_'+tag).toString('utf16le'),people.map(p=>p.name||p.address).join('; '));
  [...recipients.to,...recipients.cc].forEach(({name,address},i)=>{
    const row='/__recip_version1.0_#0000000'+i+'/';
    const props=read(row+'__properties_version1.0'), tags=new Map();
    for(let k=8;k<props.length;k+=16)tags.set(props.readUInt32LE(k),props.readUInt32LE(k+8));
    assert.equal(tags.get(0x0c150003),i<2?1:2);
    assert.equal(read(row+'__substg1.0_39FE001F').toString('utf16le'),address);
    assert.equal(read(row+'__substg1.0_3001001F').toString('utf16le'),name||address);
    assert.equal(read(row+'__substg1.0_0FFF0102').subarray(24).toString('utf16le'),(name||address)+'\0SMTP\0'+address+'\0');
  });
});

test('the OFT draft preserves Summary line breaks, blank lines and indentation without relying on CSS', () => {
  const {document}=new JSDOM('<article><p data-weekly-summary></p><p data-weekly-summary></p></article>').window;
  const blocks=[...document.querySelectorAll('p')];
  blocks[0].textContent='Ramp cut off.\r\nPDP loaded:\n    FYQ3 <plan> & supply';
  blocks[1].textContent='Root cause:\nGap  issue\n\nActions:\n\tRetest';
  const html=weeklyEmailHtml(document.querySelector('article').cloneNode(true));
  assert.equal(blocks[0].querySelector('br'),null);
  const draft=CFB.read(new Uint8Array(outlookTemplate('Weekly','',html,Uint8Array.of(255),[])),{type:'array'});
  const saved=new JSDOM(Buffer.from(CFB.find(draft,'/__substg1.0_10130102').content).toString()).window.document;
  const [schedule,issues]=saved.querySelectorAll('[data-weekly-summary]');
  assert.equal(schedule.querySelectorAll('br').length,2);
  assert.equal(issues.querySelectorAll('br').length,4);
  assert.ok(issues.querySelector('br + br'));
  assert.equal(schedule.lastChild.textContent,'\u00a0'.repeat(4)+'FYQ3 <plan> & supply');
  assert.equal(issues.lastChild.textContent,'\u00a0'.repeat(8)+'Retest');
  assert.ok(issues.textContent.includes('Gap\u00a0 issue'));
});

test('weekly preview and the exported draft use the HW Status rich text colors, not risk keywords',()=>{
  const week='2026-11-16', run=(text,color)=>({type:'text',text,...(color?{marks:[{type:'bold'},{type:'textStyle',attrs:{color}}]}:{})});
  const doc={type:'doc',content:[{type:'paragraph',content:[run('Schedule: '),run('Low-Risk','#749344'),{type:'hardBreak'},run('Low-Risk')]},{type:'bulletList',content:[{type:'listItem',content:[{type:'paragraph',content:[run('Mid-Risk','#EDAD31'),run(' · '),run('Actions','#775599')]}]}]}]};
  const [summary]=weeklyContent({timelines:[]},{'HW Issues':{[week]:{Schedule:issuePlainText(doc),'Schedule Format':issueFormatValue(doc)}}},week).summary;
  const view=renderToStaticMarkup(createElement(IssueDocumentView,{doc:summary.doc}));
  const css=readFileSync(new URL('../src/components/IssueEditor.css',import.meta.url),'utf8');
  const dom=new JSDOM('<style>'+css+'</style><article><div data-weekly-summary>'+view+'</div></article>'),live=dom.window.document.querySelector('article');
  const colors=(root)=>[...root.querySelectorAll('p span[style],li span[style]')].filter(s=>s.textContent&&!s.children.length).map(s=>[s.textContent.trim(),root.ownerDocument.defaultView.getComputedStyle(s).color]);
  // Unstyled runs have no inline style in the preview, so compare all leaf spans.
  const runs=root=>[...root.querySelectorAll('span')].filter(s=>!s.children.length).map(s=>[s.textContent.trim(),root.ownerDocument.defaultView.getComputedStyle(s).color]);
  const expected=runs(live);
  assert.equal(expected.filter(([text])=>text==='Low-Risk').length,2);
  assert.notEqual(expected[1][1],expected[2][1]);
  assert.deepEqual(colors(live).map(([,c])=>c),['rgb(116, 147, 68)','rgb(237, 173, 49)','rgb(119, 85, 153)']);
  const html=weeklyEmailHtml(live.cloneNode(true),live);
  const draft=CFB.read(new Uint8Array(outlookTemplate('Weekly','',html,Uint8Array.of(255),[])),{type:'array'});
  const saved=new JSDOM(Buffer.from(CFB.find(draft,'/__substg1.0_10130102').content).toString()).window.document.querySelector('[data-weekly-summary]');
  assert.deepEqual(runs(saved),expected);
  assert.equal(saved.querySelectorAll('strong').length,3);
  assert.ok(saved.querySelector('li'));assert.ok(saved.querySelector('br'));
});

test('Outlook drafts leave unused heatmap columns blank instead of stretching the final risk cell', () => {
  const labels=['Performance','UX · Thermal'];
  const full='<tr>'+('<td>Item</td>'.repeat(6))+'</tr>';
  const table=(last)=>'<table data-weekly-heatmap><colgroup>'+'<col>'.repeat(6)+'</colgroup>'+full+'<tr>'+last+'</tr></table>';
  const {document}=new JSDOM(table('<td>Touch</td><td>Performance</td>')+table('<td>UX · Thermal</td>')).window;
  const html=weeklyEmailHtml(document.body);
  const draft=CFB.read(new Uint8Array(outlookTemplate('Weekly','',html,Uint8Array.of(255),[])),{type:'array'});
  const saved=new JSDOM(Buffer.from(CFB.find(draft,'/__substg1.0_10130102').content).toString()).window.document;
  saved.querySelectorAll('table[data-weekly-heatmap]').forEach((grid,i)=>{
    const used=2-i, cells=[...grid.rows[1].cells];
    assert.equal(grid.rows[0].cells.length,6);
    assert.equal(cells.length,6);
    assert.equal(cells[used-1].textContent,labels[i]);
    assert.ok(cells.every(c=>Math.abs(parseFloat(c.getAttribute('width'))-100/6)<0.001));
    assert.ok(cells.slice(used).every(c=>!c.textContent.trim()&&c.getAttribute('bgcolor')==='#ffffff'));
  });
  assert.equal(saved.querySelectorAll('table[data-weekly-heatmap]').length,2);
});

test('the Outlook template carries the bounded report and inline images as an unsent draft', () => {
  const {document}=new JSDOM('<article><img src="cid:'+weeklyBannerCid+'"><table><tr><td>项目</td></tr></table><img src="cid:chart@pdc"></article>').window;
  const html=weeklyEmailHtml(document.body), email=new JSDOM(html).window.document;
  assert.match(html,/\[if mso\]><table[^>]*width="1230"/);
  assert.equal(email.querySelector('table').style.maxWidth,'1230px');
  assert.ok([...email.images].every(img=>img.width===1230 && img.style.width==='100%'));
  assert.equal(email.querySelector('article table').style.tableLayout,'fixed');
  const doc=CFB.read(new Uint8Array(outlookTemplate('周报','项目',html,Uint8Array.of(255),[{cid:'chart@pdc',mime:'image/png',filename:'chart.png',bytes:Uint8Array.of(1)}])),{type:'array'});
  assert.equal(doc.FileIndex[0].clsid.toLowerCase(),"46f0060000000000c000000000000046");
  assert.equal(Buffer.from(CFB.find(doc,'/__substg1.0_10130102').content).toString(),html);
  const props=Buffer.from(CFB.find(doc,'/__properties_version1.0').content);
  assert.equal(props.readUInt32LE(20),2);
  assert.equal(props.readUInt32LE(16),0);
  assert.ok(Array.from({length:(props.length-32)/16},(_,i)=>32+16*i).some(i=>props.readUInt32LE(i)===0x0e070003 && (props.readUInt32LE(i+8)&8)));
});

test('Watch/Band alone uses the two ordered SW sets, including reports with no plan fetched',()=>{
 const device=['Function','UI/UX','Battery Life','Stability','Performance','Compatibility','Connectivity','GPS','Audio','Modem','OTA','Watch Face','CBS','Instrumentation','Localization','Algo - Basic Vital','Algo - Daily activities','Algo - Exercise','Algo - Exercise detection','Algo - Wear detection','Algo - Fall down Detection','Algo - Sleep'];
 const cloud=['CA: Functions','CA: UI/UX','CA: Stability','CA: Performance','AI: Functions','AI: Performance'];
 const map=family=>weeklyContent({timelines:[],settings:{productCategory:'IoT'}},{},'2026-11-16',family).maps[1];
 for(const family of ['watch/band','Watch/Band']){
   const sw=map(family);
   assert.deepEqual(sw.groups.map(g=>[g.title,g.cells.map(c=>c.label)]),[['Device',device],['CA & Cloud & AI',cloud]]);
   assert.ok(sw.cells.every(c=>c.risk===null));
 }
 for(const family of ['Tag','Glasses','Moto G','IoT','']){
   assert.equal(map(family).cells.length,20);assert.equal(map(family).groups[0].title,'');
 }
});

test('Earbuds SW defaults are ordered, not duplicated, and preserve existing results on save',()=>{
 const labels=['Device FW: Functions','Device FW: Performance','App: Functions','Device FW: Compatibility','Device FW: Battery Life','App: Performance','Device FW: Stability','Device FW: Security','App: Stability'];
 const w='2026-11-16',map=record=>weeklyContent({timelines:[]},{'SW Heatmap':{[w]:record}},w,' earbuds ').maps[1];
 const fresh=map({});
 assert.deepEqual(fresh.groups.map(g=>g.title),['']);
 assert.deepEqual(fresh.cells.map(c=>c.label),labels);
 assert.ok(fresh.cells.every(c=>c.risk===null));
 const record={Performance:'middle','Comments Config':'{"legacy":"Verified fix"}','Options Config':JSON.stringify({
   hidden:['earbuds-sw:Device FW: Security'],order:['legacy'],custom:[{id:'legacy',label:'App: Performance',risk:'low'}]})};
 const {config,modules}=familySwHeatmap('earbuds',record,parseHeatmapConfig(record['Options Config']));
 assert.deepEqual(modules.filter(m=>m.label==='App: Performance').map(m=>m.id),['legacy']);
 const v={report_version_id:'e',domain:'SW',section:'heatmap'},data=emptyDatabase();
 Object.assign(data,encodeReport(v,{...record,'Options Config':JSON.stringify(config)}));
 const sw=map(decodeReport(data,v));
 assert.deepEqual(sw.cells[0],{label:'App: Performance',risk:'low',note:'Verified fix'});
 assert.ok(sw.cells.some(c=>c.label==='Performance'&&c.risk==='middle'));
 assert.ok(!sw.cells.some(c=>c.label==='Device FW: Security'));
 assert.equal(duplicateHeatmapModule('SW Heatmap',{...record,'Options Config':JSON.stringify({...config,custom:[...config.custom,{id:'duplicate',label:'device fw: functions',risk:null}]})},'earbuds'),'device fw: functions');
});

test('existing Watch custom module, notes, hidden cards and reordered risks survive a normalized weekly save',()=>{
 const w='2026-11-16',record={Stability:'middle',Thermal:'high','Comments Config':'{"c1":"Retest outdoors","Thermal":"Old module"}','Options Config':JSON.stringify({hidden:['watch-sw:CBS'],order:['c1','watch-sw:Function'],custom:[{id:'c1',label:'GPS',risk:'high'}]})};
 const {config,modules}=familySwHeatmap('watch',record,parseHeatmapConfig(record['Options Config']));
 assert.deepEqual(modules.filter(m=>m.label==='GPS').map(m=>m.id),['c1']);
 assert.equal(duplicateHeatmapModule('SW Heatmap',record,'watch'),null);
 const v={report_version_id:'v',domain:'SW',section:'heatmap'},data=emptyDatabase();
 Object.assign(data,encodeReport(v,{...record,'Options Config':JSON.stringify(config)}));
 const sw=weeklyContent({timelines:[]},{'SW Heatmap':{[w]:decodeReport(data,v)}},w,'Watch/Band').maps[1];
 assert.deepEqual(sw.groups[0].cells[0],{label:'GPS',risk:'high',note:'Retest outdoors'});
 assert.ok(sw.cells.some(c=>c.label==='Thermal'&&c.risk==='high'&&c.note==='Old module'));
 assert.ok(sw.cells.some(c=>c.label==='Stability'&&c.risk==='middle'));
 assert.ok(!sw.cells.some(c=>c.label==='CBS'));
});

test('one week, HW-only schedule, customized fields, no carry-forward', () => {
  const week = '2026-11-16', plan = { timelines: [
    { name: 'Main', hwConfiguration: 'LTE', milestones: [{ name: 'TR', date: '2026-11-15', cwvDate: '2026-11-17' }, { name: 'Hidden', scheduleExcluded: true }] },
    { name: 'Camera', milestones: [{ name: 'Not a HW milestone' }] },
    { name: 'HW · Wi-Fi', scheduleDomain: 'Main', hwConfiguration: 'Wi-Fi', milestones: [{ name: 'TR', date: '2027-02-01' }] },
  ] };
  const versions = {
    'HW Issues': { [week]: { Schedule: 'On plan' } },
    'Camera Heatmap': { [week]: { 'HW · Phone': 'high', 'HW · Phone Label': 'Device', 'Comments Config': '{"HW · Phone":"Check again"}' } },
    'HW Heatmap': { [week]: { ME: 'high', BB: 'low', 'Options Config': '{"hidden":["ME"],"order":["RF","custom-1"],"custom":[{"id":"custom-1","label":"New field","risk":"middle"}]}' } },
    'SW Heatmap': { '2026-11-09': { Overall: 'high' } },
  };
  const result = weeklyContent(plan, versions, week);
  assert.deepEqual(result.schedule, [{name:'TR',POR:'11/15',CWV:'11/17',gap:2}]);
  assert.deepEqual(result.integratedPlan.map(lane=>lane.name),['Camera','HW · Wi-Fi']);
  assert.deepEqual(result.integratedPlan[1].columns,[{name:'TR',POR:'02/01',CWV:'—',gap:null}]);
  assert.deepEqual(result.summary, [{ title:'Schedule', risk:null, doc:readIssueDocument('On plan','') }]);
  const [hw, sw, camera] = result.maps.map(m => m.cells);
  assert.deepEqual(hw.slice(0, 3).map(c => c.label), ['RF', 'New field', 'BB']);
  assert.equal(hw.some(c => c.label === 'ME'), false);
  assert.deepEqual(hw[1], { label:'New field', risk:'middle', note:'' });
  assert.deepEqual([hw.length, sw.length, camera.length], [24, 20, 19]);
  assert.ok(sw.every(c => c.risk === null && c.note === ''));
  assert.equal(hw[0].risk,null);
  assert.equal(hw[2].risk,'low');
  assert.ok(camera.some(c => c.risk === null));
  assert.deepEqual(camera[1], { label:'HW · Device', risk:'high', note:'Check again' });
});

test('download is an unsent native Outlook template with Unicode subject, HTML, plain text and no recipients', () => {
  const bytes = outlookTemplate('项目 · W47', '风险', '<p>风险</p>');
  const doc = CFB.read(new Uint8Array(bytes), { type:'array' });
  assert.equal(doc.FileIndex[0].clsid.toLowerCase(), '46f0060000000000c000000000000046');
  const read = name => Buffer.from(CFB.find(doc, name).content);
  assert.equal(read('__substg1.0_0037001F').toString('utf16le'), '项目 · W47');
  assert.equal(read('__substg1.0_1000001F').toString('utf16le'), '风险');
  assert.equal(read('__substg1.0_10130102').toString(), '<p>风险</p>');
  const props = read('__properties_version1.0');
  assert.equal(props.readUInt32LE(16), 0);
  const tags = new Map();
  for (let i=32; i<props.length; i+=16) tags.set(props.readUInt32LE(i), props.readUInt32LE(i+8));
  assert.equal(tags.get(0x0e070003), 8);
  assert.equal(tags.get(0x0037001f), Buffer.byteLength('项目 · W47', 'utf16le')+2);
});

test('weekly draft embeds the original JPEG under the CID referenced by its HTML', () => {
  const banner = readFileSync(new URL('../public/tpm-workspace/weekly-report-header.jpg',import.meta.url));
  const html = '<body><img src="cid:'+weeklyBannerCid+'"><h2>Project</h2></body>';
  const doc = CFB.read(new Uint8Array(outlookTemplate('Weekly report','Project',html,banner)),{type:'array'});
  const read = path => Buffer.from(CFB.find(doc,'/'+path).content);
  const root = read('__properties_version1.0'), dir = '__attach_version1.0_#00000000/';
  assert.equal(root.readUInt32LE(20),1);
  assert.equal(root.readUInt32LE(12),1);
  assert.equal(read('__substg1.0_10130102').toString(),html);
  assert.equal(read(dir+'__substg1.0_3712001F').toString('utf16le'),weeklyBannerCid);
  assert.equal(read(dir+'__substg1.0_370E001F').toString('utf16le'),'image/jpeg');
  assert.deepEqual(read(dir+'__substg1.0_37010102'),banner);
  const props=read(dir+'__properties_version1.0'), tags=new Map();
  for(let i=8;i<props.length;i+=16) tags.set(props.readUInt32LE(i),props.readUInt32LE(i+8));
  assert.equal(tags.get(0x37050003),1);
  assert.equal(tags.get(0x37140003),4);
});

test('banner and charts have separate numbered inline attachments', () => {
  const charts=['schedule','fty','titc'].map((name,i)=>({cid:name+'@pdc',filename:name+'.png',mime:'image/png',bytes:Uint8Array.of(i+1)}));
  const doc=CFB.read(new Uint8Array(outlookTemplate('Report','','',Uint8Array.of(255),charts)),{type:'array'});
  const stream=p=>Buffer.from(CFB.find(doc,'/'+p).content);
  assert.equal(stream('__properties_version1.0').readUInt32LE(20),4);
  charts.forEach((chart,i)=>{
    const dir='__attach_version1.0_#0000000'+(i+1)+'/__substg1.0_';
    assert.equal(stream(dir+'3712001F').toString('utf16le'),chart.cid);
    assert.equal(stream(dir+'370E001F').toString('utf16le'),chart.mime);
    assert.deepEqual(stream(dir+'37010102'),Buffer.from(chart.bytes));
  });
});
