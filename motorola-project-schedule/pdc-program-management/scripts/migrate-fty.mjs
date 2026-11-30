// Run with node --experimental-strip-types --env-file=.env.local --import ./scripts/lib/pdc-maintenance-env.mjs
// Without --apply, nothing is written. Sheet1 is always retained as the source archive.
import assert from "node:assert/strict";
import {google} from "googleapis";
import {FTY_COLUMNS,FTY_SHEET,FTY_SHEET_ID,TITC_COLUMNS,stagesFor,stageFromName,percentOK} from "../src/lib/fty.ts";
const titc=process.argv.includes("--titc"),kind=titc?"titc":"fty",name=titc?"TITC":"FTY/FPY";
const cols=titc?TITC_COLUMNS:FTY_COLUMNS,title=titc?"titc_weekly":FTY_SHEET,gid=titc?16450231:FTY_SHEET_ID;
const book=titc?"1g1LBoN6Z7mizaNifGUNow3if5UXKw24YiUbYMSsgUus":"1Ibviw_l4bBwpftONOHtHLr5HqCbeo_JwWbgMXgDlbz0",dict="18N1sRSltRP7jJv4GmfDKg2D32SP1yLJkA0ELWvWQddo",apply=process.argv.includes("--apply");
const s=google.sheets({version:"v4",auth:new google.auth.GoogleAuth({scopes:["https://www.googleapis.com/auth/spreadsheets"]})}).spreadsheets;
const opts={retry:false,timeout:30000};
const get=async(id,range,mode="UNFORMATTED_VALUE")=>(await s.values.get({spreadsheetId:id,range,valueRenderOption:mode},opts)).data.values??[];
const tabs=async id=>(await s.get({spreadsheetId:id,fields:"sheets(properties(sheetId,title))"},opts)).data.sheets.map(t=>t.properties);
const update=(id,requests)=>s.batchUpdate({spreadsheetId:id,requestBody:{requests}},opts);
const dataCell=v=>v===null?{}:{userEnteredValue:typeof v==="number"?{numberValue:v}:typeof v==="boolean"?{boolValue:v}:String(v).startsWith("=")?{formulaValue:v}:{stringValue:v}};
const grid=rows=>rows.map(r=>({values:r.map(dataCell)}));
async function main(){
 const [raw,projects,entries,meta,dm,docs,fields]=await Promise.all([get(book,"Sheet1"),get(process.env.ROADMAP_SPREADSHEET_ID,"Onepage!A:B"),get(process.env.ROADMAP_SPREADSHEET_ID,"Roadmap!B:B"),tabs(book),tabs(dict),get(dict,"表说明","FORMULA"),get(dict,"字段说明","FORMULA")]);
 assert.deepEqual(raw[0],titc?["Project","Stage","TI Target","TI CWV","TC Target","TC CWV"]:["Project","Stage","FTY Target","FTY CWV","Gap"]);assert.equal(docs[2][0],"Workbook 名称");assert.equal(fields[0][3],"字段名");
 const ids=new Set(entries.slice(1).flat()), byName=new Map(projects.slice(1).filter(r=>ids.has(r[0])).map(r=>[r[1],r[0]]));
 const expected=titc?{58:["Shibuya_26","DVT2+3W","DVT1+3W"],485:["Parker_27","DVT1+4W","DVT2+4W"]}:{61:["Shibuya_26","DVT2+3W","DVT1+3W"],558:["Parker_27","DVT1+4W","DVT2+4W"]};
 const next=new Map(),changes=[],rows=[];
 for(const [i,r] of raw.entries()){if(!i||!r.some(v=>v!==""))continue;
 const [name,src]=r;assert(byName.has(name),"Unknown Roadmap project: "+name);if(!titc)assert(r[4]==null||r[4]==="");const n=i+1;let label=src;
 if(expected[n]){assert.deepEqual([name,src],expected[n].slice(0,2));label=expected[n][2];}
 const match=/^([a-z0-9]+)\+(\d+)W$/i.exec(label);assert(match,"Unknown label: "+label);const stage=stageFromName(match[1],kind);assert(stage);
 const key=JSON.stringify([name,stage]),wk=Math.max(Number(match[2]),(next.get(key)||0)+1);next.set(key,wk);
 if(label!==src||wk!==Number(match[2]))changes.push([n,name,src,stage,wk]);
 const metrics=Array.from({length:titc?4:2},(_,j)=>r[j+2]==null||r[j+2]===""?null:r[j+2]);assert(metrics.every(percentOK));
 rows.push([byName.get(name),stage,wk,...metrics,true,n]);
 }
 rows.sort((a,b)=>String(a[0]).localeCompare(String(b[0]))||stagesFor(kind).indexOf(a[1])-stagesFor(kind).indexOf(b[1])||a[2]-b[2]);
 assert.equal(new Set(rows.map(r=>JSON.stringify(r.slice(0,3)))).size,rows.length);
 console.log("Records",rows.length,"projects",new Set(rows.map(r=>r[0])).size,"relabeled",JSON.stringify(changes));
 const prefix=[name,`=HYPERLINK("https://docs.google.com/spreadsheets/d/${book}/edit#gid=${gid}","打开工作簿")`,title];
 const specs=[
 ["project_id","项目编号","Text","TEXT","Roadmap Onepage.project_id，项目改名不影响关联"],
 ["stage","项目阶段","Text","TEXT",titc?"项目选用的 EVT / DVT / PVT 系列标准里程碑":"Main 标准里程碑；Pilot/Ramp 对应 OK2Pilot/OK2Ramp"],
 ["week_offset","阶段周次","Number","INTEGER",titc?"+nW，从第 1 周开始":"+nW；0 表示阶段本身"],
 ...(titc?["ti_target","ti_cwv","tc_target","tc_cwv"]:["target","cwv"]).map(k=>[k,(titc?k.slice(0,2).toUpperCase():"FTY")+(k.endsWith("target")?" 目标":" 当前值"),"Percent","DECIMAL","0 到 1；空值表示未填，0 为有效值"]),
 ["active","显示该周","Boolean","BOOLEAN","false 表示此周已从项目中移除"],
 ["source_row","模板原行","Number","INTEGER","迁移记录对应 Sheet1 原始行号；页面新增时为空"]];
 const dictionary=[[[...prefix,titc?"项目 TI 和 TC 周指标":"项目 FTY 良率","一个项目的一个阶段周次","project_id + stage + week_offset","Roadmap 项目及项目排期",titc?"TI/TC 百分比；Gap 仅在页面计算":"FTY；百分比；Sheet1 为原始模板"]],specs.map(([key,cn,typ,sql,info],i)=>[...prefix,key,cn,typ,sql,info,i===0?"主键组成 / 外键":i<3?"主键组成":"—",(i>=3&&key!=="active")?"可空":"必填",titc?"Product Status · TITC":"Product Status · FTY"])];
 const missing=[];for(const [i,arr] of [docs,fields].entries()){const found=arr.filter(r=>r[2]===title&&String(r[1]).includes(book));if(found.length)assert.deepEqual(found,dictionary[i]);else missing.push(i);}
 const found=meta.find(t=>t.title===title);if(found)assert.equal(found.sheetId,gid);else assert(!meta.some(t=>t.sheetId===gid));
 if(!apply)return;
 if(!found){assert.deepEqual(await get(book,"Sheet1"),raw);
 await update(book,[{addSheet:{properties:{sheetId:gid,title,gridProperties:{rowCount:Math.max(1200,rows.length+100),columnCount:cols.length,frozenRowCount:1}}}},{updateCells:{start:{sheetId:gid,rowIndex:0,columnIndex:0},rows:grid([cols,...rows]),fields:"userEnteredValue"}},{repeatCell:{range:{sheetId:gid,startRowIndex:1,startColumnIndex:3,endColumnIndex:cols.length-2},cell:{userEnteredFormat:{numberFormat:{type:"PERCENT",pattern:"0.##%"}}},fields:"userEnteredFormat.numberFormat"}}]);}
 const actual=await get(book,title);assert.deepEqual(actual[0],cols);
 // Verify every source row and its ratio values before documenting a new import.
 if(!found){assert.equal(actual.length,rows.length+1);rows.forEach((r,i)=>{const a=actual[i+1];for(let j=0;j<cols.length;j++)assert.equal(a[j]===""?null:a[j],r[j]);});}
 if(missing.length)await update(dict,missing.map(i=>({appendCells:{sheetId:dm.find(t=>t.title===(i?"字段说明":"表说明")).sheetId,rows:grid(dictionary[i]),fields:"userEnteredValue"}})));
 for(const [i,tab] of ["表说明","字段说明"].entries())assert.deepEqual((await get(dict,tab,"FORMULA")).filter(r=>r[2]===title&&String(r[1]).includes(book)),dictionary[i]);
 console.log("Verified database, dictionary and source retained.");
}
main().catch(e=>{console.error("Migration stopped:",e.response?.data?.error?.message||e.message);process.exitCode=1;});
