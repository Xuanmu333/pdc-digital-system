import "server-only";
import { google } from "googleapis";
import { createReadCache } from "@/lib/read-cache";
import { MANUFACTURE_SOURCE_ID, parseManufactureData, reportWeek } from "@/lib/manufacture-issues";

const api = google.sheets({ version: "v4", auth: new google.auth.GoogleAuth({ scopes: ["https://www.googleapis.com/auth/spreadsheets.readonly"] }) });
const cache = createReadCache(30_000, async () => {
  const response = await api.spreadsheets.values.batchGet({
    spreadsheetId: MANUFACTURE_SOURCE_ID,
    ranges: ["'Weekly Report'!A:AG", "'Top issues'!A:J"],
    valueRenderOption: "FORMATTED_VALUE",
  }, { timeout: 15_000, retry: false });
  return parseManufactureData(response.data.valueRanges?.[0]?.values ?? [], response.data.valueRanges?.[1]?.values ?? []);
}, 5_000);

export function readManufactureData(refresh = false) {
  if (refresh) cache.invalidate();
  return cache.get();
}
const weekly="'Weekly Report'!",issues="'Top issues'!";
async function values(ranges:string[]){
  const result:string[][][]=[];
  // batchGet accepts read-only credentials and returns ranges in request order.
  // Bound the URL length when the selected week's rows are scattered.
  for(let i=0;i<ranges.length;i+=50){
    const batch=ranges.slice(i,i+50);
    const {data}=await api.spreadsheets.values.batchGet({spreadsheetId:MANUFACTURE_SOURCE_ID,ranges:batch,valueRenderOption:"FORMATTED_VALUE"},{timeout:15_000,retry:false});
    if(data.valueRanges?.length!==batch.length)throw new Error("Missing requested range");
    result.push(...data.valueRanges.map(block=>block.values??[]));
  }
  return result;
}
const index=createReadCache(30_000,async()=>{
  const [reports,top]=await values([weekly+"A1:AG1",issues+"A1:J1"]);
  const column=(headers:string[],name:string)=>{
    const i=headers.indexOf(name);if(i<0||headers.lastIndexOf(name)!==i)throw new Error("Missing or duplicate column");
    return (i>=26?"A":"")+String.fromCharCode(65+i%26);
  };
  const keys=["ID","Week","WeekNumber","Project"];
  const ranges=[...keys.map(k=>[weekly,column(reports[0],k)]),[issues,column(top[0],"Report_ID")]];
  const [ids,weeks,numbers,names,links]=await values(ranges.map(([s,c])=>s+c+"2:"+c));
  const text=(v:unknown)=>String(v??"").trim();
  const all=Array.from({length:Math.max(ids.length,weeks.length,numbers.length,names.length)},(_,i)=>({
    row:i+2,id:text(ids[i]?.[0]),name:text(names[i]?.[0]),week:reportWeek({Week:text(weeks[i]?.[0]),WeekNumber:text(numbers[i]?.[0])}),
  })).filter(r=>r.id||r.name||r.week!=="Week not specified");
  const seen=new Set<string>(),duplicates=new Set<string>();
  for(const {id} of all){if(id&&seen.has(id))duplicates.add(id);seen.add(id);}
  const byWeek=new Map<string,typeof all>(),byReport=new Map<string,number[]>();
  for(const r of all){if(!byWeek.has(r.week))byWeek.set(r.week,[]);byWeek.get(r.week)!.push(r);}
  links.forEach(([value],i)=>{const id=text(value);if(id){if(!byReport.has(id))byReport.set(id,[]);byReport.get(id)!.push(i+2);}});
  const valid=/^20\d{2} WK(?:0[1-9]|[1-4]\d|5[0-3])$/;
  const ordered=[...byWeek.keys()].sort((a,b)=>Number(valid.test(b))-Number(valid.test(a))||b.localeCompare(a,undefined,{numeric:true}));
  return {reports:reports[0],top:top[0],weeks:ordered,projectNames:[...new Set(all.map(r=>r.name))],duplicates,byWeek,byReport};
},5_000);
function runs(rows:number[],sheet:string,last:string){
  const spans:{start:number;end:number}[]=[];
  for(const n of rows){const prev=spans.at(-1);if(prev&&prev.end===n-1)prev.end=n;else spans.push({start:n,end:n});}
  return spans.map(({start,end})=>sheet+"A"+start+":"+last+end);
}
async function fetchWeek(catalog:Awaited<ReturnType<typeof index.get>>,week:string){
  const reports=catalog.byWeek.get(week)??[],ids=new Set(reports.map(r=>r.id));
  const issueRows=[...ids].flatMap(id=>catalog.byReport.get(id)??[]).sort((a,b)=>a-b);
  const reportRows=reports.map(r=>r.row),r=runs(reportRows,weekly,"AG"),q=runs(issueRows,issues,"J");
  const chunks=await values([...r,...q]);
  const reportValues=chunks.slice(0,r.length).flat(),issueValues=chunks.slice(r.length).flat();
  const result=parseManufactureData([catalog.reports,...reportValues],[catalog.top,...issueValues],{reports:reportRows,issues:issueRows,duplicates:catalog.duplicates});
  if(result.reports.length!==reports.length||result.reports.some((v,i)=>v.week!==week||v.id!==reports[i].id)||issueValues.length!==issueRows.length||issueValues.some(row=>!ids.has(String(row[catalog.top.indexOf("Report_ID")]??"").trim()))){
    index.invalidate();throw new Error("Source rows changed");
  }
  return {...result,loadedWeek:week,weeks:catalog.weeks,projectNames:catalog.projectNames};
}
// Cache results by the catalog snapshot: a refreshed index never reuses stale physical row positions.
const pages=new WeakMap<Awaited<ReturnType<typeof index.get>>,Map<string,ReturnType<typeof fetchWeek>>>();
export async function readManufactureWeek(requested:string,refresh:boolean){
  if(refresh)index.invalidate();
  const catalog=await index.get(),week=catalog.byWeek.has(requested)?requested:catalog.weeks[0]??"";
  if(!pages.has(catalog))pages.set(catalog,new Map());
  const group=pages.get(catalog)!;
  if(!group.has(week))group.set(week,fetchWeek(catalog,week).catch(err=>{group.delete(week);throw err;}));
  return group.get(week)!;
}
export function invalidateManufactureProjectNames() { cache.invalidate();index.invalidate(); }
