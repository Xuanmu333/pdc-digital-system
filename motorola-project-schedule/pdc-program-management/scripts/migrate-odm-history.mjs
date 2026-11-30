// One-time migration. Back up, inspect the exports, then --apply <backup-directory>.
import "./lib/pdc-maintenance-env.mjs";
import assert from "node:assert/strict";
import {mkdir,mkdtemp,writeFile,readFile} from "node:fs/promises";
import {homedir} from "node:os";
import {join} from "node:path";
import {createHash} from "node:crypto";
import {google} from "googleapis";
import {ODM_BOOK as book,TABLES,HISTORICAL_TOTALS as history} from "../src/lib/odm-reviews.ts";
import {normalizeHistory,historyDictionary} from "./lib/odm-history.mjs";
import {templateRules,templateGrids,INITIAL_RULES} from "./lib/odm-review-template.mjs";

const dict="18N1sRSltRP7jJv4GmfDKg2D32SP1yLJkA0ELWvWQddo";
const retired=[["mtr orginal",1475365489],["qbr orginal",1440300998],["archive_mtr_template",0],["archive_qbr_template",1601709622]];
const names=retired.map(([name])=>name),docNames=["表说明","字段说明"];
const options={timeout:30000,retry:false};
const sheets=google.sheets({version:"v4",auth:new google.auth.GoogleAuth({scopes:["https://www.googleapis.com/auth/spreadsheets"]})}).spreadsheets;
const drive=google.drive({version:"v3",auth:new google.auth.GoogleAuth({scopes:["https://www.googleapis.com/auth/drive.readonly"]})}).files;
const quoted=n=>"'"+n.replaceAll("'","''")+"'";
const read=async(id,n,mode="UNFORMATTED_VALUE")=>(await sheets.values.batchGet({spreadsheetId:id,ranges:n.map(quoted),valueRenderOption:mode},options)).data.valueRanges.map(x=>x.values??[]);
const meta=async id=>(await sheets.get({spreadsheetId:id,fields:"properties(title),sheets(properties,merges,charts),namedRanges"},options)).data;
const write=async(id,requests)=>{if(requests.length)await sheets.batchUpdate({spreadsheetId:id,requestBody:{requests}},options);};
const tab=(wb,n)=>wb.sheets.find(s=>s.properties.title===n);
const same=(a,b,msg)=>assert(JSON.stringify(a)===JSON.stringify(b),msg);
const hash=data=>createHash("sha256").update(data).digest("hex");
const cells=(rows,links=false)=>rows.map(row=>({values:row.map((v,i)=>({userEnteredValue:links&&i===1?{formulaValue:v}:typeof v==="number"?{numberValue:v}:{stringValue:v}}))}));
const writeCells=(id,row,rows,links=false)=>({updateCells:{start:{sheetId:id,rowIndex:row,columnIndex:0},rows:cells(rows,links),fields:"userEnteredValue"}});
const tables=Object.values(TABLES);
async function snapshot(){
  const [wb,dm,raw,form,formal,docs]=await Promise.all([meta(book),meta(dict),read(book,names),read(book,names,"FORMULA"),read(book,tables.map(t=>t.name)),read(dict,docNames,"FORMULA")]);
  retired.forEach(([n,id])=>assert.equal(tab(wb,n)?.properties.sheetId,id,"Unexpected source tab: "+n));
  tables.forEach((t,i)=>{assert.equal(tab(wb,t.name)?.properties.sheetId,t.id);same(formal[i][0],t.columns,"Formal schema changed: "+t.name);});
  const seed=templateGrids(templateRules(raw[2],raw[3]),"");
  for(const k of ["categories","criteria","modes","dimensions"]){same(formal[tables.indexOf(TABLES[k])].slice(1).filter(r=>r[0]===INITIAL_RULES),seed[k],"Template definitions differ: "+k);}
  return {wb,dm,raw,form,formal,docs};
}
function plan(s){
  const suppliers=s.formal[tables.indexOf(TABLES.suppliers)].slice(1);
  const groups=["MTR","QBR"].map((type,i)=>normalizeHistory(type,s.raw[i],tab(s.wb,names[i]).merges??[],suppliers));
  return {rows:groups.flatMap(g=>g.rows),counts:groups.map(g=>({scores:g.rows.length,missing:g.blanks}))};
}
const relevant=s=>({raw:s.raw,form:s.form,merges:names.map(n=>tab(s.wb,n).merges??[]),suppliers:s.formal[tables.indexOf(TABLES.suppliers)]});
async function checkDependencies(wb){
  const kept=wb.sheets.filter(s=>!names.includes(s.properties.title));
  const referenced=new Set(retired.map(([,id])=>id));
  const hasOldRange=x=>x&&typeof x==="object"&&(("sheetId" in x&&referenced.has(x.sheetId))||Object.values(x).some(hasOldRange));
  assert(!hasOldRange(wb.namedRanges??[])&&!kept.some(s=>hasOldRange(s.charts??[])),"Named range or retained chart depends on old tab");
  const g=await read(book,kept.map(s=>s.properties.title),"FORMULA");
  for(const v of g.flat(2))if(typeof v==="string"&&v.startsWith("="))assert(!names.some(n=>v.toLowerCase().includes(n.toLowerCase())),"Live formula depends on old tab");
}
async function backup(s){
  const root=join(homedir(),"Library","Application Support","PDC Program Management","backups");await mkdir(root,{recursive:true,mode:0o700});
  const dir=await mkdtemp(join(root,"odm-history-")),files={};
  for(const [n,id] of [["ODM score",book],["Fields Explain",dict]]){
    const {data}=await drive.export({fileId:id,mimeType:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"},{...options,responseType:"arraybuffer"});
    const buf=Buffer.from(data);assert(buf.length>1000&&buf.readUInt16LE()===0x4b50,"Invalid backup");
    await writeFile(join(dir,n+".xlsx"),buf,{mode:0o600});files[n+".xlsx"]=hash(buf);
  }
  const native=(await sheets.get({spreadsheetId:book,ranges:names.map(quoted),includeGridData:true},options)).data;
  await writeFile(join(dir,"source-tabs.json"),JSON.stringify(native),{mode:0o600});files["source-tabs.json"]=hash(JSON.stringify(native));
  await writeFile(join(dir,"snapshot.json"),JSON.stringify(s),{mode:0o600});
  await writeFile(join(dir,"manifest.json"),JSON.stringify({...files,"snapshot.json":hash(JSON.stringify(s))}),{mode:0o600});
  console.log("Backup:",dir);
}
function docsPlan(s){
  const expected=historyDictionary(s.wb.properties.title),requests=[],after=[];
  for(let i=0;i<2;i++){
    const arr=s.docs[i],p=tab(s.dm,docNames[i]).properties;
    assert((i?arr[0][3]:arr[2][0])===(i?"字段名":"Workbook 名称"),"Dictionary layout changed");
    const owned=r=>String(r[1]).includes(book);
    // Remove only this workbook's retired entries. Never touch another workbook with a matching tab name.
    const old=arr.flatMap((r,idx)=>owned(r)&&names.includes(r[2])?[idx]:[]);
    for(const idx of old.toReversed())requests.push({deleteDimension:{range:{sheetId:p.sheetId,dimension:"ROWS",startIndex:idx,endIndex:idx+1}}});
    const keep=arr.filter((_,idx)=>!old.includes(idx));
    const entries=keep.filter(r=>owned(r)&&r[2]===history.name);
    if(entries.length){same(entries,expected[i],"Existing history dictionary differs");after.push(keep);continue;}
    const idx=keep.findLastIndex(r=>owned(r))+1;assert(idx>(i?1:3),"No existing ODM dictionary section");
    requests.push({insertDimension:{range:{sheetId:p.sheetId,dimension:"ROWS",startIndex:idx,endIndex:idx+expected[i].length},inheritFromBefore:true}},writeCells(p.sheetId,idx,expected[i],true));
    after.push([...keep.slice(0,idx),...expected[i],...keep.slice(idx)]);
  }
  return {requests,after};
}
async function migrate(s,dir){
  const manifest=JSON.parse(await readFile(join(dir,"manifest.json"),"utf8"));
  for(const file of ["ODM score.xlsx","Fields Explain.xlsx","source-tabs.json","snapshot.json"])assert.equal(hash(await readFile(join(dir,file))),manifest[file],"Invalid backup file: "+file);
  const prior=JSON.parse(await readFile(join(dir,"snapshot.json"),"utf8"));
  same(relevant(s),relevant(prior),"Source or supplier changed after backup");
  const {rows}=plan(s),target=[history.columns,...rows],existing=tab(s.wb,history.name);
  const checkTotals=async()=>same((await read(book,[history.name]))[0],target,"Historical totals do not match all original score cells");
  const d=docsPlan(s);
  if(!existing){
    assert(!s.wb.sheets.some(x=>x.properties.sheetId===history.id),"Destination id collision");
    const id=history.id;
    await write(book,[{addSheet:{properties:{sheetId:id,title:history.name,gridProperties:{rowCount:Math.max(1000,target.length),columnCount:5,frozenRowCount:1}}}},
      writeCells(id,0,target),{repeatCell:{range:{sheetId:id,startRowIndex:0,endRowIndex:1},cell:{userEnteredFormat:{backgroundColor:{red:.1,green:.15,blue:.23},textFormat:{bold:true,foregroundColor:{red:1,green:1,blue:1}}}},fields:"userEnteredFormat"}},
      {repeatCell:{range:{sheetId:id,startRowIndex:1,startColumnIndex:3,endColumnIndex:4},cell:{userEnteredFormat:{numberFormat:{type:"DATE",pattern:"yyyy-mm-dd"}}},fields:"userEnteredFormat.numberFormat"}},
      {updateDimensionProperties:{range:{sheetId:id,dimension:"COLUMNS",startIndex:0,endIndex:5},properties:{pixelSize:170},fields:"pixelSize"}},
      {updateDimensionProperties:{range:{sheetId:id,dimension:"COLUMNS",startIndex:2,endIndex:3},properties:{pixelSize:320},fields:"pixelSize"}}]);
  }else assert.equal(existing.properties.sheetId,history.id);
  await checkTotals();
  same(await read(dict,docNames,"FORMULA"),s.docs,"Dictionary changed; stopped before write");
  await write(dict,d.requests);same(await read(dict,docNames,"FORMULA"),d.after,"Dictionary verification failed");
  const final=await snapshot();same(relevant(final),relevant(prior),"Source changed during verification");
  const saved=JSON.parse(await readFile(join(dir,"source-tabs.json"),"utf8")).sheets;
  const current=(await sheets.get({spreadsheetId:book,ranges:names.map(quoted),includeGridData:true},options)).data.sheets;
  same(current,saved,"Source tabs changed since backup");await checkDependencies(final.wb);await checkTotals();
  await write(book,retired.map(([,sheetId])=>({deleteSheet:{sheetId}})));
  const end=await meta(book);retired.forEach(([n])=>assert(!tab(end,n),"Old table still present"));await checkTotals();
  same((await read(book,tables.map(t=>t.name))).map(r=>r[0]),tables.map(t=>t.columns),"Existing database headers changed");
  same(await read(dict,docNames,"FORMULA"),d.after,"Dictionary changed during migration");
  console.log("Verified all imported totals, existing headers, dictionary rows and deleted tabs.");
}
async function main(){
  const [operation,dir]=process.argv.slice(2);
  assert([undefined,"--backup","--apply"].includes(operation));if(operation==="--apply")assert(dir);
  const s=await snapshot();await checkDependencies(s.wb);const p=plan(s);docsPlan(s);
  console.log("MTR, QBR:",p.counts,"target rows:",p.rows.length);
  if(operation==="--backup")await backup(s);
  if(operation==="--apply")await migrate(s,dir);
}
main().catch(e=>{console.error(e.code==="ERR_ASSERTION"?String(e.message).split("\n")[0]:e.response?.data?.error?.message??e.code??e.name);process.exitCode=1;});
