import "server-only";
import { createProjectTableRead, qualityProjectId } from "./quality-project-reads";
import { createHash } from "node:crypto";
import { google, type sheets_v4 } from "googleapis";
import { loadProjectSchedule } from "./project-schedule-service";
import { timelineDomain } from "./project-schedule";
import { FTY_COLUMNS, FTY_SHEET, FTY_SHEET_ID, TITC_COLUMNS, stagesFor, type MetricKind, type FtyStage, type FtyWeek, makeWeeks, percentOK, stageFromName, validWeeks, weekKey } from "./fty";
const tables={fty:{book:"1Ibviw_l4bBwpftONOHtHLr5HqCbeo_JwWbgMXgDlbz0",title:FTY_SHEET,gid:FTY_SHEET_ID,columns:FTY_COLUMNS},titc:{book:"1g1LBoN6Z7mizaNifGUNow3if5UXKw24YiUbYMSsgUus",title:"titc_weekly",gid:16450231,columns:TITC_COLUMNS}};
const api=google.sheets({version:"v4",auth:new google.auth.GoogleAuth({scopes:["https://www.googleapis.com/auth/spreadsheets"]})}).spreadsheets;
export class FtyError extends Error {constructor(message:string,readonly status:number){super(message);}}
type Stored=FtyWeek&{active:boolean;index:number};
const reads={fty:createProjectTableRead(api,tables.fty.book,[tables.fty.title]),titc:createProjectTableRead(api,tables.titc.book,[tables.titc.title])};
async function snapshot(project:string,kind:MetricKind,fresh=false){
 const {columns}=tables[kind];
 if(fresh)reads[kind].invalidate();
 const [source,schedule]=await Promise.all([qualityProjectId(api,project,fresh).then(async id=>{
   if(!id)throw new FtyError("Choose a Roadmap project.",400);
   return {id,records:(await reads[kind].get(id))[0]};
 }),loadProjectSchedule(project)]);
 const {id,records}=source;
 if(JSON.stringify(records[0])!==JSON.stringify(columns)) throw Error("Unexpected FTY schema");
 const stored:Stored[]=[];
 records.forEach((r,index)=>{if(r[0]!==id)return;
  const stage=r[1] as FtyStage;const target=r[3]===""||r[3]==null?null:r[3],cwv=r[4]===""||r[4]==null?null:r[4];
  const ratio=(i:number)=>r[i]===""||r[i]==null?null:r[i];const active=r[columns.indexOf("active")];
  if(!stagesFor(kind).includes(stage)||!Number.isInteger(r[2])||!percentOK(target)||!percentOK(cwv)||typeof active!=="boolean"||(kind==="titc"&&(!percentOK(ratio(5))||!percentOK(ratio(6)))))throw Error("Invalid stored FTY record");
  stored.push({stage,week:r[2],target,cwv,active,index,...(kind==="titc"?{tcTarget:ratio(5),tcCwv:ratio(6)}:{})});});
 if(new Set(stored.map(weekKey)).size!==stored.length)throw Error("Duplicate FTY week");
 const used=new Set<FtyStage>(stored.map(r=>r.stage));
 for(const lane of schedule.plan.timelines.filter(l=>timelineDomain(l)==="Main"))for(const m of lane.milestones){
  if(m.scheduleExcluded||m.standardHidden||!m.standardFieldId)continue;
  const field=schedule.library.catalog.Main.find(f=>!f.retired&&f.id===m.standardFieldId);
  if(field){const stage=[field.name,...field.aliases].map(name=>stageFromName(name,kind)).find(Boolean);if(stage)used.add(stage);}
 }
 const stages=stagesFor(kind).filter(s=>used.has(s)),rows=makeWeeks(stages,stored,kind);
 const version=createHash("sha256").update(JSON.stringify([id,stored,stages])).digest("hex");
 return {id,stored,data:{version,stages,rows}};
}
export async function readFty(project:string,kind:MetricKind="fty"){return (await snapshot(project,kind)).data;}
let pending:Promise<unknown>=Promise.resolve();
export function saveFty(project:string,version:string,input:unknown,kind:MetricKind="fty"){
 const {book,gid}=tables[kind];
 const run=async()=>{
  const {id,stored,data}=await snapshot(project,kind,true);
  if(version!==data.version)throw new FtyError("The project changed. Reload before saving.",409);
  if(!validWeeks(input,data.stages,kind))throw new FtyError("Check stages, weeks and percentages (0–100%).",400);
  const incoming=new Map(input.map(r=>[weekKey(r),r])),prior=new Map(stored.map(r=>[weekKey(r),r]));
  const keys=new Set([...data.rows.map(weekKey),...incoming.keys()]),base=new Map(data.rows.map(r=>[weekKey(r),r]));
  const requests:sheets_v4.Schema$Request[]=[],append:sheets_v4.Schema$RowData[]=[];
  for(const key of keys){
   const row=incoming.get(key),old=prior.get(key),r=row??base.get(key)!;
   if(old&&old.active===!!row&&(!row||old.target===row.target&&old.cwv===row.cwv&&old.tcTarget===row.tcTarget&&old.tcCwv===row.tcCwv))continue;
   const cell=(v:number|null|undefined)=>v==null?{}:{userEnteredValue:{numberValue:v}};
   const metrics=[cell(row?.target),cell(row?.cwv),...(kind==="titc"?[cell(row?.tcTarget),cell(row?.tcCwv)]:[]),{userEnteredValue:{boolValue:!!row}}];
   if(old)requests.push({updateCells:{start:{sheetId:gid,rowIndex:old.index,columnIndex:3},rows:[{values:metrics}],fields:"userEnteredValue"}});
   else append.push({values:[{userEnteredValue:{stringValue:id}},{userEnteredValue:{stringValue:r.stage}},cell(r.week),...metrics]});
  }
  if(append.length)requests.push({appendCells:{sheetId:gid,rows:append,fields:"userEnteredValue"}});
  if(requests.length)try{await api.batchUpdate({spreadsheetId:book,requestBody:{requests}},{retry:false});}finally{reads[kind].invalidate();}
  return (await snapshot(project,kind)).data;
 };
 const result=pending.then(run);pending=result.catch(()=>{});return result;
}
