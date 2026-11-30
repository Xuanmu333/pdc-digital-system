import { randomUUID } from "node:crypto";
import { google,type sheets_v4 } from "googleapis";
import {createReadCache} from "@/lib/read-cache";
import {requirementMetrics,displayRequirementDate,requirementDate,statuses,validDue} from "@/lib/new-requirement";
import { requireEditor, requireViewer } from "@/lib/auth-guard";
import { databaseId as spreadsheetId, dimensions, joinRows, normalizeRow, projectCatalog, tables, validDraft } from "@/lib/new-requirement";

const page="new-requirement";
const api=google.sheets({version:"v4",auth:new google.auth.GoogleAuth({scopes:["https://www.googleapis.com/auth/spreadsheets"]})}).spreadsheets;
async function roadmap(){
  if(!process.env.ROADMAP_SPREADSHEET_ID) throw new Error("Roadmap unavailable");
  const {data}=await api.values.batchGet({spreadsheetId:process.env.ROADMAP_SPREADSHEET_ID,ranges:["Onepage!A:D","Roadmap!A:B","Roadmap!D:D"]});
  return projectCatalog(data.valueRanges?.[0].values??[],data.valueRanges?.[1].values??[],data.valueRanges?.[2]?.values??[]);
}
async function read(headerOnly=false){
  const {data}=await api.values.batchGetByDataFilter({spreadsheetId,requestBody:{valueRenderOption:"UNFORMATTED_VALUE",
    dataFilters:tables.map(t=>({gridRange:{sheetId:t.id,...(headerOnly?{endRowIndex:1}:{})}}))}});
  return tables.map(t=>{
    const rows=data.valueRanges?.find(r=>r.dataFilters?.some(f=>f.gridRange?.sheetId===t.id))?.valueRange?.values??[];
    if(JSON.stringify(rows[0])!==JSON.stringify(t.columns)) throw new Error("Schema mismatch");
    return rows.slice(1);
  });
}
// Read only the columns needed for whole-register statistics and physical row lookup.
// Use stable sheet IDs, including when someone renames a tab in Google Sheets.
async function gridValues(sheetId:number,ranges:sheets_v4.Schema$GridRange[]){
  const key=(r:sheets_v4.Schema$GridRange)=>[r.startRowIndex??0,r.endRowIndex??"",r.startColumnIndex??0,r.endColumnIndex??""].join(":");
  const {data}=await api.values.batchGetByDataFilter({spreadsheetId,requestBody:{valueRenderOption:"UNFORMATTED_VALUE",dataFilters:ranges.map(r=>({gridRange:{sheetId,...r}}))}});
  const result=new Map(data.valueRanges?.flatMap(block=>(block.dataFilters??[]).flatMap(f=>f.gridRange?[[key(f.gridRange),block.valueRange?.values??[]] as const]:[])));
  return ranges.map(r=>{const rows=result.get(key(r));if(!rows)throw new Error("Missing range");return rows;});
}
const catalogCache=createReadCache(30_000,roadmap);
const normalizeSearch=(value:string)=>value.normalize("NFKC").toLowerCase().trim();
// Build only when someone searches. Keep the searchable text on the server.
const searchCache=createReadCache(30_000,async()=>{
  const [[main,impacts],catalog]=await Promise.all([read(),catalogCache.get()]);
  return new Map(joinRows(main.filter(r=>r[0]),impacts.filter(r=>r[0])).map(r=>[r.id,normalizeSearch([
    catalog.names.get(r.projectId),r.from,r.description,r.action,r.status,r.date,r.due,
    ...dimensions.map(dim=>r[dim]?`${dim}: ${r[dim]}`:""),
  ].join("\n"))]));
});
const indexCache=createReadCache(30_000,async()=>{
  const [ids,from,status,header]=await gridValues(tables[0].id,[{endColumnIndex:2},{startColumnIndex:2,endColumnIndex:3},{startColumnIndex:5,endColumnIndex:7},{endRowIndex:1,endColumnIndex:9}]);
  if(JSON.stringify(header?.[0])!==JSON.stringify(tables[0].columns)||ids?.[0]?.[0]!=="requirement_id"||from?.[0]?.[0]!=="requested_by"||status?.[0]?.join()!=="status,requested_on")throw new Error("Schema mismatch");
  const index=ids.flatMap(([id,projectId],i)=>i&&id?[{id:String(id),row:i+1,projectId:String(projectId??""),from:String(from[i]?.[0]??""),status:String(status[i]?.[0]??""),date:displayRequirementDate(status[i]?.[1],"")}]:[]);
  if(new Set(index.map(r=>r.id)).size!==index.length)throw new Error("Duplicate requirement ID");
  return index;
});
const impactIndex=createReadCache(30_000,async()=>{
  const [ids,header]=await gridValues(tables[1].id,[{endColumnIndex:1},{endRowIndex:1,endColumnIndex:3}]);
  if(JSON.stringify(header?.[0])!==JSON.stringify(tables[1].columns)||ids?.[0]?.[0]!=="requirement_id")throw new Error("Schema mismatch");
  const byId=new Map<string,number[]>();
  ids.slice(1).forEach(([id],i)=>{if(id){const key=String(id);if(!byId.has(key))byId.set(key,[]);byId.get(key)!.push(i+2);}});
  return byId;
});
function json(body:unknown){return Response.json(body,{headers:{"Cache-Control":"private, no-store"}});}
async function rowValues(table:typeof tables[number],rows:number[]){
  const spans:{start:number;end:number}[]=[];
  for(const row of rows){const prev=spans.at(-1);if(prev&&prev.end+1===row)prev.end=row;else spans.push({start:row,end:row});}
  if(!spans.length)return [];
  return (await gridValues(table.id,spans.map(s=>({startRowIndex:s.start-1,endRowIndex:s.end,endColumnIndex:table.columns.length})))).flat();
}
export async function GET(req:Request){
  const access=await requireViewer(page);if(!access.ok)return access.response;
  try{
    const params=new URL(req.url).searchParams,id=params.get("id");
    if(id){
      const indices=await impactIndex.get();
      const positions=indices.get(id)??[],rows=await rowValues(tables[1],positions);
      if(rows.length!==positions.length||rows.some(r=>r[0]!==id)){impactIndex.invalidate();throw new Error("Rows moved");}
      const [detail]=joinRows([[id]],rows);
      return json({assessments:Object.fromEntries(dimensions.map(dim=>[dim,detail[dim]]))});
    }
    if(params.has("page")){
      const n=Number(params.get("page"));if(!Number.isSafeInteger(n)||n<1)return Response.json({error:"Invalid page."},{status:400});
      const [index,catalog]=await Promise.all([indexCache.get(),catalogCache.get()]);
      const query=normalizeSearch(params.get("q")??"");
      if(query.length>200)return Response.json({error:"Search is limited to 200 characters."},{status:400});
      const selected=new Set(params.getAll("project"));
      const scoped=selected.size?index.filter(r=>selected.has(r.projectId)):index;
      let matches=scoped;
      if(query){
        const text=await searchCache.get(),terms=query.split(/\s+/);
        matches=scoped.filter(r=>terms.every(term=>text.get(r.id)?.includes(term)));
      }
      const size=50,pages=Math.max(1,Math.ceil(matches.length/size)),page=Math.min(n,pages);
      const slice=matches.slice((page-1)*size,page*size);
      const main=await rowValues(tables[0],slice.map(r=>r.row));
      if(main.length!==slice.length||main.some((r,i)=>r[0]!==slice[i].id)){indexCache.invalidate();throw new Error("Rows moved");}
      const today=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Shanghai",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
      return json({records:joinRows(main,[]).map(r=>({...r,projectName:catalog.names.get(r.projectId)??"Project no longer in Roadmap"})),page,pages,matchCount:matches.length,
        filterProjects:[...new Set(index.map(r=>r.projectId))].map(id=>({id,project:catalog.names.get(id)??"Project no longer in Roadmap",designTeam:"",productFamily:"",launchYear:"",...catalog.metadata.get(id)})).sort((a,b)=>b.launchYear.localeCompare(a.launchYear)||a.project.localeCompare(b.project)),
        overview:{metrics:requirementMetrics(scoped,today),total:scoped.length,today},projects:access.session.canEdit?catalog.options:[],canEdit:access.session.canEdit});
    }
    const [[main,impacts],catalog]=await Promise.all([read(),catalogCache.get()]);
    const records=joinRows(main,impacts).map(r=>({...r,projectName:catalog.names.get(r.projectId)??"Project no longer in Roadmap"}));
    return Response.json({records,projects:access.session.canEdit?catalog.options:[],canEdit:access.session.canEdit},{headers:{"Cache-Control":"private, no-store"}});}
  catch{return Response.json({error:"Unable to load requirements."},{status:502});}
}
export async function POST(req:Request){
  const access=await requireEditor(page);if(!access.ok)return access.response;
  const d=await req.json().catch(()=>null);
  if(!validDraft(d))return Response.json({error:"Project, requester, requirement, status, request date and due date are required. Only due date may be TBD."},{status:400});
  const id=randomUUID();
  const {parent,impacts}=normalizeRow(id,[d.date,d.projectId,d.from,d.description.trim(),...dimensions.map(dim=>d[dim]),d.action,d.status,d.due]);
  try{
    const [catalog]=await Promise.all([roadmap(),read(true)]);
    const project=catalog.options.find(p=>p.value===d.projectId);
    if(!project)return Response.json({error:"This project is not on the Roadmap. Refresh the list and select a current project."},{status:400});
    const requests=[ [parent], impacts ].flatMap((group,i)=>group.length?[{appendCells:{sheetId:tables[i].id,
      rows:group.map(row=>({values:row.map(v=>typeof v==="number"?{userEnteredValue:{numberValue:v},userEnteredFormat:{numberFormat:{type:"DATE",pattern:"yyyy-mm-dd"}}}:v===""?{}:{userEnteredValue:{stringValue:String(v)}})})),
      fields:"userEnteredValue,userEnteredFormat.numberFormat"}}]:[]);
    await api.batchUpdate({spreadsheetId,requestBody:{requests}},{retry:false});
    indexCache.invalidate();impactIndex.invalidate();searchCache.invalidate();
    return Response.json({record:{...joinRows([parent],impacts)[0],projectName:project.label}},{status:201});
  }catch{return Response.json({error:"Save could not be confirmed. Check the list before retrying."},{status:502});}
}

export async function PATCH(req:Request){
  const access=await requireEditor(page);if(!access.ok)return access.response;
  const input=await req.json().catch(()=>null);
  const action=input?.action,due=input?.due,status=input?.status;
  if(due!==undefined&&(!due||typeof due.before!=="string"||typeof due.after!=="string"||!validDue(due.after)))
    return Response.json({error:"Choose a valid due date or TBD."},{status:400});
  if(status!==undefined&&(!status||typeof status.before!=="string"||!statuses.includes(status.after)))
    return Response.json({error:"Choose a valid status."},{status:400});
  if(action!==undefined&&(!action||typeof action.before!=="string"||typeof action.after!=="string"||action.after.length>50000))
    return Response.json({error:"Invalid action and conclusion."},{status:400});
  if(typeof input?.id!=="string"||!input.id.trim()||!Array.isArray(input.changes)||(!input.changes.length&&!action&&!due&&!status)||input.changes.length>dimensions.length)
    return Response.json({error:"Invalid impact changes."},{status:400});
  const changes:{dimension:typeof dimensions[number];before:string;after:string}[]=input.changes;
  if(changes.some(c=>!c||!dimensions.includes(c.dimension)||typeof c.before!=="string"||typeof c.after!=="string"||c.after.length>50000)
    ||new Set(changes.map(c=>c.dimension)).size!==changes.length)return Response.json({error:"Invalid impact changes."},{status:400});
  try{
    const [main,impacts]=await read(),parents=main.filter(r=>r[0]===input.id);
    if(!parents.length)return Response.json({error:"Requirement not found."},{status:404});
    if(parents.length!==1)return Response.json({error:"Duplicate requirement ID."},{status:409});
    const sheetId=tables[1].id,requests:sheets_v4.Schema$Request[]=[];
    const parentStart={sheetId:tables[0].id,rowIndex:main.indexOf(parents[0])+1};
    const [current]=joinRows(parents,[]);
    if((due&&due.before!==current.due)||(status&&status.before!==current.status))
      return Response.json({error:"Due date or status changed. Refresh before editing again."},{status:409});
    if(status)requests.push({updateCells:{start:{...parentStart,columnIndex:tables[0].columns.indexOf("status")},rows:[{values:[{userEnteredValue:{stringValue:status.after}}]}],fields:"userEnteredValue"}});
    if(due){
      const [serial,flag]=requirementDate(due.after);
      requests.push({updateCells:{start:{...parentStart,columnIndex:tables[0].columns.indexOf("due_on")},rows:[{values:[{
        ...(typeof serial==="number"?{userEnteredValue:{numberValue:serial}}:{}),userEnteredFormat:{numberFormat:{type:"DATE",pattern:"yyyy-mm-dd"}}
      }]}],fields:"userEnteredValue,userEnteredFormat.numberFormat"}},{updateCells:{start:{...parentStart,columnIndex:tables[0].columns.indexOf("due_date_status")},
        rows:[{values:[flag?{userEnteredValue:{stringValue:flag}}:{}]}],fields:"userEnteredValue"}});
    }
    if(action){
      const columnIndex=tables[0].columns.indexOf("action_conclusion");
      if(String(parents[0][columnIndex]??"")!==action.before)return Response.json({error:"Action & conclusion changed. Refresh before editing again."},{status:409});
      if(action.before!==action.after)requests.push({updateCells:{start:{sheetId:tables[0].id,rowIndex:main.indexOf(parents[0])+1,columnIndex},
        rows:[{values:[action.after?{userEnteredValue:{stringValue:action.after}}:{}]}],fields:"userEnteredValue"}});
    }
    for(const {dimension,before,after} of changes){
      const matches=impacts.flatMap((r,i)=>r[0]===input.id&&r[1]===dimension?[i]:[]);
      const index=matches[0],current=String(impacts[index]?.[2]??"");
      if(matches.length>1||current!==before)return Response.json({error:"Assessment changed. Refresh before editing again."},{status:409});
      if(after===current)continue;
      if(index!==undefined)requests.push({updateCells:{start:{sheetId,rowIndex:index+1,columnIndex:2},rows:[{values:[after?{userEnteredValue:{stringValue:after}}:{}]}],fields:"userEnteredValue"}});
      else requests.push({appendCells:{sheetId,rows:[{values:[input.id,dimension,after].map(stringValue=>({userEnteredValue:{stringValue}}))}],fields:"userEnteredValue"}});
    }
    if(requests.length)await api.batchUpdate({spreadsheetId,requestBody:{requests}},{retry:false});
    if(status)indexCache.invalidate();
    impactIndex.invalidate();searchCache.invalidate();
    return Response.json({assessments:Object.fromEntries(changes.map(c=>[c.dimension,c.after])),...(action?{action:action.after}:{})});
  }catch{return Response.json({error:"Unable to confirm save. Refresh to check the assessment."},{status:502});}
}
