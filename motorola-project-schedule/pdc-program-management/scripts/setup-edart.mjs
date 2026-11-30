// Run with --experimental-strip-types --env-file=.env.local --import ./scripts/lib/pdc-maintenance-env.mjs.
// Default: read-only schema check. --apply: provision only missing tables and dictionary entries.
import assert from "node:assert/strict";
import {google} from "googleapis";
import {EDART_BOOK as book,EDART_TABLES as tables,FUNCTIONS} from "../src/lib/edart.ts";
const dictionary="18N1sRSltRP7jJv4GmfDKg2D32SP1yLJkA0ELWvWQddo",apply=process.argv.includes("--apply");
const api=google.sheets({version:"v4",auth:new google.auth.GoogleAuth({scopes:["https://www.googleapis.com/auth/spreadsheets"]})}).spreadsheets;
const opts={timeout:30000,retry:false};
const tabs=async id=>(await api.get({spreadsheetId:id,fields:"sheets(properties(sheetId,title))"},opts)).data.sheets.map(s=>s.properties);
const rows=async(id,range)=>(await api.values.get({spreadsheetId:id,range,valueRenderOption:"FORMULA"},opts)).data.values??[];
const write=(id,requests)=>api.batchUpdate({spreadsheetId:id,requestBody:{requests}},opts);
const cells=arr=>({values:arr.map(s=>({userEnteredValue:s.startsWith("=HYPERLINK(")?{formulaValue:s}:{stringValue:s}}))});
const specs={
 project_id:["项目编号","Text","TEXT","来自 Roadmap；项目改名不改变关联"],
 stage:["阶段","Text","TEXT","该项目 HW Schedule 实际选用的 EVT、DVT、PVT 系列标准阶段"],
 week_count:["阶段周数","Number","INTEGER","默认为 4，可设 0 至 99；缩减后不删除历史值"],
 week_offset:["阶段周次","Number","INTEGER","WK1 起始，属于本项目的指定阶段"],
 function:["职能","Text","TEXT","固定顺序：ME、BB、RF、ANT、Audio"],
 target:["目标百分比","Percent","DECIMAL","范围 0–1；空白表示未填，0 是有效值"],
 cwv:["当前百分比","Percent","DECIMAL","范围 0–1；空白表示未填，0 是有效值"]};
async function main(){
 const [meta,dm,template,docs,fields]=await Promise.all([tabs(book),tabs(dictionary),rows(book,"Sheet1"),rows(dictionary,"表说明"),rows(dictionary,"字段说明")]);
 assert.deepEqual(template[1].slice(0,2),["Function","Rate"]);
 assert.deepEqual(template.slice(2).filter(r=>r[0]).map(r=>r[0]),FUNCTIONS);
 assert.deepEqual(template.slice(2).map(r=>r[1]),FUNCTIONS.flatMap(()=>["Target","CWV"]));
 assert.equal(fields[0][3],"字段名");assert.equal(docs[2][0],"Workbook 名称");
 const setup=[],append=[[],[]],dictNames=["表说明","字段说明"];
 for(const [i,t] of tables.entries()){
  const found=meta.find(s=>s.title===t.name);
  if(found){assert.equal(found.sheetId,t.gid);assert.deepEqual((await rows(book,t.name+"!1:1"))[0],t.columns);}
  else{
   assert(!meta.some(s=>s.sheetId===t.gid));
   setup.push({addSheet:{properties:{sheetId:t.gid,title:t.name,gridProperties:{frozenRowCount:1,columnCount:t.columns.length,rowCount:1000}}}},
    {updateCells:{start:{sheetId:t.gid,rowIndex:0,columnIndex:0},rows:[cells(t.columns)],fields:"userEnteredValue"}});
   if(i)setup.push({repeatCell:{range:{sheetId:t.gid,startRowIndex:1,startColumnIndex:4,endColumnIndex:6},cell:{userEnteredFormat:{numberFormat:{type:"PERCENT",pattern:"0.##%"}}},fields:"userEnteredFormat.numberFormat"}});
  }
  const pre=["eDart/iDart",`=HYPERLINK("https://docs.google.com/spreadsheets/d/${book}/edit#gid=${t.gid}","打开工作簿")`,t.name],pk=i?4:2;
  const expected=[[[...pre,i?"职能周度目标与当前值":"各项目阶段周数",i?"每个项目、阶段、周、职能一行":"每个项目阶段一行",t.columns.slice(0,pk).join(" + "),"Roadmap、HW Schedule","Sheet1 仅作模板，不作为实绩"]],
   t.columns.map((k,j)=>[...pre,k,...specs[k],j<pk?(j?"主键组成":"主键组成 / 外键"):"—",["target","cwv"].includes(k)?"可空":"必填","Product Status · eDart/iDart"])];
  for(const [j,list] of expected.entries())for(const row of list){
   const matches=(j?fields:docs).filter(r=>r[2]===t.name&&(!j||r[3]===row[3]));
   if(matches.length)assert.deepEqual(matches,[row]);else append[j].push(cells(row));
  }
 }
 console.log("Missing schema operations:",setup.length,"dictionary entries:",append.map(a=>a.length));
 if(!apply)return;
 if(setup.length)await write(book,setup);
 const requests=append.flatMap((arr,i)=>arr.length?[{appendCells:{sheetId:dm.find(s=>s.title===dictNames[i]).sheetId,rows:arr,fields:"userEnteredValue"}}]:[]);
 if(requests.length)await write(dictionary,requests);
 for(const t of tables)assert.deepEqual((await rows(book,t.name+"!1:1"))[0],t.columns);
 const [td,fd]=await Promise.all(dictNames.map(n=>rows(dictionary,n)));
 for(const t of tables){assert.equal(td.filter(r=>r[2]===t.name).length,1);assert.deepEqual(fd.filter(r=>r[2]===t.name).map(r=>r[3]),t.columns);}
 assert.deepEqual(await rows(book,"Sheet1"),template);
 console.log("Verified both database tables, all field definitions and unchanged source template.");
}
main().catch(e=>{console.error(e.response?.data?.error?.message??e.message);process.exitCode=1;});
