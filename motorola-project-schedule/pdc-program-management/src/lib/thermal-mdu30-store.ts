import {functionSpreadsheetId,getFunctionSheets,readFunctionTable,invalidateFunctionProjectNames} from "./function-data-sheets";
import {createReadCache} from "./read-cache";
import {parseTemplates,runRows,BASE,EXTRA,type ThermalRun} from "./thermal-mdu30";
import type {sheets_v4} from "googleapis";
const id=()=>functionSpreadsheetId("bb");
export const thermalTemplates=createReadCache(60000,async()=>{
  const r=await getFunctionSheets().spreadsheets.values.batchGet({spreadsheetId:id(),ranges:["thermal_template_scenarios!A:I","thermal_template_fields!A:K"]});
  const [s,f]=r.data.valueRanges??[];
  return parseTemplates(s?.values??[],f?.values??[]);
});
export class InvalidThermalRun extends Error {}
export async function appendThermalRun(run:ThermalRun){
  if(process.env.PDC_DATABASE_ID)await (await import("./project-rename-store")).assertProjectWritesAvailable();
  const [data,templates,meta]=await Promise.all([readFunctionTable("bb","thermal-mdu30",true),thermalTemplates.get(),getFunctionSheets().spreadsheets.get({spreadsheetId:id(),fields:"sheets(properties(sheetId,title,gridProperties/columnCount))"})]);
  const sheet=meta.data.sheets?.find(s=>s.properties?.title===data.sheet)?.properties;
  if(sheet?.sheetId==null||BASE.some(h=>!data.headers.includes(h))||new Set(data.headers).size!==data.headers.length)throw new Error("Thermal data headers changed; no data written.");
  const added=EXTRA.filter(h=>!data.headers.includes(h)),headers=[...data.headers,...added];
  let rows;
  try{rows=runRows(run,templates,headers);}catch(e){throw new InvalidThermalRun(e instanceof Error?e.message:"Invalid thermal run");}
  const previous=data.rows.filter(r=>r[headers.indexOf("Test ID")]===run.id);
  if(previous.length){
    if(JSON.stringify(previous)!==JSON.stringify(rows.map(r=>r.map(String))))throw new InvalidThermalRun("This test ID has already been saved with different values.");
    return {headers,rows:previous};
  }
  const requests:sheets_v4.Schema$Request[]=[],sheetId=sheet.sheetId;
  const cells=(r:(number|string)[])=>({values:r.map(v=>v===""?{}:{userEnteredValue:typeof v==="number"?{numberValue:v}:{stringValue:v}})});
  if(headers.length>(sheet.gridProperties?.columnCount??26))requests.push({appendDimension:{sheetId,dimension:"COLUMNS",length:headers.length-(sheet.gridProperties?.columnCount??26)}});
  if(added.length)requests.push({updateCells:{start:{sheetId,rowIndex:0,columnIndex:data.headers.length},rows:[cells(added)],fields:"userEnteredValue"}});
  requests.push({appendCells:{sheetId,rows:rows.map(cells),fields:"userEnteredValue"}});
  await getFunctionSheets().spreadsheets.batchUpdate({spreadsheetId:id(),requestBody:{requests}},{retry:false});
  invalidateFunctionProjectNames();
  return {headers,rows:rows.map(r=>r.map(String))};
}
