import { randomInt } from "node:crypto";
import { google } from "googleapis";
import { createReadCache } from "./read-cache";
import { changeClassification, ClassificationError, classificationHeader, classificationMove, defaultClassifications, isDesignOption, type Classification } from "./project-classifications";

const catalog={title:"project_classifications",end:"D",header:classificationHeader};
const children={title:"project_design_options",end:"C",header:["kind","stable_key","name"]};
const book=()=>{const id=process.env.ACCESS_REQUESTS_SPREADSHEET_ID;if(!id)throw Error("Settings workbook is not configured.");return id;};
const api=()=>google.sheets({version:"v4",auth:new google.auth.GoogleAuth({scopes:["https://www.googleapis.com/auth/spreadsheets"]})}).spreadsheets;
const cells=(r:Classification)=>isDesignOption(r.kind)?[r.kind,r.key,r.name]:[r.kind,r.key,r.name,r.category];
async function read(table=catalog) {
  const range=table.title+"!A:"+table.end;
  try {
    const {data}=await api().values.get({spreadsheetId:book(),range});
    const [headers,...rows]=data.values??[];
    if(JSON.stringify(headers)!==JSON.stringify(table.header))throw Error("Unexpected project classification columns.");
    return rows.map(([kind,key,name,category=""])=>{
      if(!key||!name||!(table===children?isDesignOption(kind):kind==="team"&&category==="" || kind==="family"&&["Phone","IoT"].includes(category)))throw Error("Invalid classification row.");
      return {kind,key,name,category} as Classification;
    });
  } catch(e){if(e instanceof Error && e.message.includes("Unable to parse range:")&&e.message.includes(table.title))return null;throw e;}
}
const cache=createReadCache(30000,async()=>(await read())??defaultClassifications());
export const readClassifications=()=>cache.get();
const childCache=createReadCache(30000,async()=>(await read(children))??[]);
export const readDesignOptions=()=>childCache.get();
export const readAdminClassifications=async()=>(await Promise.all([readClassifications(),readDesignOptions()])).flat();
export async function initializeClassifications(table=catalog) {
  const existing=await read(table);if(existing)return existing;
  const sheetId=randomInt(1,2**30);
  const defaults=table===catalog?defaultClassifications():[];
  const rows=[table.header,...defaults.map(cells)];
  await api().batchUpdate({spreadsheetId:book(),requestBody:{requests:[
    {addSheet:{properties:{title:table.title,sheetId,gridProperties:{frozenRowCount:1}}}},
    {updateCells:{start:{sheetId,rowIndex:0,columnIndex:0},fields:"userEnteredValue",rows:rows.map(row=>({values:row.map(stringValue=>({userEnteredValue:{stringValue}}))}))}}
  ]}});
  (table===children?childCache:cache).invalidate();
  return defaults;
}
let pending:Promise<unknown>=Promise.resolve();
function serial<T>(work:()=>Promise<T>) {
  const run=pending.then(work);
  pending=run.catch(()=>{});return run;
}
export function saveClassification(input:Parameters<typeof changeClassification>[1], sync:(item:Classification,previousName:string)=>Promise<void>) {
  return serial(async()=>{
    const table=isDesignOption(input.kind)?children:catalog, range=table.title+"!A:"+table.end;
    const rows=await initializeClassifications(table);
    const item=changeClassification(rows,input);
    const index=rows.findIndex(r=>r.kind===item.kind && r.key===item.key);
    const request={spreadsheetId:book(),valueInputOption:"RAW",requestBody:{values:[cells(item)]}};
    if(index<0)await api().values.append({...request,range,insertDataOption:"INSERT_ROWS"});
    else if(JSON.stringify(cells(rows[index]))!==JSON.stringify(cells(item))){
      if(table===catalog&&rows[index].name!==item.name)await sync(item,rows[index].name);
      await api().values.update({...request,range:table.title+"!A"+(index+2)+":"+table.end+(index+2)});
    }
    (table===children?childCache:cache).invalidate();
    return item;
  });
}
export function moveClassification(input:{kind?:unknown;key?:unknown;target?:unknown;previousOrder?:unknown}) {
  return serial(async()=>{
    const table=isDesignOption(input.kind)?children:catalog, range=table.title+"!A:"+table.end;
    const rows=await initializeClassifications(table);
    const {from,to}=classificationMove(rows,input.kind,input.key,input.target,input.previousOrder);
    const sheets=api(),spreadsheetId=book();
    const {data}=await sheets.get({spreadsheetId,ranges:[range],fields:"sheets.properties.sheetId"});
    const sheetId=data.sheets?.[0]?.properties?.sheetId;
    if(sheetId==null)throw Error("Settings are unavailable.");
    await sheets.batchUpdate({spreadsheetId,requestBody:{requests:[{moveDimension:{source:{sheetId,dimension:"ROWS",startIndex:from+1,endIndex:from+2},destinationIndex:to+(from<to?2:1)}}]}});
    rows.splice(to,0,rows.splice(from,1)[0]);
    (table===children?childCache:cache).invalidate();return rows;
  });
}

export function deleteClassification(input:{kind?:unknown;key?:unknown;previousName?:unknown;previousCategory?:unknown},assertUnused:(item:Classification)=>Promise<void>) {
  return serial(async()=>{
    const table=isDesignOption(input.kind)?children:catalog;
    const rows=(await read(table))??(table===catalog?defaultClassifications():[]);
    const item=rows.find(r=>r.kind===input.kind&&r.key===input.key);
    if(!item||item.name!==input.previousName||item.category!==input.previousCategory)throw new ClassificationError("This option changed. Reload before deleting.");
    const childKind=item.kind==="team"?(item.key==="Inhouse"?"pd":item.key==="ODM"?"vendor":null):null;
    if(childKind&&(await read(children))?.some(c=>c.kind===childKind))throw new ClassificationError("Remove the child options before deleting this design team.");
    await assertUnused(item);
    const current=await initializeClassifications(table);
    const index=current.findIndex(r=>r.kind===item.kind&&r.key===item.key&&r.name===item.name&&r.category===item.category);
    if(index<0)throw new ClassificationError("This option changed. Reload before deleting.");
    const sheets=api(),spreadsheetId=book();
    const {data}=await sheets.get({spreadsheetId,ranges:[table.title+"!A1"],fields:"sheets.properties.sheetId"});
    const sheetId=data.sheets?.[0]?.properties?.sheetId;
    if(sheetId==null)throw Error("Settings are unavailable.");
    await sheets.batchUpdate({spreadsheetId,requestBody:{requests:[{deleteDimension:{range:{sheetId,dimension:"ROWS",startIndex:index+1,endIndex:index+2}}}]}});
    (table===children?childCache:cache).invalidate();
  });
}
