import "./lib/pdc-maintenance-env.mjs";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { google } from "googleapis";
import { resourceBook as book, resourceTables as tables, roles, gates } from "../src/lib/project-resource.ts";
import { projectCatalog } from "../src/lib/new-requirement.ts";

const apply=process.argv.includes("--apply"), dictionary="18N1sRSltRP7jJv4GmfDKg2D32SP1yLJkA0ELWvWQddo", roadmap="1aggq47JEj3cn0ZoV5x-54Azd6XDVKXeDNtfAspt7urQ";
const api=google.sheets({version:"v4",auth:new google.auth.GoogleAuth({scopes:["https://www.googleapis.com/auth/spreadsheets"]})}).spreadsheets;
const read=async(id,ranges,mode="UNFORMATTED_VALUE")=>(await api.values.batchGet({spreadsheetId:id,ranges,valueRenderOption:mode})).data.valueRanges.map(b=>b.values??[]);
const meta=async id=>(await api.get({spreadsheetId:id,fields:"properties.title,sheets.properties(sheetId,title,gridProperties)"})).data;
const write=(id,requests)=>api.batchUpdate({spreadsheetId:id,requestBody:{requests}},{retry:false});
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const rows=grid=>grid.map(row=>({values:row.map(v=>v===""?{}:typeof v==="number"?{userEnteredValue:{numberValue:v},userEnteredFormat:{numberFormat:{type:"DATE",pattern:"yyyy-mm-dd"}}}:{userEnteredValue:{stringValue:v}})}));
const check=(condition,message)=>assert.ok(condition,message);
async function run(){
  const info=await meta(book);
  if(!info.sheets.some(s=>s.properties.title==="Sheet1")&&tables.slice(0,2).every(t=>info.sheets.some(s=>s.properties.title===t.name&&s.properties.sheetId===t.id))){
    console.log("Project Resource already migrated; nothing to install.");return;
  }
  check(info.sheets.some(s=>s.properties.sheetId===0&&s.properties.title==="Sheet1"),"Unexpected source sheet");
  const [di,[source],catalog,docs]=await Promise.all([meta(dictionary),read(book,["Sheet1"]),read(roadmap,["Onepage!A:B","Roadmap!A:B"]),read(dictionary,["表说明","字段说明"],"FORMULA")]);
  check(equal(source[0],["Project",...gates,...roles]),"Unexpected input columns");
  const names=projectCatalog(...catalog).names, data=tables.map(t=>[t.columns]);
  source.slice(1).forEach((r,i)=>{
    const match=[...names].filter(([,v])=>v.trim().toLowerCase()===String(r[0]).trim().toLowerCase());
    check(match.length===1&&r.length<=source[0].length,"Unresolved project or extra columns at row "+(i+2));
    const id="legacy-"+createHash("sha256").update(book+":0:"+(i+2)).digest("hex").slice(0,32);
    data[0].push([id,match[0][0]]);
    gates.forEach((g,j)=>{const v=r[j+1];if(v!==undefined&&v!==""){check(typeof v==="string"||Number.isInteger(v),"Unexpected milestone");data[2].push(typeof v==="number"?[id,g,v]:[id,g,"",v]);}});
    roles.forEach((role,j)=>{const v=r[5+j];if(v!==undefined&&v!==""){check(typeof v==="string","Unexpected assignment type");data[1].push([id,role,v]);}});
  });
  // Reconstruct the wide matrix before installing anything, including repeated project names and punctuation.
  const rebuilt=new Map(data[0].slice(1).map(([id,p])=>[id,[names.get(p),...Array(29).fill("")]]));
  data[1].slice(1).forEach(([id,k,v])=>rebuilt.get(id)[5+roles.indexOf(k)]=v);
  data[2].slice(1).forEach(([id,k,date,note])=>rebuilt.get(id)[1+gates.indexOf(k)]=note??date);
  [...rebuilt.values()].forEach((r,i)=>check(r.every((v,j)=>j===0?v.trim().toLowerCase()===source[i+1][0].trim().toLowerCase():v===(source[i+1][j]??"")),"Round trip failed at row "+(i+2)));
  const installed=tables.map(t=>info.sheets.some(s=>s.properties.title===t.name&&s.properties.sheetId===t.id));
  check(installed.every(Boolean)||installed.every(v=>!v),"Partial installation: inspect before proceeding");
  const backup="archive_project_resource_original";
  const first=!installed[0];
  if(first&&apply){
    check(equal((await read(book,["Sheet1"]))[0],source),"Source changed; rerun");
    const requests=[{duplicateSheet:{sourceSheetId:0,newSheetId:6100,newSheetName:backup}}];
    tables.forEach((t,i)=>requests.push({addSheet:{properties:{title:t.name,sheetId:t.id,gridProperties:{rowCount:Math.max(1000,data[i].length+100),columnCount:t.columns.length,frozenRowCount:1}}}},
      {updateCells:{start:{sheetId:t.id,rowIndex:0,columnIndex:0},rows:rows(data[i]),fields:"userEnteredValue,userEnteredFormat.numberFormat"}}));
    await write(book,requests);
  }
  if(apply||!first){
    const [copy,...actual]=await read(book,[backup,...tables.map(t=>t.name)]);
    check(equal(copy,source),"Backup differs from source; inspect before proceeding");
    actual.forEach((grid,i)=>check(equal(grid.slice(0,data[i].length),data[i]),"Installed historical data failed reconciliation"));
  }
  const titles=["项目人员名单","岗位分工","名单里程碑"], grain=["一个项目的一份人员名单，可有多份历史名单","一份名单的一个已填写岗位","一份名单的一个已填写节点"];
  const keys=["roster_id","roster_id + role","roster_id + milestone"];
  const defs={roster_id:["名单标识","稳定标识；同项目不同名单分别保存。"],project_id:["项目标识","来自 Roadmap 项目主数据；展示时按 ID 读取最新项目名。"],role:["岗位","保留原表岗位，例如 TPM、ME、Camera HW。"],assignment_text:["岗位人员或说明","保留原岗位格完整文本，包括多人、换行及待定说明；不推测人员身份。"],milestone:["节点","TR、DVT Exit、PVT Exit、OK2Ship。"],milestone_date:["节点日期","确定日期；和原始节点说明互斥。"],source_note:["原始节点说明","非日期源值，包括 TBC、占位符和带括号说明；不推测日期。"]};
  check(docs[0][2][0]==="Workbook 名称"&&docs[1][0][3]==="字段名","Unexpected dictionary layout");
  const expected=[[],[]];
  tables.forEach((t,i)=>{
    const prefix=[info.properties.title,'=HYPERLINK("https://docs.google.com/spreadsheets/d/'+book+'/edit#gid='+t.id+'","打开工作簿")',t.name];
    expected[0].push([...prefix,titles[i],grain[i],keys[i],i?"roster_id → resource_rosters.roster_id":"project_id → Roadmap 项目主表","Project Resource"]);
    t.columns.forEach(k=>expected[1].push([...prefix,k,defs[k][0],k==="milestone_date"?"日期":"文本",k==="milestone_date"?"DATE":"TEXT",defs[k][1],k==="project_id"?"Roadmap 外键":k==="roster_id"&&i?"外键、联合主键":keys[i].split(" + ").includes(k)?"主键字段":"—",["milestone_date","source_note"].includes(k)?"二选一":"必填","Project Resource"]));
  });
  const requests=[];
  for(const [i,title] of ["表说明","字段说明"].entries()){
    const p=di.sheets.find(s=>s.properties.title===title).properties;
    const ours=docs[i].filter(r=>String(r[1]).includes(book));
    if(ours.length){check(equal(ours,expected[i]),"Conflicting dictionary entries");continue;}
    const start=i?docs[i].length:docs[i].findIndex(r=>r[0]==="使用约定");check(start>0,"Missing dictionary insertion point");
    if(!i)requests.push({insertDimension:{range:{sheetId:p.sheetId,dimension:"ROWS",startIndex:start,endIndex:start+expected[i].length},inheritFromBefore:true}});
    else if(start+expected[i].length>p.gridProperties.rowCount)requests.push({appendDimension:{sheetId:p.sheetId,dimension:"ROWS",length:start+expected[i].length-p.gridProperties.rowCount}});
    const payload=rows(expected[i]);payload.forEach((r,j)=>r.values[1]={userEnteredValue:{formulaValue:expected[i][j][1]}});
    requests.push({updateCells:{start:{sheetId:p.sheetId,rowIndex:start,columnIndex:0},rows:payload,fields:"userEnteredValue"}});
  }
  if(apply&&requests.length){check(equal(await read(dictionary,["表说明","字段说明"],"FORMULA"),docs),"Dictionary changed; rerun");await write(dictionary,requests);}
  if(apply){const verified=await read(dictionary,["表说明","字段说明"],"FORMULA");verified.forEach((r,i)=>check(equal(r.filter(row=>String(row[1]).includes(book)),expected[i]),"Dictionary verification failed"));}
  console.log({apply,rosters:data[0].length-1,projects:new Set(data[0].slice(1).map(r=>r[1])).size,assignments:data[1].length-1,milestones:data[2].length-1,fieldDefinitions:expected[1].length});
}
run().catch(e=>{console.error(e instanceof assert.AssertionError?e.message:"Project Resource operation failed; Sheets status: "+(e.response?.status??"unknown"));process.exitCode=1;});
