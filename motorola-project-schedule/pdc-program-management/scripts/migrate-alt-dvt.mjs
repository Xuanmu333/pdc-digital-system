// Dry run by default. Original Sheet1 and Sheet2 are never modified.
import assert from "node:assert/strict";
import {google} from "googleapis";
import {ALT_BOOK as book, ALT_STAGES, ALT_TABLES as tables} from "../src/lib/alt-dvt.ts";
const dict="18N1sRSltRP7jJv4GmfDKg2D32SP1yLJkA0ELWvWQddo", apply=process.argv.includes("--apply");
const api=google.sheets({version:"v4",auth:new google.auth.GoogleAuth({scopes:["https://www.googleapis.com/auth/spreadsheets"]})}).spreadsheets;
const read=async(id,range,mode="UNFORMATTED_VALUE")=>(await api.values.get({spreadsheetId:id,range,valueRenderOption:mode})).data.values??[];
const meta=async id=>(await api.get({spreadsheetId:id,fields:"sheets(properties(sheetId,title))"})).data.sheets.map(s=>s.properties);
const values=(rows,dictionary=false)=>rows.map(r=>({values:r.map((v,j)=>({userEnteredValue:typeof v==="number"?{numberValue:v}:typeof v==="boolean"?{boolValue:v}:dictionary&&j===1?{formulaValue:v}:{stringValue:v}}))}));
const write=(id,requests)=>api.batchUpdate({spreadsheetId:id,requestBody:{requests}},{retry:false});
async function migrate(){
 const rm=process.env.ROADMAP_SPREADSHEET_ID;
 const [template,actual,projects,roster,tabs,dTabs,docs,fields]=await Promise.all([read(book,"Sheet1"),read(book,"Sheet2"),read(rm,"Onepage!A:B"),read(rm,"Roadmap!B:B"),meta(book),meta(dict),read(dict,"表说明","FORMULA"),read(dict,"字段说明","FORMULA")]);
 assert.deepEqual(template[0],["Category","Testing standard","Testing Items"]);assert.deepEqual(actual[0].slice(0,4),["Project",...template[0]]);assert.equal(template.length,actual.length);
 const names=new Set(actual.slice(1).map(r=>r[0]).filter(Boolean));assert.deepEqual([...names],["Orlando_26"]);
 const match=projects.slice(1).filter(r=>names.has(r[1])&&roster.slice(1).some(k=>k[0]===r[0]));assert.equal(match.length,1);const project=match[0][0];
 const cols=actual[0].slice(4).map(c=>{const m=/^(\S+) (\d+)(?:st|nd|rd|th)$/.exec(c);assert(m&&ALT_STAGES.includes(m[1]));return [m[1],Number(m[2])];});
 const groups=[...new Set(cols.map(c=>c[0]))].map(stage=>{const ranks=cols.filter(c=>c[0]===stage).map(c=>c[1]);assert.deepEqual(ranks,ranks.map((_,i)=>i+1));return [project,stage,ranks.length];});
 const tests=[],selection=[],results=[];let category="",standard="";
 template.slice(1).forEach((r,i)=>{const a=actual[i+1];category=r[0]||category;standard=r[1]||standard;assert(category&&standard&&r[2]);
  assert.equal(a[1]||"",r[0]||"");assert.equal(a[2]||"",r[1]||"");assert.equal(a[3].replaceAll("须","須").replaceAll("损","損"),r[2]);assert(a.length<=actual[0].length);
  const id="template-"+(i+2);tests.push([id,"",category,standard,r[2]]);
  const before=results.length;
  cols.forEach(([stage,rank],j)=>{const v=a[j+4];if(v!=null&&String(v).trim()!=="")results.push([project,id,stage,rank,v]);});
  selection.push([project,id,results.length>before]);
 });
 const usedGroups=groups.map(([p,stage])=>{
  const ranks=[...new Set(results.filter(r=>r[2]===stage).map(r=>r[3]))].sort((a,b)=>a-b);
  assert.deepEqual(ranks,ranks.map((_,i)=>i+1),"Cannot renumber suppliers across an empty middle column.");
  return [p,stage,ranks.length];
 });
 const data=[tests,selection,usedGroups,results],present=tables.map(t=>tabs.find(s=>s.title===t.name));assert(present.every(Boolean)||present.every(p=>!p),"Partial migration: review before continuing.");
 if(process.argv.includes("--repair-history")){
  const marker="pdc.altDvt.Orlando26.sparseHistory.v1";
  const repaired=(await api.developerMetadata.search({spreadsheetId:book,requestBody:{dataFilters:[{developerMetadataLookup:{metadataKey:marker}}]}})).data.matchedDeveloperMetadata?.length;
  if(repaired){console.log("Historical selection already corrected; later project edits are preserved.");return;}
  const changes=[];
  for(const [i,t] of tables.entries()){
   assert.equal(present[i]?.sheetId,t.gid);
   const [header,...rows]=await read(book,t.name);assert.deepEqual(header,[...t.columns]);
   const scoped=rows.map((r,j)=>({r,j})).filter(({r})=>i?r[0]===project:r[1]==="");
   const original=i===1?selection.map(([p,id])=>[p,id,true]):i===2?groups:data[i];
   assert.deepEqual(scoped.map(({r})=>r),original,"Existing records differ from original import: "+t.name);
   if(i===1||i===2)scoped.forEach(({r,j},k)=>{if(r[2]!==data[i][k][2])changes.push({updateCells:{start:{sheetId:t.gid,rowIndex:j+1,columnIndex:2},rows:values([[data[i][k][2]]]),fields:"userEnteredValue"}});});
  }
  console.log("Orlando_26:",selection.filter(r=>r[2]).length,"selected tests;",usedGroups,"suppliers;",results.length,"results;",changes.length,"settings to update.");
  if(!apply)return;
  assert.deepEqual(actual,await read(book,"Sheet2"));
  await write(book,[...changes,{createDeveloperMetadata:{developerMetadata:{metadataKey:marker,metadataValue:"1",location:{spreadsheet:true},visibility:"DOCUMENT"}}}]);
  for(const [i,t] of tables.entries()){
   const saved=(await read(book,t.name)).slice(1).filter(r=>i?r[0]===project:r[1]==="");
   assert.deepEqual(saved,data[i]);
  }
  console.log("Verified project selection, supplier columns, catalog and every result.");return;
 }
 const notes={test_id:"测试项稳定编号",owner_project_id:"自定义项所属 Roadmap 项目；空为共享模板",category:"模板分类",testing_standard:"测试规范",testing_item:"测试项名称",project_id:"Roadmap Onepage 项目编号",selected:"项目当前是否选用；取消不删除成绩",stage:"项目 HW Schedule 的标准 DVT / PVT 阶段",supplier_count:"该阶段启用的供应商数量，0 表示不启用",supplier_rank:"该阶段第几供，从 1 开始",result:"实际结果，保留数值（含零）或文本；空值未填"};
 const descriptions=["模板及项目自定义测试项","每项目每测试项的选用状态","每项目每阶段的供应商数量","每项目、测试项、阶段、供应商的实测结果"];
 const keys=[["test_id"],["project_id","test_id"],["project_id","stage"],["project_id","test_id","stage","supplier_rank"]];
 const tableDocs=[],fieldDocs=[];
 tables.forEach((t,i)=>{const prefix=["ALT/DVT Summary",`=HYPERLINK("https://docs.google.com/spreadsheets/d/${book}/edit#gid=${t.gid}","打开工作簿")`,t.name];tableDocs.push([...prefix,descriptions[i],descriptions[i],keys[i].join(" + "),"Roadmap / HW Schedule","Sheet1 和 Sheet2 保留为迁移原始记录"]);
  for(const k of t.columns){const type=k==="selected"?"BOOLEAN":k.startsWith("supplier_")?"INTEGER":k==="result"?"NUMBER / TEXT":"TEXT";fieldDocs.push([...prefix,k,notes[k],type,type,notes[k],keys[i].includes(k)?"主键组成":"—",["result","owner_project_id"].includes(k)?"可空":"必填","Product Status · ALT/DVT Summary"]);}
 });
 assert.equal(docs[2][0],"Workbook 名称");assert.equal(fields[0][3],"字段名");
 const expected=[tableDocs,fieldDocs],missing=expected.map((arr,i)=>arr.filter(row=>{const matches=[docs,fields][i].filter(r=>r[2]===row[2]&&(!i||r[3]===row[3]));if(matches.length)assert.deepEqual(matches,[row]);return !matches.length;}));
 console.log("Orlando_26:",data.map((r,i)=>tables[i].name+"="+r.length).join(", "),"dictionary:",missing.map(r=>r.length).join("/"));
 if(!apply)return;
 if(!present[0]){
  assert.deepEqual(template,await read(book,"Sheet1"));assert.deepEqual(actual,await read(book,"Sheet2"));
  await write(book,tables.flatMap((t,i)=>[{addSheet:{properties:{title:t.name,sheetId:t.gid,gridProperties:{frozenRowCount:1,columnCount:t.columns.length,rowCount:Math.max(1000,data[i].length+1)}}}},{updateCells:{start:{sheetId:t.gid,rowIndex:0,columnIndex:0},rows:values([t.columns,...data[i]]),fields:"userEnteredValue"}}]));
 }
 for(const [i,t] of tables.entries()){const saved=await read(book,t.name);assert.deepEqual(saved[0],[...t.columns]);if(!present[0])assert.deepEqual(saved.slice(1),data[i]);else assert.equal(present[i].sheetId,t.gid);}
 const requests=missing.flatMap((rows,i)=>rows.length?[{appendCells:{sheetId:dTabs.find(t=>t.title===(i?"字段说明":"表说明")).sheetId,rows:values(rows,true),fields:"userEnteredValue"}}]:[]);if(requests.length)await write(dict,requests);
 for(const [i,tab] of ["表说明","字段说明"].entries()){const stored=await read(dict,tab,"FORMULA");for(const r of expected[i])assert.deepEqual(stored.find(x=>x[2]===r[2]&&(!i||x[3]===r[3])),r);}
 console.log("Verified database and field dictionary.");
}
migrate().catch(e=>{console.error("ALT/DVT migration stopped:",e.response?.data?.error?.message??e.message);process.exitCode=1;});
