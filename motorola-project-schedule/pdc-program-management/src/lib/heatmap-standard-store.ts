import {randomInt} from "node:crypto";
import {google} from "googleapis";
import {createReadCache} from "./read-cache";
import {HEATMAP_FIELDS} from "./schedule-dashboard";
import {standardCards,validStandardCards,type GroupLayout,type HeatmapTemplate,type StandardCard} from "./heatmap-standards";

const name="heatmap_standard_templates",range="'"+name+"'!A:C",header=["scope","heatmap","fields_json"];
const api=google.sheets({version:"v4",auth:new google.auth.GoogleAuth({scopes:["https://www.googleapis.com/auth/spreadsheets"]})}).spreadsheets;
function workbook(){const id=process.env.ACCESS_REQUESTS_SPREADSHEET_ID;if(!id)throw Error("Settings workbook is not configured.");return id;}
async function rows(){
  try{
    const values=(await api.values.get({spreadsheetId:workbook(),range})).data.values??[];
    if(JSON.stringify(values[0])!==JSON.stringify(header))throw Error("Unexpected Heatmap template header.");
    return values.slice(1);
  }catch(e){if(e instanceof Error&&/Unable to parse range:.*heatmap_standard_templates/i.test(e.message))return null;throw e;}
}
function decode(json:string):Pick<HeatmapTemplate,"fields"|"retired"|"groupLayout">{
  const value=JSON.parse(json);
  // Existing rows are plain arrays. Preserve retired labels for historical reports.
  if(Array.isArray(value))return {fields:value};
  let layout=value.groupLayout??null;
  if(value.groupLayouts){
    // Older templates stored one direction per group. Only inherit a unanimous setting.
    const directions=new Set((value.fields as StandardCard[]).map(f=>value.groupLayouts[f.group]??layout));
    layout=Object.keys(value.groupLayouts).length&&directions.size===1?[...directions][0]:null;
  }
  return {fields:value.fields,retired:value.retired,groupLayout:layout==="vertical"||layout==="horizontal"?layout:null};
}
const cache=createReadCache(30000,async():Promise<HeatmapTemplate[]>=>{
  return (await rows()??[]).filter(r=>r.length).map(([scope,sheet,json])=>{
    const {fields,retired,groupLayout}=decode(json);
    if(!Object.hasOwn(HEATMAP_FIELDS,sheet)||!validStandardCards(fields,standardCards(scope,sheet)))throw Error("Invalid Heatmap template.");
    return {scope,sheet,fields,retired,groupLayout};
  });
});
export const readHeatmapTemplates=()=>cache.get();
let queue=Promise.resolve();
export function saveHeatmapTemplate(template:HeatmapTemplate,previous:unknown,previousLayout:GroupLayout|null){
  const task=queue.then(async()=>{
    const data=await rows(),{scope,sheet,fields}=template,index=data?.findIndex(r=>r[0]===scope&&r[1]===sheet)??-1;
    const {fields:current,retired=[],groupLayout=null}=index<0?{fields:standardCards(scope,sheet)}:decode(data![index][2]);
    if(JSON.stringify(current)!==JSON.stringify(previous)||previousLayout!==groupLayout)return false;
    const active=new Set(fields.map(f=>f.id)),archive:StandardCard[]=[...retired,...current].filter(f=>!active.has(f.id));
    const json=JSON.stringify({fields,groupLayout:template.groupLayout??null,...(archive.length?{retired:archive}:{})});
    if(json.length>49000)throw Error("Heatmap template exceeds cell capacity.");
    const spreadsheetId=workbook(),row=[scope,sheet,json];
    if(data===null){
      const sheetId=randomInt(1,2**30);
      await api.batchUpdate({spreadsheetId,requestBody:{requests:[{addSheet:{properties:{sheetId,title:name,gridProperties:{frozenRowCount:1}}}},
        {updateCells:{start:{sheetId,rowIndex:0,columnIndex:0},fields:"userEnteredValue",rows:[header,row].map(values=>({values:values.map(stringValue=>({userEnteredValue:{stringValue}}))}))}}]}});
    }else{
      const write={spreadsheetId,valueInputOption:"RAW",requestBody:{values:[row]}};
      if(index<0)await api.values.append({...write,range,insertDataOption:"INSERT_ROWS"});
      else await api.values.update({...write,range:"'"+name+"'!A"+(index+2)+":C"+(index+2)});
    }
    cache.invalidate();return true;
  });
  queue=task.then(()=>{},()=>{});return task;
}
