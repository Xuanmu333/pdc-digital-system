import {createHash} from "node:crypto";
import assert from "node:assert/strict";
import {google} from "googleapis";
import {ALT_BOOK as book,ALT_TABLES,ALT_PRODUCT_TABLE as types} from "../src/lib/alt-dvt.ts";
const api=google.sheets({version:"v4",auth:new google.auth.GoogleAuth({scopes:["https://www.googleapis.com/auth/spreadsheets"]})}).spreadsheets;
const dict="18N1sRSltRP7jJv4GmfDKg2D32SP1yLJkA0ELWvWQddo",products=["Earbuds","Watch/Band"];
async function read(spreadsheetId,ranges){console.log("Reading:",ranges.join(", "));return (await api.values.batchGet({spreadsheetId,ranges,valueRenderOption:"FORMULA"},{timeout:25000,retry:false})).data.valueRanges.map(v=>v.values??[]);}
function cellRows(rows){return rows.map(r=>({values:r.map((v,j)=>({userEnteredValue:j===1&&v.startsWith("=HYPERLINK(")?{formulaValue:v}:{stringValue:v}}))}));}
async function write(spreadsheetId,requests){if(requests.length)await api.batchUpdate({spreadsheetId,requestBody:{requests}},{retry:false});}
async function syncDictionary(tables,fields,apply){
 const prefix=["ALT/DVT Summary",`=HYPERLINK("https://docs.google.com/spreadsheets/d/${book}/edit#gid=${types.gid}","打开工作簿")`,types.name];
 const rule="Add test case 依据 Roadmap Product Family 匹配标准；手机系列使用 Phone，Earbuds 与 Watch/Band 分开；编辑共享库可查看所有类型。导入两张穿戴标准表时，category 取来源产品类型，testing_standard 取第一列分组，testing_item 取第二列。";
 const expected=[
  [[...prefix,"共享测试项产品类型","按稳定测试项编号关联产品类型","test_id","alt_tests.test_id / Roadmap Product Family",rule]],
  [[...prefix,"test_id","共享标准测试项稳定编号","TEXT","TEXT","关联 alt_tests.test_id；排序不改变关联","主键","必填","Product Status · ALT/DVT Summary"],
   [...prefix,"product_type","适用产品类型","TEXT","TEXT",rule,"—","必填","Product Status · ALT/DVT Summary"]]];
 const titles=["表说明","字段说明"];
 assert.equal(tables[2][0],"Workbook 名称");assert.equal(fields[0][3],"字段名");
 const meta=(await api.get({spreadsheetId:dict,fields:"sheets(properties(sheetId,title))"})).data.sheets;
 const requests=[];
 for(const [i,rows] of [tables,fields].entries()){
  const sheetId=meta.find(s=>s.properties.title===titles[i]).properties.sheetId;
  for(const target of expected[i]){
   const matches=rows.map((r,k)=>({r,k})).filter(({r})=>r[2]===types.name&&(!i||r[3]===target[3]));
   assert(matches.length<=1,"Duplicate dictionary entry");
   if(!matches.length)requests.push({appendCells:{sheetId,rows:cellRows([target]),fields:"userEnteredValue"}});
   else if(!target.every((v,j)=>v===matches[0].r[j]))requests.push({updateCells:{start:{sheetId,rowIndex:matches[0].k,columnIndex:0},rows:cellRows([target]),fields:"userEnteredValue"}});
  }
 }
 console.log("Fields Explain changes:",requests.length);
 if(!apply)return;
 await write(dict,requests);
 const saved=await read(dict,titles);
 for(const [i,targets] of expected.entries())for(const target of targets)assert(saved[i].some(r=>target.every((v,j)=>v===r[j])),"Dictionary verification failed");
 console.log("Verified table description and 2 field definitions.");
}
async function run(){
 const [ears,watch,catalog,assignments]=await read(book,["'Earbuds'","'Watch/Band'","alt_tests",types.name]);
 const [tables,fields]=await read(dict,["表说明","字段说明"]);
 assert.deepEqual(catalog[0],ALT_TABLES[0].columns);assert.deepEqual(assignments[0],types.columns);
 const byId=new Map(catalog.slice(1).map(r=>[r[0],r])),byType=new Map(assignments.slice(1));
 assert.equal(byId.size,catalog.length-1);assert.equal(byType.size,assignments.length-1);
 const expected=[],adds=[],links=[],seen=new Set();
 for(const [i,rows] of [ears,watch].entries()){
  const product=products[i];let group="",count=0;
  for(const r of rows){
   if(!r.some(v=>String(v).trim()))continue;
   assert(r.length<=2&&typeof r[1]==="string","Unexpected source columns");
   group=r[0]?.trim()||group;const name=r[1].trim();
   assert(group&&name&&group.length<=500&&name.length<=500&&!name.startsWith("="),"Invalid source item");
   const signature=JSON.stringify([product,group,name]);
   if(seen.has(signature))continue;seen.add(signature);count++;
   const key="wearable-"+createHash("sha256").update(signature).digest("hex").slice(0,32);
   const matches=catalog.slice(1).filter(([id,owner,,s,n])=>!owner&&byType.get(id)===product&&s===group&&n===name);assert(matches.length<=1,"Ambiguous existing standard");
   const id=byId.has(key)?key:matches[0]?.[0]??key;
   if(byId.has(id)){assert(!byId.get(id)[1]&&byType.get(id)===product,"Existing ID conflict");}
   else {assert(!byType.has(id));adds.push([id,"",product,group,name]);links.push([id,product]);}
   expected.push([id,product]);
  }
  console.log(product,"source rows:",rows.length,"unique standards:",count);
 }
 const apply=process.argv.includes("--apply");
 console.log("Standards to append:",adds.length);
 if(apply&&adds.length){
  const req=(sheetId,records)=>({appendCells:{sheetId,rows:records.map(row=>({values:row.map(stringValue=>({userEnteredValue:{stringValue}}))})),fields:"userEnteredValue"}});
  await write(book,[req(ALT_TABLES[0].gid,adds),req(types.gid,links)]);
 }
 if(apply){
  const [a,b]=await read(book,["alt_tests",types.name]);
  const saved=new Map(a.slice(1).map(r=>[r[0],r])),savedTypes=new Map(b.slice(1));
  assert.equal(saved.size,a.length-1);assert.equal(savedTypes.size,b.length-1);
  for(const row of adds)assert.deepEqual(saved.get(row[0]),row);
  for(const [id,type] of expected)assert(saved.has(id)&&savedTypes.get(id)===type);
  console.log("Verified catalog and product types:",expected.length,"original Phone cases:",[...savedTypes].filter(([id,type])=>id.startsWith("template-")&&type==="Phone").length);
 }
 await syncDictionary(tables,fields,apply);
}
run().catch(e=>{console.error("Import stopped:",e.response?.data?.error?.message??e.message);process.exitCode=1;});
