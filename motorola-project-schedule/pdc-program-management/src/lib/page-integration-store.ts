import { randomInt } from "node:crypto";
import { google } from "googleapis";
import { integrationUrl, swiftIntegration, type PageIntegration } from "./page-integrations";

const sheet="Page Integrations", range="'Page Integrations'!A:C";
const header=["Page ID","Page name","Source URL"];
const api=google.sheets({version:"v4",auth:new google.auth.GoogleAuth({scopes:["https://www.googleapis.com/auth/spreadsheets"]})}).spreadsheets;
function book() {
  const id=process.env.ACCESS_REQUESTS_SPREADSHEET_ID;
  if(!id) throw new Error("Settings workbook is not configured");
  return id;
}
async function rows() {
  try {
    const res=await api.values.get({spreadsheetId:book(),range});
    const values=res.data.values??[];
    if(!header.every((v,i)=>values[0]?.[i]===v)) throw new Error("Unexpected integration settings header");
    return values;
  } catch(error) {
    if(error instanceof Error && /Unable to parse range:.*Page Integrations/i.test(error.message)) return null;
    throw error;
  }
}
export async function listIntegrations():Promise<PageIntegration[]> {
  const data=await rows();
  const settings=new Map([[swiftIntegration.id,swiftIntegration]]);
  for(const [id,name,source] of data?.slice(1)??[]) {
    if(!id&&!name&&!source) continue;
    const url=integrationUrl(source);
    if(!id||!name||!url) throw new Error("Invalid integration settings");
    settings.set(id,{id,name,url});
  }
  return [...settings.values()];
}
const cells=(v:PageIntegration)=>[v.id,v.name,v.url];
export async function saveIntegration(page:PageIntegration,create:boolean) {
  const spreadsheetId=book(), data=await rows();
  if(!data) {
    if(!create && page.id!==swiftIntegration.id) return false;
    const sheetId=randomInt(1,2**30);
    const values=[header,...(create?[cells(swiftIntegration)]:[]),cells(page)];
    try {
      await api.batchUpdate({spreadsheetId,requestBody:{requests:[
        {addSheet:{properties:{sheetId,title:sheet}}},
        {updateCells:{start:{sheetId,rowIndex:0,columnIndex:0},fields:"userEnteredValue",rows:values.map(row=>({values:row.map(stringValue=>({userEnteredValue:{stringValue}}))}))}},
      ]}});
      return true;
    } catch(error) {
      if(error instanceof Error && /sheet with the name .*already exists/i.test(error.message)) return saveExisting(page,create,await rows()??[]);
      throw error;
    }
  }
  return saveExisting(page,create,data);
}
async function saveExisting(page:PageIntegration,create:boolean,data:unknown[][]) {
  const row=data.findIndex((r,i)=>i>0 && r[0]===page.id);
  if(row<0 && !create && page.id!==swiftIntegration.id) return false;
  const write={spreadsheetId:book(),valueInputOption:"RAW",requestBody:{values:[cells(page)]}};
  if(row<0) await api.values.append({...write,range,insertDataOption:"INSERT_ROWS"});
  else await api.values.update({...write,range:`'${sheet}'!A${row+1}:C${row+1}`});
  return true;
}
