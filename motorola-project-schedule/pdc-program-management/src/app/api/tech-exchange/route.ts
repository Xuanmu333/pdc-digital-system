import {randomUUID} from "node:crypto";
import {requireEditor,requireViewer} from "@/lib/auth-guard";
import {getFunctionSheets} from "@/lib/function-data-sheets";
import {createReadCache} from "@/lib/read-cache";
import {exchangeBook as spreadsheetId, exchangeTab,exchangeSheetId,columns,fields,validDraft,exchangeStats,isoDate,serialDate,type Entry,type Exchange} from "@/lib/tech-exchange";

const page="function-tech-exchange",sheets=()=>getFunctionSheets().spreadsheets;
const json=(v:unknown,status=200)=>Response.json(v,{status,headers:{"Cache-Control":"private, no-store"}});
async function sourceRows(){
  const {data}=await sheets().values.get({spreadsheetId,range:exchangeTab+"!A:K",valueRenderOption:"UNFORMATTED_VALUE"});
  const [header,...rows]=data.values??[];
  if(JSON.stringify(header)!==JSON.stringify(columns))throw Error("Unexpected database header");
  return rows;
}
function entry(r:unknown[]):Entry{
  if(typeof r[6]!=="number"||!Number.isInteger(r[6]))throw Error("Invalid exchange date");
  return Object.fromEntries(columns.map((k,i)=>[k,k==="exchange_date"?isoDate(r[6] as number):String(r[i]??"")])) as Entry;
}
const register=createReadCache(45_000,async()=>(await sourceRows()).filter(r=>r[0]).map(entry).sort((a,b)=>b.exchange_date.localeCompare(a.exchange_date)||a.exchange_id.localeCompare(b.exchange_id)));
const fieldCells=(d:Exchange)=>fields.map(([k])=>k==="exchange_date"?
  {userEnteredValue:{numberValue:serialDate(d[k])},userEnteredFormat:{numberFormat:{type:"DATE",pattern:"yyyy-mm-dd"}}}:
  {userEnteredValue:{stringValue:d[k].trim()}});
export async function GET(req:Request){
  const access=await requireViewer(page);if(!access.ok)return access.response;
  try{
    const rows=await register.get(),q=new URL(req.url).searchParams,month=q.get("month"),functions=new Set(q.getAll("function").filter(Boolean));
    const terms=(q.get("q")??"").normalize("NFKC").trim().toLowerCase().split(/\s+/).filter(Boolean);
    const matches=rows.filter(r=>{
      if((month&&!r.exchange_date.startsWith(month))||(functions.size&&!functions.has(r.function_name)))return false;
      if(!terms.length)return true;
      const text=fields.map(([key])=>r[key]).join("\n").normalize("NFKC").toLowerCase();
      return terms.every(term=>text.includes(term));
    });
    const pageSize=50,pages=Math.max(1,Math.ceil(matches.length/pageSize)),num=Math.min(pages,Math.max(1,Math.trunc(Number(q.get("page")))||1));
    const stats=exchangeStats(rows);
    return json({stats,filteredStats:matches.length===rows.length?stats:exchangeStats(matches),entries:matches.slice((num-1)*pageSize,num*pageSize),pages,page:num,count:matches.length,canEdit:access.session.canEdit});
  }catch{return json({error:"Unable to load Tech Exchange."},502);}
}
export async function POST(req:Request){
  const access=await requireEditor(page);if(!access.ok)return access.response;
  const d=await req.json().catch(()=>null);if(!validDraft(d))return json({error:"Check the required fields, date and reference link."},400);
  try{
    const header=(await sheets().values.get({spreadsheetId,range:exchangeTab+"!1:1"})).data.values?.[0];
    if(JSON.stringify(header)!==JSON.stringify(columns))throw Error("Unexpected database header");
    const id=randomUUID(),cells=[{userEnteredValue:{stringValue:id}},...fieldCells(d)];
    await sheets().batchUpdate({spreadsheetId,requestBody:{requests:[{appendCells:{sheetId:exchangeSheetId,rows:[{values:cells}],fields:"userEnteredValue,userEnteredFormat.numberFormat"}}]}},{retry:false});
    register.invalidate();return json({id},201);
  }catch{return json({error:"Save could not be confirmed. Check the register before retrying."},502);}
}
export async function PATCH(req:Request){
  const access=await requireEditor(page);if(!access.ok)return access.response;
  const {id,before,draft}=await req.json().catch(()=>null)??{};
  if(typeof id!=="string"||!id||!before||!validDraft(draft))return json({error:"Check the required fields, date and reference link."},400);
  try{
    const rows=await sourceRows(),positions=rows.flatMap((r,i)=>r[0]===id?[i]:[]);
    if(!positions.length)return json({error:"Exchange no longer exists."},404);
    const current=entry(rows[positions[0]]);
    if(positions.length!==1||fields.some(([k])=>before[k]!==current[k]))return json({error:"This exchange changed. Refresh before editing again."},409);
    await sheets().batchUpdate({spreadsheetId,requestBody:{requests:[{updateCells:{
      start:{sheetId:exchangeSheetId,rowIndex:positions[0]+1,columnIndex:1},rows:[{values:fieldCells(draft)}],fields:"userEnteredValue"
    }}]}},{retry:false});
    register.invalidate();return json({entry:{...Object.fromEntries(fields.map(([k])=>[k,draft[k].trim()])),exchange_id:id}});
  }catch{return json({error:"Save could not be confirmed. Refresh before retrying."},502);}
}
