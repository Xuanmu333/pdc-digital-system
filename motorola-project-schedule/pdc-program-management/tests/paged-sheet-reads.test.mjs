import assert from 'node:assert/strict';
import test from 'node:test';
import {registerHooks} from 'node:module';
import {tables} from '../src/lib/new-requirement.ts';
import {columns} from '../src/lib/project-milestones.ts';
import {HEALTH_FIELDS} from '../src/lib/manufacture-issues.ts';

const size=2105,calls=[];
const rows={
  requirements:[tables[0].columns,...Array.from({length:size},(_,i)=>['r'+i,'p','PM','Description '+i,'Action','Pending',46300,46305,''])],
  requirement_impacts:[tables[1].columns,['r2104','Tech','Last assessment'],['r0','Cost','First']],
  Onepage:[['project_id','project_name'],['p','Example']],Roadmap:[['entry_id','project_id'],['e','p']],
  Events:[['event_id','roadmap_project_id',...Object.values(columns)],...Array.from({length:size},(_,i)=>['e'+i,'p','Example',46300,'Others','','','Body '+i])],
  'Weekly Report':[['ID','Week','WeekNumber','Project',...HEALTH_FIELDS],['a','2026 WK44','WK44','Example'],[],['b','2026 WK45','WK45','Example'],['duplicate','2026 WK44','WK44','Duplicate'],['duplicate','2026 WK45','WK45','Duplicate']],
  'Top issues':[['Report_ID','Station','Issue Description','Type','F/R','Root Cause','Action','Owner','Risk Level','Status'],['a','','Old'],[],['b','','Latest'],['duplicate','','Ambiguous']]
};
function a1(range){
  const [sheet,fields]=range.replaceAll("'","").split("!"),[,c1,r1,c2,r2]=/^(\w+?)(\d*):([A-Z]+)(\d*)$/.exec(fields);
  const col=s=>[...s].reduce((n,v)=>n*26+v.charCodeAt(0)-64,0);
  return rows[sheet].slice((Number(r1)||1)-1,Number(r2)||undefined).map(r=>r.slice(col(c1)-1,col(c2)));
}
const google={auth:{GoogleAuth:class{}},sheets:()=>({spreadsheets:{values:{
  batchGet:async({ranges})=>{calls.push(...ranges);return {data:{valueRanges:ranges.map(r=>({values:a1(r)}))}};},
  batchGetByDataFilter:async({requestBody:{dataFilters}})=>({data:{valueRanges:dataFilters.map(f=>{
    if(f.a1Range){calls.push(f.a1Range);return {dataFilters:[f],valueRange:{values:a1(f.a1Range)}};}
    const g=f.gridRange,table=tables.find(t=>t.id===g.sheetId);calls.push(g);const values=rows[table?.name??"Events"].slice(g.startRowIndex??0,g.endRowIndex).map(r=>r.slice(g.startColumnIndex??0,g.endColumnIndex));
    return {dataFilters:[f],valueRange:{values}};
  }).reverse()}})
}}})};
globalThis.pdcScaleGoogle=google;
const mocks={googleapis:'export const google=globalThis.pdcScaleGoogle','server-only':'',
  '@/lib/auth-guard':'export const requireViewer=async()=>({ok:true,session:{canEdit:false}}),requireEditor=requireViewer',
  '@/lib/roadmap-database-store':'export const cachedRoadmapDatabase=()=>{throw Error("unexpected")}'};
const hook=registerHooks({resolve(s,c,next){
  if(Object.hasOwn(mocks,s))return {url:'fixture:'+s,shortCircuit:true};
  if(s.startsWith('@/lib/'))return next(new URL('../src/lib/'+s.slice(6)+'.ts',import.meta.url).href,c);
  return next(s,c);
},load(u,c,next){return u.startsWith('fixture:')?{source:mocks[u.slice(8)],format:'module',shortCircuit:true}:next(u,c);}});
const req=await import('../src/app/api/new-requirement/route.ts'),events=await import('../src/app/api/project-milestones/route.ts');
const {readManufactureWeek}=await import('../src/lib/manufacture-sheets.ts');hook.deregister();
const get=async(mod,q)=>{const res=await mod.GET(new Request('https://fixture.invalid/?'+q));assert.equal(res.status,200);return res.json();};
test('2,105 requirements: statistics cover all rows, only page bodies load, and expansion reads the chosen impact',async()=>{
  process.env.ROADMAP_SPREADSHEET_ID='fixture';calls.length=0;
  const first=await get(req,'page=1');assert.equal(first.records.length,50);assert.equal(first.overview.total,size);assert.equal(first.overview.metrics.byStatus.find(([s])=>s==='Pending')[1],size);
  assert.equal(first.pages,43);assert.ok(calls.some(g=>g?.sheetId===750001&&g.startRowIndex===1&&g.endRowIndex===51));assert.ok(!calls.some(c=>c?.sheetId===750002));
  calls.length=0;const last=await get(req,'page=43');assert.equal(last.records.length,5);assert.equal(last.records.at(-1).id,'r2104');assert.deepEqual(calls,[{sheetId:750001,startRowIndex:2101,endRowIndex:2106,endColumnIndex:9}]);
  const detail=await get(req,'id=r2104');assert.equal(detail.assessments.Tech,'Last assessment');assert.ok(calls.some(g=>g?.sheetId===750002&&g.startRowIndex===1&&g.endRowIndex===2));
});
test('project scope applies before pagination and statistics, including an empty selection',async()=>{
  process.env.ROADMAP_SPREADSHEET_ID='fixture';
  const none=await get(req,'page=42&project=');
  assert.equal(none.page,1);assert.equal(none.overview.total,0);assert.deepEqual(none.records,[]);
  assert.deepEqual(none.filterProjects.map(p=>p.id),['p']);
  const scoped=await get(req,'page=1&project=p&project=other&q=last+assessment');
  assert.deepEqual(scoped.records.map(r=>r.id),['r2104']);assert.equal(scoped.overview.total,size);
});
test('keyword search covers all pages and hidden assessments without changing whole-register metrics',async()=>{
  process.env.ROADMAP_SPREADSHEET_ID='fixture';
  const found=await get(req,'page=1&q='+encodeURIComponent('EXAMPLE   last assessment'));
  assert.deepEqual(found.records.map(r=>r.id),['r2104']);assert.equal(found.matchCount,1);assert.equal(found.overview.total,size);
  calls.length=0;
  const many=await get(req,'page=2&q=description+pending');assert.equal(many.records[0].id,'r50');assert.equal(many.matchCount,size);
  const none=await get(req,'page=43&q=does-not-exist');assert.deepEqual(none.records,[]);assert.equal(none.page,1);assert.equal(none.overview.total,size);
  assert.equal(calls.some(c=>c?.sheetId===750002),false);
});
test('events: index omits notes, scattered rows arrive in requested order and oversized page is rejected',async()=>{
  calls.length=0;const index=await get(events,'index=1');assert.equal(index.records.length,size);assert.equal(index.records[0].issue,undefined);
  assert.ok(calls.every(g=>g.endRowIndex===1||g.endColumnIndex-g.startColumnIndex===1));
  calls.length=0;const page=await get(events,'rows=2106,2,3');assert.deepEqual(page.records.map(r=>r.issue),['Body 2104','Body 0','Body 1']);
  assert.equal(calls.length,2);assert.ok(calls.every(g=>g.endRowIndex-g.startRowIndex<=2));
  assert.equal((await events.GET(new Request('https://fixture.invalid/?rows='+Array.from({length:51},(_,i)=>i+2).join(',')))).status,400);
});
test('week lookup reads only matching detail rows and retains sheet row numbers and cross-week duplicate detection',async()=>{
  calls.length=0;const latest=await readManufactureWeek('',false);assert.equal(latest.loadedWeek,'2026 WK45');
  assert.deepEqual(latest.weeks,['2026 WK45','2026 WK44']);assert.equal(latest.reports[0].row,4);assert.equal(latest.reports[0].issues[0].row,4);
  assert.equal(latest.unlinkedIssues[0].linkProblem,'Duplicate report ID');
  assert.ok(!calls.includes("'Top issues'!A2:J2"));assert.ok(!calls.includes("'Weekly Report'!A:AG"));
  calls.length=0;await readManufactureWeek('2026 WK45',false);assert.equal(calls.length,0);
  const older=await readManufactureWeek('2026 WK44',false);assert.equal(older.reports[0].issues[0].values['Issue Description'],'Old');
});
