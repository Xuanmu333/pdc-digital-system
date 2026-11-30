import {randomUUID} from "node:crypto";
import type {sheets_v4} from "googleapis";
import {getFunctionSheets} from "@/lib/function-data-sheets";
import {createReadCache} from "@/lib/read-cache";
import {projectCatalog} from "@/lib/new-requirement";
import {ODM_BOOK,TABLES,HISTORICAL_TOTALS,calculateReview,draftError,validateRules,isoDate,serialDate,periodStart,type Rules,type Supplier,type Review,type ReviewDraft,type OdmMode} from "@/lib/odm-reviews";

type Cell = string|number|boolean|null;
type Key = keyof typeof TABLES;
type Grids = Record<Key,Cell[][]> & {historical?:Cell[][];breakdown?:Cell[][]};
const api=()=>getFunctionSheets().spreadsheets;
const options={timeout:20_000,retry:false};
const str=(v:Cell|undefined)=>String(v??"");
const num=(v:Cell|undefined):number|null=>{
  if(v===undefined||v===null||v==="")return null;
  if(typeof v!=="number"||!Number.isFinite(v))throw Error("Invalid numeric field");return v;
};
export class ReviewError extends Error {status:number;constructor(message:string,status=400){super(message);this.status=status;}}
async function readGrids(includeHistorical=false):Promise<Grids>{
  const tables=Object.entries(includeHistorical?{...TABLES,historical:HISTORICAL_TOTALS,breakdown:{name:"historical_qbr_dimension_scores",columns:["product_group","supplier_id","period_start","rule_set_id","dimension_id","score"]}}:TABLES);
  const {data}=await api().values.batchGet({spreadsheetId:ODM_BOOK,ranges:tables.map(([,t])=>`'${t.name}'!A:${String.fromCharCode(64+t.columns.length)}`),valueRenderOption:"UNFORMATTED_VALUE"},options);
  return Object.fromEntries(tables.map(([k,t],i)=>{
    const rows=data.valueRanges?.[i].values??[];
    if(JSON.stringify(rows[0])!==JSON.stringify(t.columns))throw Error("Unexpected ODM schema");
    return [k,rows.slice(1)];
  })) as Grids;
}
export function rulesFromGrids(g:Grids,id:string):Rules {
  const own=(k:Key)=>g[k].filter(row=>row[0]===id);
  const r:Rules={id,categories:own("categories").map(([,a,b,c,d])=>({id:str(a),name:str(b),weight:num(c)!,order:num(d)!})),
    criteria:own("criteria").map(([,a,b,c,d,e,f])=>({id:str(a),categoryId:str(b),name:str(c),weight:num(d)!,criterion:str(e),order:num(f)!})),
    dimensions:own("dimensions").map(([,a,b,c,d])=>({id:str(a),name:str(b),weight:num(c)!,order:num(d)!})),
    modes:Object.fromEntries(own("modes").map(([,a,b,c])=>[str(a),{pd:num(b),sw:num(c)}])) as Rules["modes"]};
  validateRules(r);for(const rows of [r.categories,r.criteria,r.dimensions])rows.sort((a,b)=>a.order-b.order);return r;
}
export function decodeReviews(g:Grids) {
  const versions=g.rules.filter(r=>r[0]),records=g.reviews.filter(r=>r[0]);
  const allRules=Object.fromEntries(versions.map(([id])=>[str(id),rulesFromGrids(g,str(id))]));
  const rules=allRules[str(versions.at(-1)?.[0])];if(!rules)throw Error("Missing scoring rules");
  const suppliers:Supplier[]=g.suppliers.filter(r=>r[0]).map(([id,name,active])=>{if(typeof active!=="boolean")throw Error("Invalid supplier flag");return {id:str(id),name:str(name),active};});
  if(new Set(suppliers.map(s=>s.id)).size!==suppliers.length||new Set(records.map(r=>r[0])).size!==records.length)throw Error("Duplicate database IDs");
  const reviews:Review[]=records.map(row=>{
    const [id,type,supplierId,period,mode,sw,swComments,comments,revision,,updatedAt,,ruleSetId]=row;
    const r:Review={id:str(id),type:type as Review["type"],supplierId:str(supplierId),period:isoDate(num(period)!),mode:mode as OdmMode,sw:num(sw),swComments:str(swComments),comments:str(comments),revision:str(revision),updatedAt:str(updatedAt),ruleSetId:str(ruleSetId),
      projectIds:g.projects.filter(r=>r[0]===id).map(r=>str(r[1])),
      scores:g.scores.filter(r=>r[0]===id).map(([,c,p,pc,s,sc,co])=>({criterionId:str(c),pd:num(p),pdComments:str(pc),sw:num(s),swComments:str(sc),comments:str(co)})),
      qbr:g.qbr.filter(r=>r[0]===id&&r[1]!=="technical").map(([,dim,s,c])=>({dimensionId:str(dim),score:num(s),comments:str(c)}))};
    if(!allRules[r.ruleSetId]||draftError(r,allRules[r.ruleSetId])||!suppliers.some(s=>s.id===r.supplierId))throw Error("Invalid saved review");
    return r;
  });
  const breakdown=new Map<string,(Rules["dimensions"][number]&{score:number})[]>();
  for(const [group,supplier,date,version,dim,value] of g.breakdown??[]){
    const definition=allRules[str(version)]?.dimensions.find(d=>d.id===dim),score=num(value);
    if(!definition||score===null||score<0||score>100)throw Error("Invalid historical dimension");
    const key=JSON.stringify([group,supplier,date]),list=breakdown.get(key)??[];
    if(list.some(d=>d.id===dim))throw Error("Duplicate historical dimension");
    list.push({...definition,score});breakdown.set(key,list);
  }
  const historical=(g.historical??[]).filter(row=>row.some(cell=>cell!==null&&cell!=="")).map(([type,productGroup,supplierId,date,score])=>{
    const serial=num(date),total=num(score);
    if((type!=="MTR"&&type!=="QBR")||(productGroup!=="Phone"&&productGroup!=="IoT")||!suppliers.some(s=>s.id===supplierId)||serial===null||!Number.isInteger(serial)||total===null||total<0||total>100)throw Error("Invalid historical total");
    const period=isoDate(serial);
    if(period!==periodStart(type,period))throw Error("Invalid historical reporting period");
    const dimensions=type==="QBR"?breakdown.get(JSON.stringify([productGroup,supplierId,date]))??[]:[];
    return {type,productGroup,supplierId:str(supplierId),period,total,dimensions,id:`history:${JSON.stringify([type,productGroup,supplierId,period])}`};
  });
  if(new Set(historical.map(h=>h.id)).size!==historical.length)throw Error("Duplicate historical total");
  return {rules,allRules,suppliers,reviews,historical};
}
const cached=createReadCache(45_000,async()=>decodeReviews(await readGrids(true)));
export const loadReviews=()=>cached.get();
async function projectOptions(){
  const spreadsheetId=process.env.ROADMAP_SPREADSHEET_ID;if(!spreadsheetId)throw Error("Roadmap unavailable");
  const {data}=await api().values.batchGet({spreadsheetId,ranges:["Onepage!A:D","Roadmap!A:B","Roadmap!D:D"]},options);
  return projectCatalog(data.valueRanges?.[0].values??[],data.valueRanges?.[1].values??[],data.valueRanges?.[2].values??[]).options;
}
const projectsCache=createReadCache(30_000,projectOptions);
export const loadReviewProjects=()=>projectsCache.get();
const cells=(values:Cell[])=>({values:values.map(v=>v===null?{}:{userEnteredValue:typeof v==="number"?{numberValue:v}:typeof v==="boolean"?{boolValue:v}:{stringValue:v}})});
function append(key:Key,rows:Cell[][]):sheets_v4.Schema$Request{return {appendCells:{sheetId:TABLES[key].id,rows:rows.map(cells),fields:"userEnteredValue"}};}
function replace(key:Key,row:number,values:Cell[]):sheets_v4.Schema$Request{return {updateCells:{start:{sheetId:TABLES[key].id,rowIndex:row+1,columnIndex:0},rows:[cells(values)],fields:"userEnteredValue"}};}
export function encodeRules(r:Rules):Pick<Grids,"categories"|"criteria"|"dimensions"|"modes">{
  return {categories:r.categories.map(c=>[r.id,c.id,c.name,c.weight,c.order]),criteria:r.criteria.map(c=>[r.id,c.id,c.categoryId,c.name,c.weight,c.criterion,c.order]),
    dimensions:r.dimensions.map(c=>[r.id,c.id,c.name,c.weight,c.order]),modes:(["ODM1","ODM2","Mix"] as const).map(m=>[r.id,m,r.modes[m].pd,r.modes[m].sw])};
}
export async function saveReview(input:{id:string;before:string|null;draft:ReviewDraft},email:string){
  const {id,before,draft}=input;
  if(typeof id!=="string"||!/^[-\w]{16,80}$/.test(id))throw new ReviewError("Invalid review ID.");
  const [g,projects]=await Promise.all([readGrids(),projectOptions()]),data=decodeReviews(g),current=data.reviews.find(r=>r.id===id);
  if(current&&current.revision!==before||!current&&before)throw new ReviewError("This review changed. Refresh before editing again.",409);
  const rules=data.allRules[draft?.ruleSetId];if(!rules)throw new ReviewError("Scoring rules are unavailable.");
  const error=draftError(draft,rules);if(error)throw new ReviewError(error);
  if(current&&(current.type!==draft.type||current.ruleSetId!==draft.ruleSetId))throw new ReviewError("Review type and saved scoring rules cannot change.");
  if(!current&&draft.ruleSetId!==data.rules.id)throw new ReviewError("Scoring settings changed. Reopen the editor.",409);
  if(!data.suppliers.some(s=>s.id===draft.supplierId&&(s.active||current?.supplierId===s.id)))throw new ReviewError("Choose an active supplier.");
  if(draft.projectIds.some(id=>!projects.some(p=>p.value===id)))throw new ReviewError("Choose current Roadmap projects.");
  if(data.reviews.some(r=>r.id!==id&&r.type===draft.type&&r.supplierId===draft.supplierId&&r.period===draft.period))throw new ReviewError("This supplier already has a review for this period. Edit the existing review.",409);
  const time=new Date().toISOString(),revision=randomUUID(),index=g.reviews.findIndex(row=>row[0]===id);
  const row:Cell[]=[id,draft.type,draft.supplierId,serialDate(draft.period),draft.mode,draft.sw,draft.swComments,draft.comments,revision,index<0?time:g.reviews[index][9],time,email,rules.id];
  const requests:sheets_v4.Schema$Request[]=[index<0?append("reviews",[row]):replace("reviews",index,row)];
  function children(key:"scores"|"qbr"|"projects",rows:Cell[][]){
    const previous=g[key].flatMap((r,i)=>r[0]===id?[i]:[]);
    rows.forEach((r,i)=>requests.push(i<previous.length?replace(key,previous[i],r):append(key,[r])));
    previous.slice(rows.length).forEach(i=>requests.push(replace(key,i,TABLES[key].columns.map(()=>null))));
  }
  children("scores",draft.scores.map(s=>[id,s.criterionId,s.pd,s.pdComments,s.sw,s.swComments,s.comments]));
  children("projects",draft.projectIds.map(p=>[id,p]));
  const result=calculateReview(draft,rules);
  children("qbr",draft.type==="QBR"?rules.dimensions.map(d=>{const s=draft.qbr.find(s=>s.dimensionId===d.id);return [id,d.id,d.id==="technical"?result.technical:s!.score,s?.comments??""];}):[]);
  await api().batchUpdate({spreadsheetId:ODM_BOOK,requestBody:{requests}},options);cached.invalidate();
  return {id,revision};
}
export async function saveSettings(input:unknown,email:string){
  const d=input as {action:string;name?:string;id?:string;active?:boolean;rules?:Rules;before?:string;suppliers?:Array<Supplier & {before:Supplier|null}>};
  const g=await readGrids(),data=decodeReviews(g);
  const requests:sheets_v4.Schema$Request[]=[];
  if(!["supplier","weights","settings"].includes(d?.action))throw new ReviewError("Invalid settings action.");
  if(d.action==="supplier"){
    const name=d.name?.normalize("NFKC").trim();
    if(!name||name.length>160||typeof d.active!=="boolean")throw new ReviewError("Enter a supplier name.");
    if(data.suppliers.some(s=>s.id!==d.id&&s.name.normalize("NFKC").toLowerCase()===name.toLowerCase()))throw new ReviewError("Supplier already exists.",409);
    const i=g.suppliers.findIndex(r=>r[0]===d.id);
    if(d.id&&i<0)throw new ReviewError("Supplier not found.",404);
    const row=[d.id||randomUUID(),name,d.active];requests.push(i<0?append("suppliers",[row]):replace("suppliers",i,row));
  }
  if(d.action==="settings"){
    if(!Array.isArray(d.suppliers))throw new ReviewError("Invalid supplier changes.");
    const merged=new Map(data.suppliers.map(s=>[s.id,s])),seen=new Set<string>();
    for(const item of d.suppliers){
      const name=typeof item?.name==="string"?item.name.normalize("NFKC").trim():"";
      if(!name||name.length>160||typeof item.active!=="boolean"||typeof item.id!=="string"||!item.id||item.id.length>160||seen.has(item.id))throw new ReviewError("Invalid supplier changes.");
      seen.add(item.id);
      const current=merged.get(item.id);
      if(current?item.before?.name!==current.name||item.before?.active!==current.active:item.before!==null)throw new ReviewError("Supplier changed. Reopen settings before saving.",409);
      merged.set(item.id,{id:item.id,name,active:item.active});
      const row=[item.id,name,item.active];
      requests.push(current?replace("suppliers",g.suppliers.findIndex(r=>r[0]===item.id),row):append("suppliers",[row]));
    }
    const names=[...merged.values()].map(s=>s.name.normalize("NFKC").trim().toLowerCase());
    if(new Set(names).size!==names.length)throw new ReviewError("Supplier already exists.",409);
  }
  if(d.action==="weights"||d.action==="settings"&&d.rules!==undefined){
    if(d.before!==data.rules.id)throw new ReviewError("Settings changed. Refresh before saving.",409);
    const r=d.rules;
    try{if(!r)throw Error();validateRules(r);}catch{throw new ReviewError("Each weight group must total 100%. Check all percentages.");}
    // Settings may change weights, not silently add/delete or rename criteria.
    for(const k of ["categories","criteria","dimensions"] as const){
      if(r[k].length!==data.rules[k].length||r[k].some((v,i)=>JSON.stringify({...v,weight:0})!==JSON.stringify({...data.rules[k][i],weight:0})))throw new ReviewError("Scoring criteria changed. Refresh settings.");
    }
    const rules={...r,id:randomUUID()},encoded=encodeRules(rules);
    requests.push(...Object.entries(encoded).map(([key,rows])=>append(key as Key,rows)),append("rules",[[rules.id,new Date().toISOString(),email]]));
  }
  if(!requests.length)return;
  await api().batchUpdate({spreadsheetId:ODM_BOOK,requestBody:{requests}},options);cached.invalidate();
}
