import './lib/pdc-maintenance-env.mjs';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {google} from 'googleapis';
import {mkdtemp,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {resourceBook,gates} from '../src/lib/project-resource.ts';
registerHooks({resolve(s,c,next){
  if(s==='server-only')return {url:'data:text/javascript,export {}',shortCircuit:true};
  if(s.startsWith('@/'))return next(new URL('../src/'+s.slice(2)+'.ts',import.meta.url).href,c);
  if(s.startsWith('.')&&!/\.(ts|js|mjs)$/.test(s)&&c.parentURL?.includes('/src/lib/'))return next(s+'.ts',c);
  return next(s,c);
}});
const db=process.env.PDC_DATABASE_ID='15SE1GOVjXgeCfgQ6wMROsO8LLncuJwcxiLm-MDAeKOk';
const road=process.env.ROADMAP_SPREADSHEET_ID='1aggq47JEj3cn0ZoV5x-54Azd6XDVKXeDNtfAspt7urQ';
const api=google.sheets({version:'v4',auth:new google.auth.GoogleAuth({scopes:['https://www.googleapis.com/auth/spreadsheets']})}).spreadsheets;
const {readUnifiedDatabase}=await import('../src/lib/unified-database-store.ts');
const {validateDatabase,DATABASE_COLUMNS:cols,databaseSheetId:sid,encodeSchedule,decodeSchedule}=await import('../src/lib/unified-database-model.ts');
const {mergeHardwareMain}=await import('../src/lib/schedule-main.ts');
const {assertProjectWritesAvailable}=await import('../src/lib/project-rename-store.ts');
const read=async(id,ranges)=>(await api.values.batchGet({spreadsheetId:id,ranges,valueRenderOption:'UNFORMATTED_VALUE'})).data.valueRanges.map(r=>r.values);
const source=()=>Promise.all([read(resourceBook,['resource_rosters','resource_milestones']),read(road,['Onepage!A:B'])]);
const save=(path,obj)=>writeFile(path,JSON.stringify(obj),{mode:0o600,flag:'wx'});
const eq=(a,b,reason)=>assert.ok(JSON.stringify(a)===JSON.stringify(b),reason);
const iso=raw=>new Date(raw).toISOString().slice(0,10);
function date(value,note){
  if(Number.isInteger(value)&&value>30000&&value<60000)return iso(Date.UTC(1899,11,30)+value*86400000);
  if(typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&iso(value)===value)return value;
  assert.ok(!value,'Unexpected date encoding');
  // Day-first text is unambiguous only when the first number exceeds 12.
  const d=/^(\d{2})\/(\d{1,2})\/(\d{2})$/.exec(note||'');
  if(d&&+d[1]>12){const v='20'+d[3]+'-'+d[2].padStart(2,'0')+'-'+d[1];if(iso(v)===v)return v;}
  return null;
}
const value=v=>({userEnteredValue:typeof v==='boolean'?{boolValue:v}:typeof v==='number'?{numberValue:v}:{stringValue:v??''}});
async function run(){
  const {data:{sheets}}=await api.get({spreadsheetId:resourceBook,fields:'sheets.properties(sheetId,title)'});
  if(!sheets.some(s=>s.properties.title==='resource_milestones')&&sheets.some(s=>s.properties.sheetId===6101&&s.properties.title==='resource_rosters')){
    console.log('Historical milestone source retired; no POR changes.');return;
  }
  const [src,before]=await Promise.all([source(),readUnifiedDatabase(true)]);
  const [[rosters,legacy],[roadmap]]=src;
  eq(rosters[0],['roster_id','project_id'],'roster schema');eq(legacy[0],['roster_id','milestone','milestone_date','source_note'],'date schema');eq(roadmap[0],['project_id','project_name'],'roadmap schema');
  const ids=new Map(rosters.slice(1)),names=new Map(roadmap.slice(1)),after=structuredClone(before),writes=[],skips=[],groups=new Map(),changed=new Set();
  const requests=[],stamp=new Date().toISOString();
  const update=(t,row,k,val)=>{row[k]=val;requests.push({updateCells:{start:{sheetId:sid(t),rowIndex:after[t].indexOf(row)+1,columnIndex:cols[t].indexOf(k)},rows:[{values:[value(val)]}],fields:'userEnteredValue'}});};
  for(const [r,g,v,n] of legacy.slice(1)){
    const rid=ids.get(r),name=names.get(rid);assert.ok(name&&gates.includes(g),'Unknown source project or gate');
    const p=after.projects.filter(x=>x.project_name===name||x.project_id===rid);assert.ok(p.length===1&&p[0].project_name===name,'Ambiguous project identity: '+name);
    const key=JSON.stringify([p[0].project_id,g]);
    if(!groups.has(key))groups.set(key,{p:p[0],g,dates:new Set(),notes:new Set()});
    const entry=groups.get(key),d=date(v,n);if(d)entry.dates.add(d);else if(n)entry.notes.add(n);
  }
  const newPlans=new Map();let preserved=0;
  for(const {p,g,dates,notes} of groups.values()){
    const name=p.project_name,sch=after.schedules.filter(s=>s.record_type==='project'&&s.project_id===p.project_id);assert.ok(sch.length<=1);
    let point;
    if(sch.length){const lanes=after.timelines.filter(l=>l.schedule_id===sch[0].schedule_id&&(l.domain==='Main'||l.is_main===true||l.name==='Main')&&!JSON.parse(l.style_json||'{}').independentCopy);
      const fields=after.standard_fields.filter(f=>f.category==='Main'&&f.name===g&&!f.retired);assert.equal(fields.length,1);
      const points=after.milestones.filter(m=>m.schedule_id===sch[0].schedule_id&&lanes.length===1&&m.timeline_id===lanes[0].timeline_id&&(m.standard_field_id===fields[0].field_id||(!m.standard_field_id&&m.name===g)));
      if(points.length!==1||points[0].excluded||points[0].hidden){skips.push({name,g,why:'stage not available'});continue;}
      point=points[0];if(point.por_date){preserved++;continue;}
    }
    if(dates.size!==1||[...notes].some(n=>/\d/.test(n))){skips.push({name,g,why:dates.size>1?'conflicting dates':'no single date',dates:[...dates],notes:[...notes]});continue;}
    const [v]=dates;writes.push({name,g,date:v});
    if(point){update('milestones',point,'por_date',v);changed.add(sch[0]);}
    else{if(!newPlans.has(p))newPlans.set(p,{});newPlans.get(p)[g]=v;}
  }
  for(const s of changed){update('schedules',s,'revision',s.revision+1);update('schedules',s,'updated_at',stamp);}
  for(const [p,dates] of newPlans){
    const id='schedule-overview:'+p.project_name;assert.ok(!after.schedules.some(s=>s.schedule_id===id));
    const {plan}=mergeHardwareMain(p.project_name,dates);
    const tables=encodeSchedule({schedule_id:id,project_id:p.project_id,record_type:'project',schedule_name:p.project_name,revision:1,updated_at:stamp},plan);
    for(const [t,rows] of Object.entries(tables))after[t].push(...rows);
  }
  for(const t of ['schedules','timelines','milestones']){
    const added=after[t].slice(before[t].length);if(!added.length)continue;
    // Start immediately after the last record, not after trailing formatted rows.
    requests.push({updateCells:{start:{sheetId:sid(t),rowIndex:before[t].length+1,columnIndex:0},rows:added.map(r=>({values:cols[t].map(k=>value(r[k]))})),fields:'userEnteredValue'}});
  }
  if(requests.length)update('database_meta',after.database_meta[0],'revision',before.database_meta[0].revision+1);
  validateDatabase(after);
  function verify(data){
    for(const w of writes){const p=data.projects.find(p=>p.project_name===w.name),s=data.schedules.find(s=>s.record_type==='project'&&s.project_id===p.project_id);
      const points=decodeSchedule(data,s).timelines.filter(l=>l.isMain||l.scheduleDomain==='Main'||l.name==='Main').flatMap(l=>l.milestones);
      assert.ok(points.some(m=>m.name===w.g&&m.date===w.date),'POR readback mismatch: '+w.name);}
    for(const t of Object.keys(before))for(let i=0;i<before[t].length;i++){const r=before[t][i],row=data[t][i];for(const k of cols[t])if(r[k]!==row[k]){
      assert.ok((t==='database_meta'&&k==='revision')||(t==='schedules'&&['revision','updated_at'].includes(k)&&[...changed].some(s=>s.schedule_id===r.schedule_id))||(t==='milestones'&&k==='por_date'&&!r.por_date&&writes.some(w=>w.g===r.name&&w.date===row[k]&&before.schedules.some(s=>s.schedule_id===r.schedule_id&&s.schedule_name===w.name))),'Unexpected existing field change');}}
    assert.ok(data.milestones.slice(before.milestones.length).every(m=>!m.cwv_date));
  }
  verify(after);
  const tally=Object.fromEntries(gates.map(g=>[g,writes.filter(w=>w.g===g).length]));
  console.log(JSON.stringify({toWrite:writes.length,projects:new Set(writes.map(w=>w.name)).size,newSchedules:newPlans.size,preserved,skips,tally}));
  if(!process.argv.includes('--apply')||!writes.length)return;
  const backup=await mkdtemp(join(tmpdir(),'pdc-hw-por-backfill-'));
  await save(join(backup,'before.json'),before);await save(join(backup,'audit.json'),{writes,skips});
  await assertProjectWritesAvailable();const [fresh,src2]=await Promise.all([readUnifiedDatabase(true),source()]);
  eq(fresh,before,'Database changed; rerun');eq(src2,src,'Source changed; rerun');
  const affected=['schedules','timelines','milestones'];
  const [raw,grid]=await Promise.all([read(db,affected),api.get({spreadsheetId:db,fields:'sheets.properties(sheetId,title,gridProperties.rowCount)'})]);
  affected.forEach((t,i)=>{
    assert.ok(raw[i].length===before[t].length+1 && raw[i].slice(1).every(r=>r[0]),'Non-contiguous rows: '+t);
    const sheet=grid.data.sheets.find(s=>s.properties.sheetId===sid(t))?.properties;
    assert.equal(sheet?.title,t);
    const extra=after[t].length+1-sheet.gridProperties.rowCount;
    if(extra>0)requests.unshift({appendDimension:{sheetId:sid(t),dimension:'ROWS',length:extra}});
  });
  await api.batchUpdate({spreadsheetId:db,requestBody:{requests}},{retry:false});
  const result=await readUnifiedDatabase(true);for(const t of Object.keys(after))eq(result[t].map(r=>cols[t].map(k=>r[k]??'')),after[t].map(r=>cols[t].map(k=>r[k]??'')),'Stored rows differ: '+t);
  validateDatabase(result);verify(result);console.log(JSON.stringify({verified:true,backup}));
}
run().catch(e=>{console.error(e.response?.data?.error?.message||e.message);process.exitCode=1;});
