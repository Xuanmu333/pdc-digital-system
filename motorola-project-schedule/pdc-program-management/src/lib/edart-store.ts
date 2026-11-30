import "server-only";
import { createProjectTableRead, qualityProjectId } from "./quality-project-reads";
import { createHash } from "node:crypto";
import { google, type sheets_v4 } from "googleapis";
import { loadProjectSchedule } from "./project-schedule-service";
import { timelineDomain } from "./project-schedule";
import { TITC_STAGES, stageFromName } from "./fty";
import { EDART_BOOK, EDART_TABLES, rateKey, validEdits, type DartData, type Rates } from "./edart";

const api=google.sheets({version:"v4",auth:new google.auth.GoogleAuth({scopes:["https://www.googleapis.com/auth/spreadsheets"]})}).spreadsheets;
export class DartError extends Error {constructor(message:string,readonly status=400){super(message);}}
const reads=createProjectTableRead(api,EDART_BOOK,EDART_TABLES.map(t=>t.name));
async function snapshot(project:string,fresh=false) {
  if(fresh)reads.invalidate();
  const [source,schedule]=await Promise.all([qualityProjectId(api,project,fresh).then(async id=>{
    if(!id)throw new DartError("Choose a Roadmap project.");
    return {id,grids:await reads.get(id)};
  }),loadProjectSchedule(project)]);
  const {id,grids}=source,used=new Set<string>();
  for(const lane of schedule.plan.timelines.filter(l=>timelineDomain(l)==="Main"))for(const m of lane.milestones){
    if(m.standardHidden||m.scheduleExcluded)continue;
    const f=schedule.library.catalog.Main.find(f=>!f.retired&&f.id===m.standardFieldId);
    if(f){const s=[f.name,...f.aliases].map(n=>stageFromName(n,"titc")).find(Boolean);if(s)used.add(s);}
  }
  const stages=TITC_STAGES.filter(s=>used.has(s)), weeks:Record<string,number>=Object.fromEntries(stages.map(s=>[s,4])), rates:Record<string,Rates>={};
  const indices=EDART_TABLES.map((t,i)=>{
    const grid=grids[i];
    if(JSON.stringify(grid[0])!==JSON.stringify(t.columns))throw Error("Unexpected eDart schema.");
    const idx=new Map<string,number>();
    grid.forEach((r,n)=>{
      if(r[0]!==id||!stages.includes(r[1]))return;
      const key=i?rateKey(r[1],r[2],r[3]):String(r[1]);
      if(idx.has(key))throw Error("Duplicate eDart record.");
      idx.set(key,n);
      if(i===0)weeks[key]=r[2];else rates[key]={target:r[4]===""?null:r[4]??null,cwv:r[5]===""?null:r[5]??null};
    });
    return idx;
  });
  if(!validEdits(stages,weeks,{})||!validEdits(stages,Object.fromEntries(stages.map(s=>[s,99])),rates))throw Error("Invalid eDart records.");
  const version=createHash("sha256").update(JSON.stringify([id,stages,weeks,rates])).digest("hex");
  return {id,indices,data:{version,stages,weeks,rates} satisfies DartData};
}
export async function readDart(project:string){return (await snapshot(project)).data;}
let queue:Promise<unknown>=Promise.resolve();
export function saveDart(project:string,version:string,weeks:Record<string,number>,edits:Record<string,Rates>){
  const run=async()=>{
    const {id,indices,data}=await snapshot(project,true);
    if(version!==data.version)throw new DartError("This project changed. Reload before saving.",409);
    if(!validEdits(data.stages,weeks,edits))throw new DartError("Check the stage, week, function and percentage.");
    const requests:sheets_v4.Schema$Request[]=[],append:sheets_v4.Schema$RowData[][]=[[],[]];
    function write(i:number,key:string,identity:(string|number)[],metrics:(number|null)[]){
      const sheetId=EDART_TABLES[i].gid,n=indices[i].get(key);
      const cells=(v:(number|string|null)[])=>v.map(x=>x===null?{}:{userEnteredValue:typeof x==="number"?{numberValue:x}:{stringValue:x}});
      if(n!==undefined)requests.push({updateCells:{start:{sheetId,rowIndex:n,columnIndex:identity.length},rows:[{values:cells(metrics)}],fields:"userEnteredValue"}});
      else append[i].push({values:cells([...identity,...metrics])});
    }
    for(const s of data.stages)if(weeks[s]!==data.weeks[s])write(0,s,[id,s],[weeks[s]]);
    for(const [key,r] of Object.entries(edits)){
      const old=data.rates[key];if((old?.target??null)===r.target&&(old?.cwv??null)===r.cwv)continue;
      const [s,w,f]=key.split(":");write(1,key,[id,s,Number(w),f],[r.target,r.cwv]);
    }
    append.forEach((rows,i)=>{if(rows.length)requests.push({appendCells:{sheetId:EDART_TABLES[i].gid,rows,fields:"userEnteredValue"}});});
    if(requests.length)try{await api.batchUpdate({spreadsheetId:EDART_BOOK,requestBody:{requests}},{retry:false});}finally{reads.invalidate();}
    return (await snapshot(project)).data;
  };
  const next=queue.then(run);queue=next.catch(()=>{});return next;
}
