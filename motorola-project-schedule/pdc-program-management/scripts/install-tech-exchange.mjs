import "./lib/pdc-maintenance-env.mjs";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {google} from "googleapis";
import {columns,fields,exchangeBook as book,exchangeTab as tab,exchangeSheetId as sheetId,required,isoDate} from "../src/lib/tech-exchange.ts";

const dict="18N1sRSltRP7jJv4GmfDKg2D32SP1yLJkA0ELWvWQddo", apply=process.argv.includes("--apply");
const api=google.sheets({version:"v4",auth:new google.auth.GoogleAuth({scopes:["https://www.googleapis.com/auth/spreadsheets"]})}).spreadsheets;
const meta=async id=>(await api.get({spreadsheetId:id,fields:"properties(title),sheets(properties(sheetId,title,gridProperties))"})).data;
const read=async(id,ranges,mode="UNFORMATTED_VALUE")=>(await api.values.batchGet({spreadsheetId:id,ranges,valueRenderOption:mode})).data.valueRanges.map(x=>x.values??[]);
const write=(id,requests)=>api.batchUpdate({spreadsheetId:id,requestBody:{requests}},{retry:false});
const cell=v=>typeof v==="number"?{userEnteredValue:{numberValue:v},userEnteredFormat:{numberFormat:{type:"DATE",pattern:"yyyy-mm-dd"}}}:{userEnteredValue:{stringValue:v}};
const same=(a,b,msg)=>assert.ok(JSON.stringify(a)===JSON.stringify(b),msg);
async function main(){
  const ranges=["表说明","字段说明"];
  const [wb,db,[src],docs]=await Promise.all([meta(book),meta(dict),read(book,["Sheet1"]),read(dict,ranges,"FORMULA")]);
  same(src[0],["Function","Convener","PDIII Attendees","Organization Name","Attendees","Date","Location","Topic","Key Output","Link"],"Unexpected source headers");
  const rows=src.slice(1).map((r,i)=>{
    assert(r.length<=10 && Number.isInteger(r[5]) && r[0] && r[7],"Unrecognized source row "+(i+2));
    return ["tx-"+createHash("sha256").update(book+":0:"+(i+2)).digest("hex").slice(0,32),...r];
  });
  const target=wb.sheets.find(s=>s.properties.title===tab||s.properties.sheetId===sheetId);
  if(target)assert(target.properties.title===tab&&target.properties.sheetId===sheetId);
  assert(docs[0][2][0]==="Workbook 名称" && docs[1][0][3]==="字段名");
  const prefix=[wb.properties.title,'=HYPERLINK("https://docs.google.com/spreadsheets/d/'+book+'/edit#gid='+sheetId+'","打开工作簿")', tab];
  const defs=["一次交流的稳定唯一标识，排序后不变。","按原表 Function 归属计数，BB&SE 作为一个组。","交流召集人，保留原文。","PDIII 内部参会人员或团队，保留原名单文本。","参与交流的供应商或机构。","外部参会人员或团队，保留原名单文本。","实际交流日期；按该日期的自然年月统计。","会议地点或线上会议说明。","本次交流的议题。","本次交流的主要产出或结论。","原始材料或会议记录的链接。"];
  const expected=[[[...prefix,"供应商技术交流","每行一次技术交流","exchange_id","—","Tech Exchange"]],columns.map((k,i)=>[...prefix,k,i?fields[i-1][1]:"Exchange ID",k==="exchange_date"?"日期":"文本",k==="exchange_date"?"DATE":"TEXT",defs[i],i?"—":"主键",!i||required.has(k)?"必填":"可空","Tech Exchange"])];
  const changes=[];
  for(const [i,title] of ranges.entries()){
    const p=db.sheets.find(s=>s.properties.title===title).properties;
    const existing=docs[i].filter(r=>String(r[1]).includes(book)&&r[2]===tab);
    if(existing.length){same(existing,expected[i],"Conflicting dictionary entries");continue;}
    const start=i?docs[i].length:docs[i].findIndex(r=>r[0]==="使用约定");assert(start>0);
    if(!i)changes.push({insertDimension:{range:{sheetId:p.sheetId,dimension:"ROWS",startIndex:start,endIndex:start+1},inheritFromBefore:true}});
    else if(start+expected[i].length>p.gridProperties.rowCount)changes.push({appendDimension:{sheetId:p.sheetId,dimension:"ROWS",length:start+expected[i].length-p.gridProperties.rowCount}});
    changes.push({updateCells:{start:{sheetId:p.sheetId,rowIndex:start,columnIndex:0},rows:expected[i].map(r=>({values:r.map((v,j)=>j===1?{userEnteredValue:{formulaValue:v}}:cell(v))})),fields:"userEnteredValue"}});
  }
  if(apply&&!target){
    same((await read(book,["Sheet1"]))[0],src,"Source changed; rerun");
    await write(book,[{addSheet:{properties:{sheetId,title:tab,index:0,gridProperties:{frozenRowCount:1,columnCount:columns.length,rowCount:Math.max(1000,rows.length+1)}}}},
      {updateCells:{start:{sheetId},rows:[columns,...rows].map(r=>({values:r.map(cell)})),fields:"userEnteredValue,userEnteredFormat.numberFormat"}}]);
  }
  if(apply||target){
    const [original,actual]=await read(book,["Sheet1",tab]);same(original,src,"Original changed");
    same(actual[0],columns,"Unexpected database columns");
    const ids=new Map(actual.slice(1).map(r=>[r[0],r]));assert(ids.size===actual.length-1);
    for(const r of rows)same(ids.get(r[0]),r,"Migrated row differs");
  }
  if(apply&&changes.length){same(await read(dict,ranges,"FORMULA"),docs,"Dictionary changed; rerun");await write(dict,changes);}
  if(apply)(await read(dict,ranges,"FORMULA")).forEach((grid,i)=>same(grid.filter(r=>String(r[1]).includes(book)&&r[2]===tab),expected[i],"Dictionary verification failed"));
  console.log({apply,exchanges:rows.length,months:[...new Set(rows.map(r=>isoDate(r[6]).slice(0,7)))].sort(),functions:[...new Set(rows.map(r=>r[1]))],fields:columns.length});
}
main().catch(e=>{console.error(e.code==="ERR_ASSERTION"?e.message:"Sheets operation failed: "+(e.response?.data?.error?.message??e.code??"unknown"));process.exitCode=1;});
