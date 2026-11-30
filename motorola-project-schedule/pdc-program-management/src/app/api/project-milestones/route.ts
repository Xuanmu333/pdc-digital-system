import { google, type sheets_v4 } from "googleapis";
import { randomUUID } from "node:crypto";
import { cachedRoadmapDatabase } from "@/lib/roadmap-database-store";
import { requireEditor, requireViewer } from "@/lib/auth-guard";
import {createReadCache} from "@/lib/read-cache";
import {projectCatalog} from "@/lib/new-requirement";
import { eventPageSize, type EventIndexRow, columns, dateText, fields, validChanges, validRecord, type Field, type Milestone } from "@/lib/project-milestones";

const page = "project-milestones";
const spreadsheetId = "18BOV7jA-ZDX44LWufXHyaOqKdxZKrEJ_tTJLzsdDWk0";
const sheetId = 740001;
const sheets = google.sheets({ version: "v4", auth: new google.auth.GoogleAuth({ scopes: ["https://www.googleapis.com/auth/spreadsheets"] }) });

async function readGrid(headerOnly = false) {
  const response = await sheets.spreadsheets.values.batchGetByDataFilter({
    spreadsheetId, requestBody: { valueRenderOption: "UNFORMATTED_VALUE", dataFilters: [{gridRange: { sheetId, ...(headerOnly ? {endRowIndex:1} : {}) }}] },
  });
  const [header = [], ...rows] = response.data.valueRanges?.[0]?.valueRange?.values ?? [];
  const indices = fields.map(key => header.findIndex(value => String(value).trim() === columns[key]));
  if (header[0] !== "event_id" || header[1] !== "roadmap_project_id" || indices.includes(-1)) throw new Error("Unexpected event columns");
  return { rows, indices };
}
function recordFromRow(row:unknown[],indices:number[]) {
  return {id:String(row[0]??""),...Object.fromEntries(fields.map((key,i)=>[key,key==="date"?dateText(row[indices[i]]):String(row[indices[i]]??"").trim()])) as Milestone};
}
async function projectId(name:string) {
  const roadmapId=process.env.ROADMAP_SPREADSHEET_ID;
  if(!roadmapId) throw new Error("Roadmap unavailable");
  const {data}=await cachedRoadmapDatabase(sheets,roadmapId,"Roadmap");
  const id=data?.projects.find(row=>row.project_name===name)?.project_id;
  return id && data?.entries.some(entry=>entry.project_id===id) ? id : null;
}
function cell(key:Field,value:string):sheets_v4.Schema$CellData {
  return key==="date" ? {userEnteredValue:{numberValue:(Date.parse(value)-Date.UTC(1899,11,30))/86400000},userEnteredFormat:{numberFormat:{type:"DATE",pattern:"yyyy-mm-dd"}}} : {userEnteredValue:{stringValue:value.trim()}};
}
const catalog=createReadCache(30_000,async()=>{
  const {indices}=await readGrid(true);
  const keys=["project","date","category"] as const;
  const cols=[0,1,...keys.map(k=>indices[fields.indexOf(k)])];
  const {data}=await sheets.spreadsheets.values.batchGetByDataFilter({spreadsheetId,requestBody:{valueRenderOption:"UNFORMATTED_VALUE",
    dataFilters:cols.map(c=>({gridRange:{sheetId,startRowIndex:1,startColumnIndex:c,endColumnIndex:c+1}}))}});
  const arrays=cols.map(c=>data.valueRanges?.find(v=>v.dataFilters?.some(f=>(f.gridRange?.startColumnIndex??0)===c))?.valueRange?.values??[]);
  const rows:EventIndexRow[]=[];
  for(let i=0;i<Math.max(...arrays.map(a=>a.length));i++){
    const [id,projectId,project,date,category]=arrays.map(a=>a[i]?.[0]??"");
    if(id||project||date||category)rows.push({row:i+2,id:String(id),projectId:String(projectId).trim(),project:String(project).trim(),date:dateText(date),category:String(category).trim()});
  }
  return {indices,rows};
});
const roadmapFilters=createReadCache(30_000,async()=>{
  const spreadsheetId=process.env.ROADMAP_SPREADSHEET_ID;
  if(!spreadsheetId)throw new Error("Roadmap unavailable");
  const {data}=await sheets.spreadsheets.values.batchGet({spreadsheetId,ranges:["Onepage!A:D","Roadmap!A:B","Roadmap!D:D"]});
  const ranges=data.valueRanges??[];
  return projectCatalog(ranges[0]?.values??[],ranges[1]?.values??[],ranges[2]?.values??[]);
});
export async function GET(request:Request) {
  const access = await requireViewer(page);
  if (!access.ok) return access.response;
  try {
    const params=new URL(request.url).searchParams;
    const reply=(body:unknown)=>Response.json(body,{headers:{"Cache-Control":"private, no-store"}});
    if(params.has("index"))return reply({records:(await catalog.get()).rows,canEdit:access.session.canEdit});
    if(params.has("projectFilters")){
      const [{rows},roadmap]=await Promise.all([catalog.get(),roadmapFilters.get()]);
      const byName=new Map([...roadmap.names].map(([id,name])=>[name,id]));
      const projects=new Map(rows.map(r=>{
        const id=r.projectId||"name:"+r.project, lookup=r.projectId||byName.get(r.project)||"";
        return [id,{id,project:roadmap.names.get(lookup)||r.project||"Uncategorized",designTeam:"",productFamily:"",launchYear:"",...roadmap.metadata.get(lookup)}];
      }));
      return reply({projects:[...projects.values()].sort((a,b)=>b.launchYear.localeCompare(a.launchYear)||a.project.localeCompare(b.project))});
    }
    if(params.has("rows")){
      const rows=(params.get("rows")??"").split(",").map(Number);
      if(!rows.length||rows.length>eventPageSize||new Set(rows).size!==rows.length||rows.some(r=>!Number.isSafeInteger(r)||r<2))
        return Response.json({error:"Invalid event page."},{status:400});
      const {indices}=await catalog.get();
      const sorted=[...rows].sort((a,b)=>a-b),spans:{start:number;end:number}[]=[];
      for(const row of sorted){const last=spans.at(-1);if(last&&last.end+1===row)last.end=row;else spans.push({start:row,end:row});}
      const {data}=await sheets.spreadsheets.values.batchGetByDataFilter({spreadsheetId,requestBody:{valueRenderOption:"UNFORMATTED_VALUE",
        dataFilters:spans.map(s=>({gridRange:{sheetId,startRowIndex:s.start-1,endRowIndex:s.end}}))}});
      const records=new Map<number,ReturnType<typeof recordFromRow>>();
      for(const block of data.valueRanges??[]){
        const start=block.dataFilters?.[0]?.gridRange?.startRowIndex;if(start==null)throw new Error("Missing row position");
        (block.valueRange?.values??[]).forEach((r,i)=>records.set(start+1+i,recordFromRow(r,indices)));
      }
      return reply({records:rows.map(n=>records.get(n)??null)});
    }
    const { rows, indices } = await readGrid();
    const records = rows.filter(row => indices.some(i => String(row[i] ?? "").trim())).map(row=>recordFromRow(row,indices));
    return Response.json({ records, canEdit: access.session.canEdit }, {headers: {"Cache-Control": "private, no-store"}});
  } catch { return Response.json({error:"Unable to read the events sheet. Check sheet access and headers."},{status:502}); }
}
export async function POST(request: Request) {
  const access = await requireEditor(page);
  if (!access.ok) return access.response;
  const data = await request.json().catch(() => null);
  if (!validRecord(data)) return Response.json({error:"Complete all required fields and enter a valid date."},{status:400});
  try {
    const project=await projectId(data.project);
    if (!project) {
      return Response.json({error:"Choose a current Roadmap project."},{status:400});
    }
    const { indices } = await readGrid(true);
    const values: sheets_v4.Schema$CellData[] = Array.from({length: Math.max(...indices)+1}, () => ({}));
    const id=randomUUID();
    values[0] = {userEnteredValue:{stringValue:id}};
    values[1] = {userEnteredValue:{stringValue:project}};
    fields.forEach((key,i)=>{values[indices[i]]=cell(key,data[key]);});
    await sheets.spreadsheets.batchUpdate({spreadsheetId,requestBody:{requests:[{appendCells:{sheetId,rows:[{values}],fields:"userEnteredValue,userEnteredFormat.numberFormat"}}]}});
    catalog.invalidate();
    return Response.json({record:{id,...Object.fromEntries(fields.map(key=>[key,data[key].trim()]))}},{status:201});
  } catch { return Response.json({error:"Save could not be confirmed. Check the sheet before retrying."},{status:502}); }
}
export async function PATCH(request:Request) {
  const access=await requireEditor(page);
  if(!access.ok) return access.response;
  const data=await request.json().catch(()=>null);
  if(typeof data?.id!=="string" || !data.id.trim() || !validChanges(data.changes)) return Response.json({error:"Invalid event or changes."},{status:400});
  const changes:Partial<Milestone>=data.changes;
  try {
    const {rows,indices}=await readGrid();
    const index=rows.findIndex(row=>row[0]===data.id);
    if(index<0) return Response.json({error:"This event no longer exists. Refresh the page."},{status:404});
    if(rows.some((row,i)=>i!==index && row[0]===data.id)) return Response.json({error:"Duplicate event ID. No changes saved."},{status:409});
    const record=recordFromRow(rows[index],indices);
    if(!validRecord({...record,...changes}))return Response.json({error:"Complete all required fields and enter a valid date."},{status:400});
    const requests:sheets_v4.Schema$Request[]=[];
    function update(columnIndex:number,value:sheets_v4.Schema$CellData) {
      requests.push({updateCells:{start:{sheetId,rowIndex:index+1,columnIndex},rows:[{values:[value]}],fields:value.userEnteredFormat?"userEnteredValue,userEnteredFormat.numberFormat":"userEnteredValue"}});
    }
    if(changes.project!==undefined) {
      const id=await projectId(changes.project);
      if(!id) return Response.json({error:"Choose a current Roadmap project."},{status:400});
      update(1,{userEnteredValue:{stringValue:id}});
    }
    fields.forEach((key,i)=>{
      const value=changes[key];
      if(value!==undefined){update(indices[i],cell(key,value));record[key]=value.trim();}
    });
    await sheets.spreadsheets.batchUpdate({spreadsheetId,requestBody:{requests}});
    catalog.invalidate();
    return Response.json({record});
  } catch {return Response.json({error:"Update could not be confirmed. Check the event before retrying."},{status:502});}
}
