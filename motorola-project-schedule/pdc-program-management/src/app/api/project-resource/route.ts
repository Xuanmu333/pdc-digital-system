import {randomUUID} from "node:crypto";
import {requireEditor,requireViewer} from "@/lib/auth-guard";
import {getFunctionSheets} from "@/lib/function-data-sheets";
import {projectCatalog} from "@/lib/new-requirement";
import {createReadCache} from "@/lib/read-cache";
import {resourceBook,resourceTables,gates,roles,draftValid,rosterRows} from "@/lib/project-resource";
import type {sheets_v4} from "googleapis";
import {loadProjectSchedule} from "@/lib/project-schedule-service";
import {isPrimaryHw,findStandard} from "@/lib/project-schedule";

const page="function-project-resource";
// The third migrated table is an archive, not a runtime date source.
const rosterTables=resourceTables.slice(0,2);
const sheets=()=>getFunctionSheets().spreadsheets;
async function roadmap(){
  const spreadsheetId=process.env.ROADMAP_SPREADSHEET_ID;
  if(!spreadsheetId)throw new Error("Roadmap unavailable");
  const {data}=await sheets().values.batchGet({spreadsheetId,ranges:["Onepage!A:D","Roadmap!A:B","Roadmap!D:D"]});
  return projectCatalog(data.valueRanges?.[0]?.values??[],data.valueRanges?.[1]?.values??[],data.valueRanges?.[2]?.values??[]);
}
const catalog=createReadCache(30_000,roadmap);
async function grid(headersOnly=false){
  const {data}=await sheets().values.batchGetByDataFilter({spreadsheetId:resourceBook,requestBody:{valueRenderOption:"UNFORMATTED_VALUE",
    dataFilters:rosterTables.map(t=>({gridRange:{sheetId:t.id,...(headersOnly?{endRowIndex:1}:{})}}))}});
  return rosterTables.map(t=>{
    const rows=data.valueRanges?.find(r=>r.dataFilters?.some(f=>f.gridRange?.sheetId===t.id))?.valueRange?.values;
    if(JSON.stringify(rows?.[0])!==JSON.stringify(t.columns))throw new Error("Unexpected resource schema");
    return rows!.slice(1);
  });
}
const register=createReadCache(45_000,()=>grid());
const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
export async function GET(req:Request){
  const access=await requireViewer(page);if(!access.ok)return access.response;
  try{
    const id=new URL(req.url).searchParams.get("roster");
    const [main,people]=await register.get();
    if(id){
      const roster=main.find(r=>r[0]===id);
      if(!roster)return json({error:"Roster not found."},404);
      const name=(await catalog.get()).names.get(roster[1]);
      const dates:Record<string,string>={};
      if(name){
        const {plan,library}=await loadProjectSchedule(name);
        const points=plan.timelines.filter(isPrimaryHw).flatMap(l=>l.milestones)
          .filter(p=>!p.standardHidden&&!p.scheduleExcluded);
        for(const gate of gates){
          const field=findStandard(library.catalog,"Main",gate);
          const point=points.find(p=>(field&&p.standardFieldId===field.id)||p.name.trim().toLowerCase()===gate.toLowerCase());
          if(point?.date)dates[gate]=point.date;
        }
      }
      return json({assignments:Object.fromEntries(people.filter(r=>r[0]===id).map(([,role,v])=>[role,v])),dates});
    }
    const projects=await catalog.get();
    return json({rosters:main.map(([id,projectId])=>({id,projectId,...projects.metadata.get(projectId),name:projects.names.get(projectId)??"Unavailable Roadmap project"})),
      projects:access.session.canEdit?projects.options:[],canEdit:access.session.canEdit});
  }catch{return json({error:"Unable to load the project roster. Please retry."},502);}
}
export async function POST(req:Request){
  const access=await requireEditor(page);if(!access.ok)return access.response;
  const d=await req.json().catch(()=>null);
  if(!draftValid(d))return json({error:"Select a project and fill at least one role."},400);
  try{
    const [projects]=await Promise.all([roadmap(),grid(true)]);
    if(!projects.options.some(p=>p.value===d.projectId))return json({error:"Select a current Roadmap project."},400);
    const id=randomUUID(),groups=rosterRows(id,d);
    await sheets().batchUpdate({spreadsheetId:resourceBook,requestBody:{requests:groups.flatMap((group,i)=>group.length?[{appendCells:{
      sheetId:rosterTables[i].id,fields:"userEnteredValue",rows:group.map(row=>({values:row.map(v=>({userEnteredValue:{stringValue:v}}))}))}}]:[])}},{retry:false});
    register.invalidate();return json({id},201);
  }catch{return json({error:"Save could not be confirmed. Refresh the roster before retrying."},502);}
}

export async function PATCH(req:Request){
  const access=await requireEditor(page);if(!access.ok)return access.response;
  const input=await req.json().catch(()=>null);
  const {id,before}=input??{};
  if(typeof id!=="string"||!id||!before||typeof before!=="object"||Array.isArray(before)||!draftValid(input))
    return json({error:"Choose an existing roster and fill at least one role."},400);
  try{
    const [main,people]=await grid(),matches=main.filter(r=>r[0]===id);
    if(!matches.length)return json({error:"Roster not found."},404);
    if(matches.length!==1||matches[0][1]!==input.projectId)return json({error:"Roster changed. Refresh before editing."},409);
    const sheetId=resourceTables[1].id,requests:sheets_v4.Schema$Request[]=[];
    for(const role of roles){
      const entries=people.flatMap(([key,label,value],i)=>key===id&&label===role?[{row:i+1,value:String(value??"")}]:[]);
      const original=before[role]??"",next=(input.assignments[role]??"").trim();
      if(entries.length>1||(entries[0]?.value??"")!==original)return json({error:"This roster changed. Refresh before editing again."},409);
      if(next===original)continue;
      if(entries[0])requests.push({updateCells:{start:{sheetId,rowIndex:entries[0].row,columnIndex:2},fields:"userEnteredValue",
        rows:[{values:[next?{userEnteredValue:{stringValue:next}}:{}]}]}});
      else requests.push({appendCells:{sheetId,fields:"userEnteredValue",rows:[{values:[id,role,next].map(stringValue=>({userEnteredValue:{stringValue}}))}]}});
    }
    if(requests.length)await sheets().batchUpdate({spreadsheetId:resourceBook,requestBody:{requests}},{retry:false});
    register.invalidate();return json({id,assignments:Object.fromEntries(rosterRows(id,input)[1].map(([,role,value])=>[role,value]))});
  }catch{return json({error:"Save could not be confirmed. Refresh the roster before retrying."},502);}
}
