import "server-only";
import { createProjectTableRead, qualityProjectId } from "./quality-project-reads";
import { createReadCache } from "./read-cache";
import { createHash } from "node:crypto";
import { google, type sheets_v4 } from "googleapis";
import { loadProjectSchedule } from "./project-schedule-service";
import { timelineDomain } from "./project-schedule";
import { ALT_BOOK, ALT_PRODUCT_TABLE, ALT_ROW_TABLE, ALT_STAGES, ALT_TABLES, altResultValue, resultKey, resultRuleName, sameStandardLibrary, standardCaseRows, type AltData, type AltTest } from "./alt-dvt";

const tables=[...ALT_TABLES,ALT_PRODUCT_TABLE,ALT_ROW_TABLE];
const sheets=google.sheets({version:"v4",auth:new google.auth.GoogleAuth({scopes:["https://www.googleapis.com/auth/spreadsheets"]})}).spreadsheets;
export class AltError extends Error { constructor(message:string,readonly status=400){super(message);} }
type Cell=string|number|boolean;
const optionalRows=createReadCache(30_000,async()=>{
  const {data}=await sheets.get({spreadsheetId:ALT_BOOK,fields:"sheets(properties(title))"});
  return data.sheets?.some(s=>s.properties?.title===ALT_ROW_TABLE.name)??false;
});
const catalog=createReadCache(30_000,async()=>{
  const {data}=await sheets.values.batchGet({spreadsheetId:ALT_BOOK,ranges:[tables[0].name,ALT_PRODUCT_TABLE.name],valueRenderOption:"UNFORMATTED_VALUE"});
  return data.valueRanges?.map(t=>t.values??[])??[];
});
const baseTables=tables.slice(1,4).map(t=>t.name);
const base=createProjectTableRead(sheets,ALT_BOOK,baseTables);
const extended=createProjectTableRead(sheets,ALT_BOOK,[...baseTables,ALT_ROW_TABLE.name]);
function invalidate(){optionalRows.invalidate();catalog.invalidate();base.invalidate();extended.invalidate();}
async function snapshot(project:string,fresh=false){
  if(fresh)invalidate();
  const [source,library,schedule]=await Promise.all([
    Promise.all([qualityProjectId(sheets,project,fresh),optionalRows.get()]).then(async ([id,hasRows])=>{
      if(!id)throw new AltError("Choose a Roadmap project.");
      return {id,hasRows,rows:await (hasRows?extended:base).get(id)};
    }),catalog.get(),loadProjectSchedule(project)
  ]);
  const {id,hasRows,rows}=source,raw=[library[0],...rows.slice(0,3),library[1],rows[3]];
  const grid=tables.map((t,i)=>{if(t===ALT_ROW_TABLE&&!hasRows)return [];if(JSON.stringify(raw[i]?.[0])!==JSON.stringify(t.columns))throw Error("Unexpected ALT/DVT schema");return raw[i].slice(1) as Cell[][];});
  const productTypes=new Map(grid[4].map(r=>[r[0],String(r[1])]));
  const tests:AltTest[]=grid[0].filter(r=>!r[1]||r[1]===id).map(r=>({id:String(r[0]),...(!r[1]&&productTypes.has(r[0])?{productType:productTypes.get(r[0])}:{}),category:String(r[2]),standard:String(r[3]),name:String(r[4]),source:r[1]?"custom":"standard"}));
  const selected=grid[1].filter(r=>r[0]===id&&r[2]===true).map(r=>String(r[1]));
  const caseRows=grid[5].filter(r=>r[0]===id).map(r=>({id:String(r[1]),caseId:String(r[2]),note:String(r[3]??"")}));
  const suppliers:AltData["suppliers"]=Object.fromEntries(grid[2].filter(r=>r[0]===id).map(r=>[r[1],Number(r[2])]));
  const results:AltData["results"]=Object.fromEntries(grid[3].filter(r=>r[0]===id&&r[4]!=null&&r[4]!=="").map(r=>[resultKey(String(r[1]),String(r[2]),Number(r[3])),r[4] as string|number]));
  const used=new Set<string>();
  for(const lane of schedule.plan.timelines.filter(l=>timelineDomain(l)==="Main"))for(const p of lane.milestones){
    if(p.standardHidden||p.scheduleExcluded)continue;
    const field=schedule.library.catalog.Main.find(f=>!f.retired&&f.id===p.standardFieldId);
    if(field){
      const stage=[field.name,...field.aliases].map(s=>s.toUpperCase().replace(/\s/g,"")).find(s=>ALT_STAGES.includes(s));
      if(stage)used.add(stage);
    }
  }
  const stages=ALT_STAGES.filter(s=>used.has(s));
  const projectType=schedule.category==="Phone"?"Phone":schedule.family;
  const version=createHash("sha256").update(JSON.stringify([id,tests,selected,suppliers,results,stages,projectType,...(caseRows.length?[caseRows]:[])])).digest("hex");
  return {id,grid,hasRows,data:{version,tests,caseRows,stages,selected,suppliers,results,projectType}};
}
export async function readAlt(project:string){return (await snapshot(project)).data;}
let pending:Promise<unknown>=Promise.resolve();
export function saveAlt(project:string, draft:AltData, canEditLibrary:boolean){
  const run=async()=>{
    const {id,grid,data,hasRows}=await snapshot(project,true);
    if(draft.version!==data.version)throw new AltError("This project changed. Reopen it before saving.",409);
    if(!Array.isArray(draft.tests)||!Array.isArray(draft.selected)||!draft.suppliers||!draft.results)throw new AltError("Invalid test matrix.");
    const known=new Map(data.tests.map(t=>[t.id,t.name])),all=new Set(grid[0].map(r=>r[0])),sel=new Set(draft.selected);
    const requests:sheets_v4.Schema$Request[]=[],appends:Cell[][][]=tables.map(()=>[]);
    function cells(row:Cell[]){return row.map(v=>({userEnteredValue:typeof v==="number"?{numberValue:v}:typeof v==="boolean"?{boolValue:v}:{stringValue:v}}));}
    function upsert(t:number,row:Cell[],keyLen:number){
      const index=grid[t].findIndex(old=>old&&row.slice(0,keyLen).every((v,j)=>old[j]===v));
      if(index<0)appends[t].push(row);
      else if(row.some((v,j)=>v!==(grid[t][index][j]??"")))requests.push({updateCells:{start:{sheetId:tables[t].gid,rowIndex:index+1,columnIndex:keyLen},rows:[{values:cells(row.slice(keyLen))}],fields:"userEnteredValue"}});
    }
    if(!sameStandardLibrary(data.tests,draft.tests)){
      if(!canEditLibrary)throw new AltError("Only the owner can edit the shared standard library.",403);
      const shared=standardCaseRows(data.tests,draft.tests);
      if(!shared)throw new AltError("Keep every standard case and enter its category, standard and name.");
      for(const row of shared){
        if(!known.has(row[0])&&all.has(row[0]))throw new AltError("Duplicate test ID.");
        known.set(row[0],row[4]);
      }
      const standardIds=new Set(shared.map(row=>row[0]));
      for(const test of draft.tests)if(standardIds.has(test.id)&&test.productType!==undefined){
        if(typeof test.productType!=="string"||!test.productType.trim()||test.productType.trim().length>80)throw new AltError("Enter a product type (up to 80 characters).");
        upsert(4,[test.id,test.productType.trim()],1);
      }
      let nextStandard=0;
      grid[0].forEach((old,index)=>{
        if(old[1])return; // Only replace shared slots; never move another project's custom row.
        const row=shared[nextStandard++];
        if(row.some((v,i)=>v!==old[i]))requests.push({updateCells:{start:{sheetId:ALT_TABLES[0].gid,rowIndex:index+1,columnIndex:0},rows:[{values:cells(row)}],fields:"userEnteredValue"}});
      });
      appends[0].push(...shared.slice(nextStandard));
    }
    for(const t of draft.tests)if(!known.has(t.id)){
      if(!/^custom-[a-f0-9-]{36}$/.test(t.id)||all.has(t.id)||![t.category,t.standard,t.name].every(v=>typeof v==="string"&&v.trim()&&v.length<=500))throw new AltError("Enter a category, standard and test item.");
      appends[0].push([t.id,id,t.category.trim(),t.standard.trim(),t.name.trim()]);known.set(t.id,t.name.trim());all.add(t.id);
    }
    const rows=draft.caseRows??data.caseRows,parents=new Map<string,string>(),notes=new Set<string>(),existing=new Map(data.caseRows.map(r=>[r.id,r.caseId]));
    if(!Array.isArray(rows))throw new AltError("Invalid case rows.");
    for(const row of rows){
      if(!row||!known.has(row.caseId)||typeof row.note!=="string"||row.note.length>120||parents.has(row.id))throw new AltError("Invalid case row or note.");
      const original=row.id===row.caseId,note=row.note.trim();
      if((existing.has(row.id)&&existing.get(row.id)!==row.caseId)||(!original&&(!/^row-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(row.id)||!note||all.has(row.id))))throw new AltError("Choose a test and enter a note for each additional row.");
      const key=JSON.stringify([row.caseId,note.toLowerCase()]);
      if(notes.has(key))throw new AltError("Use different notes for rows of the same testing item.");
      parents.set(row.id,row.caseId);notes.add(key);
      if(note||existing.has(row.id))upsert(5,[id,row.id,row.caseId,note],2);
    }
    if([...existing.keys()].some(k=>!parents.has(k)))throw new AltError("Reopen the project to keep its existing case rows.",409);
    if(!hasRows&&appends[5].length){
      requests.unshift({addSheet:{properties:{sheetId:ALT_ROW_TABLE.gid,title:ALT_ROW_TABLE.name,gridProperties:{frozenRowCount:1}}}});
      appends[5].unshift([...ALT_ROW_TABLE.columns]);
    }
    if(sel.size!==draft.selected.length||draft.selected.some(k=>!known.has(k)&&!parents.has(k)))throw new AltError("Unknown or duplicate test.");
    for(const k of new Set([...sel,...data.selected]))if(sel.has(k)!==data.selected.includes(k))upsert(1,[id,k,sel.has(k)],2);
    for(const [s,count] of Object.entries(draft.suppliers))if(count!==data.suppliers[s]){
      if(!data.stages.includes(s)||!Number.isInteger(count)||count<0||count>99)throw new AltError("Choose a valid supplier count for a scheduled stage.");
      upsert(2,[id,s,count],2);
    }
    for(const [key,v] of Object.entries(draft.results))if(v!==data.results[key]){
      let parts;try{parts=JSON.parse(key);}catch{throw new AltError("Invalid result.");}
      if(!Array.isArray(parts)||parts.length!==3)throw new AltError("Invalid result.");
      const [test,stage,rank]=parts;
      if(!sel.has(test)||!data.stages.includes(stage)||!Number.isInteger(rank)||rank<1||rank>(draft.suppliers[stage]??0))throw new AltError("Invalid test or supplier.");
      const base=parents.get(test)??test;
      const value=altResultValue(resultRuleName({id:base,name:known.get(base)!}),v);
      if(value===null)throw new AltError("Enter a number for ALT2019 or select a listed verdict for other tests.");
      upsert(3,[id,test,stage,rank,value],4);
    }
    appends.forEach((rows,t)=>{if(rows.length)requests.push({appendCells:{sheetId:tables[t].gid,rows:rows.map(row=>({values:cells(row)})),fields:"userEnteredValue"}});});
    if(requests.length)try{await sheets.batchUpdate({spreadsheetId:ALT_BOOK,requestBody:{requests}},{retry:false});}finally{invalidate();}
    return readAlt(project);
  };
  const result=pending.then(run);pending=result.catch(()=>{});return result;
}
