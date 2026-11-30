import assert from 'node:assert/strict';
import {test,after} from 'node:test';
import {registerHooks} from 'node:module';
import {issueTableHeader} from '../src/lib/issue-table-header.ts';
import {SCHEDULE_TABLES,ISSUE_FIELDS} from '../src/lib/schedule-dashboard.ts';
import {componentAggregationFields,componentAggregateRows} from '../src/lib/component-standard.ts';

const state={header:[],writes:[]};
const audioHeaders=['Project','Type','Category','Category value'];
const oldSettings=['Audio',JSON.stringify(['Box Type','Category','Category value']),JSON.stringify(['Project']),'',JSON.stringify(['Type','Retired'])];
globalThis.__statusComponentMock={spreadsheets:{
 get:async()=>({data:{sheets:[{properties:{title:'Camera Issues',sheetId:1,gridProperties:{columnCount:26}}},{properties:{title:'Component Settings',sheetId:2}}]}}),
 batchUpdate:async()=>{throw Error('Unexpected structural write');},
 values:{
  get:async({range})=>({data:{values:range.includes('Component Settings')?[oldSettings]:range.endsWith('!1:1')?[state.header]:range.includes('A2:A1000')?[['Test project']]:[state.header,['Test project','Keep text','Keep format']]}}),
  batchGet:async({ranges})=>({data:{valueRanges:ranges?.some(range=>range.includes('A2:A1000'))?ranges.map(()=>({values:[['Test project']]})):[{values:[audioHeaders,['Test project','Bot Spk','Box Type','Full box'],['Test project','Bot Spk','Box Type','']]},{values:[oldSettings]}]}}),
  update:async(request)=>{state.writes.push(request);return {data:{}};},
  batchUpdate:async(request)=>{for(const entry of request.requestBody.data)state.writes.push({range:entry.range,valueInputOption:request.requestBody.valueInputOption,requestBody:{values:entry.values}});return {data:{}};},
 }
}};
const root=new URL('../src/',import.meta.url);
const hook=registerHooks({resolve(s,c,next){
 if(s==='googleapis')return next('data:text/javascript,'+encodeURIComponent('export const google={auth:{GoogleAuth:class{}},sheets:()=>globalThis.__statusComponentMock}'),c);
 if(s.startsWith('@/'))return next(new URL(s.slice(2)+'.ts',root).href,c);
 if(s.startsWith('.')&&!/\.(ts|js|mjs)$/.test(s)&&c.parentURL?.startsWith(root.href))return next(`${s}.ts`,c);
 return next(s,c);
}});
const {setScheduleDashboardCell}=await import('../src/lib/sheets.ts');
const {readComponentTable,saveComponentTable}=await import('../src/lib/component-sheets.ts');
hook.deregister();
const oldComponentId=process.env.COMPONENT_SPREADSHEET_ID;
after(()=>{delete globalThis.__statusComponentMock;if(oldComponentId===undefined)delete process.env.COMPONENT_SPREADSHEET_ID;else process.env.COMPONENT_SPREADSHEET_ID=oldComponentId;});

test('all issue domains accept interleaved text/format columns without moving existing content',()=>{
 for(const title of Object.keys(ISSUE_FIELDS)){
  const current=['Project',...ISSUE_FIELDS[title].flatMap(field=>[field,`${field} Format`]),'Custom notes'];
  const next=issueTableHeader(title,current,SCHEDULE_TABLES[title]);
  assert.deepEqual(next.slice(0,current.length),current);assert.equal(next.at(-1),'Blocks Config');
  assert.deepEqual(issueTableHeader(title,next,SCHEDULE_TABLES[title]),next);
 }
});
test('ambiguous issue headers reject writes and unlabeled data is never repurposed',()=>{
 const expected=SCHEDULE_TABLES['HW Issues'];
 assert.throws(()=>issueTableHeader('HW Issues',['Project','Schedule',' Schedule '],expected),/重名/);
 assert.throws(()=>issueTableHeader('HW Issues',['Schedule','Project'],expected),/Project/);
 assert.throws(()=>issueTableHeader('HW Issues',[],expected,[['Existing']]),/表头为空/);
 assert.deepEqual(issueTableHeader('HW Issues',[],expected),expected);
 const next=issueTableHeader('HW Issues',['Project','Schedule'],expected,[['Test','Text','Unlabeled content']]);
 assert.equal(next[2],'');assert.equal(next[3],'Key Issue and Risk');
});
test('Camera title config saves to appended L column; content and format keep their original columns',async()=>{
 state.header=['Project',...ISSUE_FIELDS['Camera Issues'].flatMap(field=>[field,`${field} Format`])];state.writes=[];
 const config=JSON.stringify({version:1,titles:{'Production Blocker Issues':'Factory blockers'},hidden:[],custom:[],order:[]});
 await setScheduleDashboardCell('Camera Issues','Test project','Blocks Config',config,'test-issues');
 assert.deepEqual(state.writes.map(r=>r.range),["'Camera Issues'!L1:L1","'Camera Issues'!L2"]);
 assert.deepEqual(state.writes[0].requestBody.values,[['Blocks Config']]);
 assert.equal(state.writes[1].requestBody.values[0][0],config);
 await setScheduleDashboardCell('Camera Issues','Test project','HW Key Update and Issues','Updated','test-issues');
 await setScheduleDashboardCell('Camera Issues','Test project','HW Key Update and Issues Format','<p><b>Updated</b></p>','test-issues');
 assert.deepEqual(state.writes.slice(2).map(r=>r.range),["'Camera Issues'!D2","'Camera Issues'!E2"]);
 assert.ok(state.writes.every(r=>r.valueInputOption==='RAW'));
});
test('Audio reads and saves remove obsolete grouping fields but retain real missing cell values',async()=>{
 process.env.COMPONENT_SPREADSHEET_ID='test-components';state.writes=[];
 const data=await readComponentTable('Audio',true);
 assert.deepEqual(data.config.groupBy,['Category','Category value']);assert.deepEqual(data.config.categoryBy,['Type']);
 const title=row=>data.config.groupBy.map(field=>row[data.headers.indexOf(field)]?.trim()||'Unspecified').join(' · ');
 assert.equal(title(data.rows[0]),'Box Type · Full box');assert.equal(title(data.rows[1]),'Box Type · Unspecified');
 await saveComponentTable('Audio',{cells:[],config:{...data.config,groupBy:['Box Type','Category','Category value','Category']}},data);
 assert.ok(state.writes.every(r=>r.range.startsWith("'Component Settings'!")));
 const saved=state.writes.filter(r=>r.range==="'Component Settings'!A2:H2");assert.equal(saved.length,1);
 assert.deepEqual(JSON.parse(saved[0].requestBody.values[0][1]),['Category','Category value']);
 assert.deepEqual(componentAggregationFields(['Deleted'],audioHeaders),[]);
});

test('card order round-trips through its settings column without writing data or overview columns',async()=>{
 process.env.COMPONENT_SPREADSHEET_ID='test-components';state.writes=[];
 const data=await readComponentTable('Audio',true);
 const order={'[["Type"],["Category","Category value"],"Bot Spk"]':['Box Type · Unspecified','Box Type · Full box']};
 await saveComponentTable('Audio',{cells:[],config:{...data.config,cardOrder:order}},data);
 assert.ok(state.writes.every(r=>r.range.startsWith("'Component Settings'!")));
 const saved=state.writes.find(r=>r.range==="'Component Settings'!N2");
 assert.deepEqual(JSON.parse(saved.requestBody.values[0][0]),order);
 assert.ok(!state.writes.some(r=>/^'Component Settings'![I-M]2/.test(r.range)));
 oldSettings[13]=saved.requestBody.values[0][0];
 const reloaded=await readComponentTable('Audio',true);assert.deepEqual(reloaded.config.cardOrder,order);
 const legacy={...reloaded.config};delete legacy.cardOrder;state.writes=[];
 await saveComponentTable('Audio',{cells:[],config:legacy},reloaded);
 assert.deepEqual(JSON.parse(state.writes.find(r=>r.range==="'Component Settings'!N2").requestBody.values[0][0]),order);
 oldSettings[13]='invalid JSON';assert.deepEqual((await readComponentTable('Audio',true)).config.cardOrder,{});
});

test('exclusions round-trip by tab; multiple rules remove rows from aggregates only',async()=>{
 const data=await readComponentTable('Audio',true);
 const exclusions=[{field:'Category value',values:['Full box']},{field:'Project',values:['Other']}];
 state.writes=[];await saveComponentTable('Audio',{cells:[],config:{...data.config,exclusions}},data);
 oldSettings[15]=state.writes.find(w=>w.range==="'Component Settings'!P2").requestBody.values[0][0];
 try {
   const saved=await readComponentTable('Audio',true);
   assert.deepEqual(saved.config.exclusions,exclusions);
   assert.equal(componentAggregateRows(saved.headers,saved.rows,exclusions).length,1);
   assert.equal(saved.rows.length,2);
   assert.deepEqual(componentAggregateRows(['Project'],[[' '],['A']],[{field:'Project',values:['']}]),[['A']]);
 } finally {delete oldSettings[15];}
});
