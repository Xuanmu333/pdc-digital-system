// One-time IoT import: provide the verified backup directory; --apply enables writes.
import "./lib/pdc-maintenance-env.mjs";
import assert from "node:assert/strict";
import {isDeepStrictEqual as equal} from "node:util";
import {readFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {join} from "node:path";
import {google} from "googleapis";
import {ODM_BOOK as book, HISTORICAL_TOTALS as history, TABLES, serialDate} from "../src/lib/odm-reviews.ts";
import {BREAKDOWN as target, breakdownDictionary, normalizeBreakdown} from "./lib/odm-qbr-breakdown.mjs";
import {historyDictionary} from "./lib/odm-history.mjs";

const dict="18N1sRSltRP7jJv4GmfDKg2D32SP1yLJkA0ELWvWQddo",source="QBR Breakdown",sourceId=154432806;
const tabs=["表说明","字段说明"],dependencies=[TABLES.suppliers.name,TABLES.dimensions.name,history.name];
const periods=new Map([["F27 Q1",serialDate("2026-04-01")],["F27 Q2",serialDate("2026-07-01")]]);
const api=google.sheets({version:"v4",auth:new google.auth.GoogleAuth({scopes:["https://www.googleapis.com/auth/spreadsheets"]})}).spreadsheets;
const opts={timeout:90000,retry:false},q=n=>"'"+n.replaceAll("'","''")+"'";
const grids=async(id,names,render="UNFORMATTED_VALUE")=>(await api.values.batchGet({spreadsheetId:id,ranges:names.map(q),valueRenderOption:render},opts)).data.valueRanges.map(v=>v.values??[]);
const meta=async id=>(await api.get({spreadsheetId:id,fields:"properties(title),sheets(properties,charts),namedRanges"},opts)).data;
const native=async()=>(await api.get({spreadsheetId:book,ranges:[q(source)],includeGridData:true},opts)).data.sheets[0];
const write=async(id,requests)=>{if(requests.length)await api.batchUpdate({spreadsheetId:id,requestBody:{requests}},opts);};
const same=(a,b,msg)=>assert(equal(a,b),msg);
const cells=(sheetId,r,c,rows,links=false)=>({updateCells:{start:{sheetId,rowIndex:r,columnIndex:c},fields:"userEnteredValue",rows:rows.map(row=>({values:row.map((v,j)=>({userEnteredValue:links&&j===1?{formulaValue:v}:typeof v==="number"?{numberValue:v}:{stringValue:v}}))}))}});

function dictionaryPlan(wb,dm,all){
  const expected=breakdownDictionary(wb.properties.title),edits=[],after=[],oldCounts=[];
  const ours=r=>String(r[1]).includes("/d/"+book+"/");
  assert(all[0][2][0]==="Workbook 名称"&&all[1][0][3]==="字段名","Unexpected dictionary structure");
  for(const [i,original] of all.entries()){
    const sheetId=dm.sheets.find(s=>s.properties.title===tabs[i]).properties.sheetId;
    const old=original.flatMap((r,n)=>ours(r)&&r[2]===source?[n]:[]);
    oldCounts.push(old.length);
    for(const n of old.toReversed())edits.push({deleteDimension:{range:{sheetId,dimension:"ROWS",startIndex:n,endIndex:n+1}}});
    const arr=original.filter((_,n)=>!old.includes(n)).map(r=>r.slice());
    if(i===0){
      const n=arr.findIndex(r=>ours(r)&&r[2]===history.name),desc=historyDictionary(wb.properties.title)[0][0][3];
      assert(n>=0&&[desc,"供应商历史总分（无评分明细）"].includes(arr[n][3]),"Unexpected history dictionary description");
      if(arr[n][3]!==desc){arr[n][3]=desc;edits.push(cells(sheetId,n,3,[[desc]]));}
    }
    const existing=arr.filter(r=>ours(r)&&r[2]===target.name);
    if(existing.length)same(existing,expected[i],"Conflicting target dictionary entries");
    else{
      const n=arr.findLastIndex(ours)+1;assert(n>3,"Missing ODM dictionary section");
      edits.push({insertDimension:{range:{sheetId,dimension:"ROWS",startIndex:n,endIndex:n+expected[i].length},inheritFromBefore:true}},cells(sheetId,n,0,expected[i],true));
      arr.splice(n,0,...expected[i]);
    }
    after.push(arr);
  }
  return {edits,after,oldCounts};
}
function createTable(rows){
  const sheetId=target.id;
  return [{addSheet:{properties:{sheetId,title:target.name,gridProperties:{rowCount:1000,columnCount:target.columns.length,frozenRowCount:1}}}},
    cells(sheetId,0,0,rows),
    {repeatCell:{range:{sheetId,startRowIndex:0,endRowIndex:1},cell:{userEnteredFormat:{backgroundColor:{red:.1,green:.15,blue:.23},textFormat:{bold:true,foregroundColor:{red:1,green:1,blue:1}}}},fields:"userEnteredFormat"}},
    {repeatCell:{range:{sheetId,startRowIndex:1,startColumnIndex:2,endColumnIndex:3},cell:{userEnteredFormat:{numberFormat:{type:"DATE",pattern:"yyyy-mm-dd"}}},fields:"userEnteredFormat.numberFormat"}},
    ...[[0,6,165],[1,2,320]].map(([startIndex,endIndex,pixelSize])=>({updateDimensionProperties:{range:{sheetId,dimension:"COLUMNS",startIndex,endIndex},properties:{pixelSize},fields:"pixelSize"}}))];
}
async function main(){
  const [dir,flag]=process.argv.slice(2);assert(dir&&[undefined,"--apply"].includes(flag),"Expected backup directory and optional --apply");
  const manifest=JSON.parse(await readFile(join(dir,"manifest.json"),"utf8"));
  for(const file of ["ODM score.xlsx","Fields Explain.xlsx","source.json"])assert.equal(createHash("sha256").update(await readFile(join(dir,file))).digest("hex"),manifest[file],"Backup checksum failed");
  const backed=JSON.parse(await readFile(join(dir,"source.json"),"utf8"));assert.equal(backed.properties.sheetId,sourceId);assert.equal(backed.properties.title,source);
  const [wb,dm,all]=await Promise.all([meta(book),meta(dict),grids(dict,tabs,"FORMULA")]);
  console.log("Read workbook and dictionary.");
  const present=wb.sheets.find(s=>s.properties.title===source||s.properties.sheetId===sourceId);
  const targetTab=wb.sheets.find(s=>s.properties.title===target.name||s.properties.sheetId===target.id);
  if(targetTab)assert(targetTab.properties.title===target.name&&targetTab.properties.sheetId===target.id,"Target ID/name conflict");
  if(present)assert(present.properties.title===source&&present.properties.sheetId===sourceId,"Source ID/name conflict");
  // Read all retained rows to check references and prove no active table was altered.
  const retained=wb.sheets.filter(s=>s!==present&&s!==targetTab).map(s=>s.properties.title);
  const [formal,formulas]=await Promise.all([grids(book,retained),grids(book,retained,"FORMULA")]);
  const ref=x=>x&&typeof x==="object"&&(x.sheetId===sourceId||Object.values(x).some(ref));
  assert(!ref(wb.namedRanges??[])&&!wb.sheets.filter(s=>s!==present).some(s=>ref(s.charts??[])),"Source has range/chart dependencies");
  assert(!formulas.flat(2).some(x=>typeof x==="string"&&x.startsWith("=")&&x.toLowerCase().includes(source.toLowerCase())),"Retained sheet formula references source");
  const src=backed.data[0].rowData.map(r=>(r.values??[]).map(c=>{const v=c.userEnteredValue??{};assert(!v.formulaValue,"Unexpected formula");return v.numberValue??v.stringValue??"";}));
  for(const r of src)while(r.length&&r.at(-1)==="")r.pop();
  while(src.length&&!src.at(-1).length)src.pop();
  const data=[target.columns,...normalizeBreakdown(src,backed.merges??[],...dependencies.map(n=>formal[retained.indexOf(n)]),periods)];
  const plan=dictionaryPlan(wb,dm,all);
  const verifyTarget=async()=>same((await grids(book,[target.name]))[0],data,"Stored breakdown differs from source");
  const verifySource=async()=>same(await native(),backed,"Source has changed since backup");
  if(targetTab)await verifyTarget();
  if(present)await verifySource();else assert(targetTab&&!plan.edits.length,"Missing source without completed migration");
  console.log("Verified candidate:",data.length-1,"scores;",src.length-2,"published totals; dictionary legacy rows:",plan.oldCounts);
  if(flag!=="--apply")return;
  if(!targetTab)await write(book,createTable(data));
  await verifyTarget();
  console.log("Re-read and verified all stored dimension scores.");
  same(await grids(dict,tabs,"FORMULA"),all,"Dictionary changed while importing");
  await write(dict,plan.edits);
  same(await grids(dict,tabs,"FORMULA"),plan.after,"Dictionary verification failed");
  console.log("Re-read and verified both dictionary tabs.");
  same(await grids(book,retained),formal,"Retained tables changed: not deleting source");
  if(present){await verifySource();await write(book,[{deleteSheet:{sheetId:sourceId}}]);}
  const final=await meta(book);same(final.sheets.map(s=>s.properties.title).sort(),[...retained,target.name].sort(),"Unexpected final tables");
  await verifyTarget();
  console.log("Verified on Google Sheets:",data.length-1,"scores, all published totals unchanged, 6 field definitions, original tab retired.");
}
main().catch(e=>{
  const reason=String(e.response?.data?.error?.message??e.message??e.code??e.name).split("\n")[0];
  console.error(reason.replace(/https?:\S+|[\w.\-]{28,}/g,"[redacted]").slice(0,240));
  process.exitCode=1;
});
