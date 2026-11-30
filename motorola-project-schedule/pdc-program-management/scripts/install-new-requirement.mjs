import "./lib/pdc-maintenance-env.mjs";
import {google} from "googleapis";
import {randomUUID} from "node:crypto";
import assert from "node:assert/strict";
import {databaseId, dimensions, tables as currentTables, normalizeRow, joinRows, projectCatalog, requirementDate} from "../src/lib/new-requirement.ts";

const dict="18N1sRSltRP7jJv4GmfDKg2D32SP1yLJkA0ELWvWQddo";
const api=google.sheets({version:"v4",auth:new google.auth.GoogleAuth({scopes:["https://www.googleapis.com/auth/spreadsheets"]})}).spreadsheets;
const meta=async id=>(await api.get({spreadsheetId:id,fields:"properties.title,sheets.properties(sheetId,title,gridProperties)"})).data;
const read=async (id,ranges,mode="UNFORMATTED_VALUE")=>(await api.values.batchGet({spreadsheetId:id,ranges,valueRenderOption:mode})).data.valueRanges.map(r=>r.values??[]);
const update=(id,requests)=>api.batchUpdate({spreadsheetId:id,requestBody:{requests}},{retry:false});
const cell=v=>typeof v==="number"?{userEnteredValue:{numberValue:v},userEnteredFormat:{numberFormat:{type:"DATE",pattern:"yyyy-mm-dd"}}}:v===""?{}:{userEnteredValue:{stringValue:v}};
const rowData=rows=>rows.map(r=>({values:r.map(cell)}));
const catalog=[
  [["需求标识","稳定 UUID，一条需求一个标识"],["项目名称","录入时的 Program 名称"],["提出方","原 From：提出需求的来源或角色"],["需求描述","原 Requirement，保留多行内容"],["行动与结论","当前行动及结论"],["状态","保留历史原值，包括 Cancel 和 Cancelled"],["提出日期","只存完整年月日"],["提出日期原文","日期年份未知时保留原文，不补年份"],["截止日期","可确定的完整截止日期"],["截止日期原文","原始月日或 TBD、/ 等，不和截止日期同时填写"]],
  [["需求标识","关联一条需求"],["影响维度","Tech、Schedule、Cost、Expense 或 Resource"],["分析与影响","该维度的评估原文；N/A 不等于空白"]],
];
// Preserve the prior migration layouts for workbooks installed from the original Sheet1.
const oldColumns=[...currentTables[0].columns];oldColumns.splice(7,0,"requested_date_status");
const tables=[{...currentTables[0],columns:oldColumns},currentTables[1]];
async function requireDates(apply){
  const names=tables.map(t=>t.name);
  const [grids,[fields]]=await Promise.all([read(databaseId,names),read(dict,["字段说明"],"FORMULA")]);
  const [main,impacts]=grids, hasStatus=main[0].includes("requested_date_status");
  assert.deepEqual(main[0],hasStatus?oldColumns:currentTables[0].columns);
  const normalized=main.map((row,i)=>{
    if(i)assert.ok(Number.isInteger(row[6]) && (!hasStatus || !row[7]),"Resolve missing or TBD request dates before migration");
    return hasStatus?row.filter((_,k)=>k!==7):row;
  });
  joinRows(normalized.slice(1),impacts.slice(1));
  const dictRows=fields.map((r,i)=>({r,i})).filter(({r})=>r[2]==="requirements" && String(r[1]).includes(databaseId));
  const lookup=k=>{const hits=dictRows.filter(({r})=>r[3]===k);assert.equal(hits.length,1);return hits[0];};
  const obsolete=dictRows.filter(({r})=>r[3]==="requested_date_status");
  assert.ok(obsolete.length<=1);
  if(obsolete.length)assert.equal(obsolete[0].r.length,11);
  const instructions=[
    ["requested_on","提出需求的具体日期，不能选择 TBD。","必填"],
    ["due_on","截止日期；新增时必须填写具体日期或在 due_date_status 明确选择 TBD。","新增与 TBD 二选一，历史可空"],
    ["due_date_status","只允许 TBD（待定）或空；选择 TBD 时 due_on 必须为空。","有具体日期时为空；历史可空"]
  ];
  const dictionarySheet=(await meta(dict)).sheets.find(s=>s.properties.title==="字段说明").properties.sheetId;
  const requests=[], expected=fields.map(r=>[...r]);
  for(const [k,meaning,rule] of instructions){
    const {r,i}=lookup(k);for(const [col,v] of [[7,meaning],[9,rule]])if(r[col]!==v){
      expected[i][col]=v;requests.push({updateCells:{start:{sheetId:dictionarySheet,rowIndex:i,columnIndex:col},rows:rowData([[v]]),fields:"userEnteredValue"}});
    }
  }
  if(obsolete.length){const i=obsolete[0].i;expected.splice(i,1);requests.push({deleteDimension:{range:{sheetId:dictionarySheet,dimension:"ROWS",startIndex:i,endIndex:i+1}}});}
  if(apply && hasStatus){
    assert.deepEqual(await read(databaseId,names,"FORMULA"),grids);
    await update(databaseId,[{deleteDimension:{range:{sheetId:tables[0].id,dimension:"COLUMNS",startIndex:7,endIndex:8}}}]);
    assert.deepEqual(await read(databaseId,names),[normalized,impacts]);
  }
  if(apply && requests.length){
    assert.deepEqual((await read(dict,["字段说明"],"FORMULA"))[0],fields);
    await update(dict,requests);
    assert.deepEqual((await read(dict,["字段说明"],"FORMULA"))[0],expected);
  }
  console.log({apply,requirements:main.length-1,impacts:impacts.length-1,legacyMissingDue:normalized.slice(1).filter(r=>!r[7]&&!r[8]).length});
}
async function run(){
  const apply=process.argv.includes("--apply"),names=["表说明","字段说明"];
  const [book,dictionary]=await Promise.all([meta(databaseId),meta(dict)]);
  const existing=tables.map(t=>book.sheets.find(s=>s.properties.title===t.name)?.properties);
  assert.ok(existing.every(p=>!p)||existing.every((p,i)=>p?.sheetId===tables[i].id));
  const tabNames=tables.map(t=>t.name),installed=existing[0]?await read(databaseId,tabNames):null;
  if(installed && ["requested_date_status","due_on"].includes(installed[0][0][7]) && installed[0][0][1]==="project_id")return requireDates(apply);
  assert.equal(book.sheets.find(s=>s.properties.sheetId===0)?.properties.title,"Sheet1");
  const [source]=await read(databaseId,["Sheet1"]);
  assert.deepEqual(source[0],["Date","Program","From","Requirement",...dimensions,"Action & Conclusion","Status","Due"]);
  const legacy=source.slice(1).filter(r=>r.some(v=>v!==""));
  assert.ok(legacy.every(r=>r.length<=12 && r[1] && r[3] && r.every((v,i)=>typeof v==="string" || ([0,11].includes(i)&&Number.isInteger(v)))));
  const upgrade=installed?.[0][0][1]==="program_name";
  const catalogRows=await read("1aggq47JEj3cn0ZoV5x-54Azd6XDVKXeDNtfAspt7urQ",["Onepage!A:B","Roadmap!A:B"]);
  const projects=projectCatalog(...catalogRows);
  const match=name=>{
    const matches=projects.options.filter(p=>p.label.trim().toLowerCase()===String(name).trim().toLowerCase());
    assert.equal(matches.length,1,"Cannot uniquely match historical project");return matches[0].value;
  };
  const projectIds=installed?.[0].slice(1).map(row=>upgrade?match(row[1]):row[1]);
  if(upgrade)assert.deepEqual(installed[0][0],tables[0].columns.map(k=>k==="project_id"?"program_name":k));
  const converted=legacy.map((r,i)=>normalizeRow(installed?.[0][i+1]?.[0]??randomUUID(),[r[0],projectIds?.[i]??match(r[1]),...r.slice(2)]));
  const data=[converted.map(x=>[...x.parent.slice(0,7),"",...x.parent.slice(7)]),converted.flatMap(x=>x.impacts)];
  const before=await read(dict,names,"FORMULA");
  assert.equal(before[0][2][0],"Workbook 名称");assert.equal(before[1][0][3],"字段名");
  const at=before[0].findIndex(r=>r[0]==="使用约定");assert.ok(at>3);
  const prefix=tables.map(t=>[book.properties.title.trim(),'=HYPERLINK("https://docs.google.com/spreadsheets/d/'+databaseId+'/edit#gid='+t.id+'","打开工作簿")',t.name]);
  const docs=[tables.map((t,i)=>[...prefix[i],i?"需求维度评估":"新需求登记",i?"一条需求的一个维度":"一条项目需求",i?"requirement_id + dimension":"requirement_id","requirement_impacts.requirement_id → requirements.requirement_id",i?"无分析不生成行，保留 N/A。":"原 Sheet1 保留，新记录通过页面写入。"]),
    tables.flatMap((t,i)=>t.columns.map((k,j)=>[...prefix[i],k,catalog[i][j][0],k.endsWith("_on")?"日期":"文本",k.endsWith("_on")?"DATE":k==="requirement_id"?"UUID":"TEXT",catalog[i][j][1],i===1&&j===0?"外键、联合主键":i===1&&j===1?"联合主键":!i&&!j?"主键":"—",i||[0,1,3,5].includes(j)?"必填":"可空","New Requirement"]))];
  const ours=rows=>rows.filter(r=>String(r[1]).includes(databaseId) && tabNames.includes(r[2]));
  const present=before.map(ours);
  const refDoc=docs[1].find(r=>r[3]==="project_id"), summaryDoc=docs[0][0];
  const oldField=[...refDoc];oldField[3]="program_name";
  const oldSummary=[...summaryDoc];
  Object.assign(refDoc,{4:"Roadmap 项目标识",6:"UUID",7:"仅从 Roadmap 选择，保存稳定 ID；显示名称取自 Onepage.project_name。",8:"外键 → Onepage.project_id"});
  summaryDoc[6]+="；requirements.project_id → Roadmap 工作簿 Onepage.project_id";
  const oldDocs=present[1].some(r=>r[3]==="program_name");
  const oldRequester=[...docs[1][2]];
  Object.assign(docs[1][2],{4:"提出方",6:"ENUM",7:"新增必须选择 SW、PM、GPM、CXD 或 RD；历史记录原样保留。",9:"新增必填，历史可空"});
  const requesterUpgrade=present[1].some(r=>r[3]==="requested_by" && r[6]!=="ENUM");
  const previousDates=docs[1].slice(6,10).map(r=>[...r]);
  previousDates.forEach(r=>{r[3]=r[3].replace("_date_status","_date_text");});
  for(const [i,kind] of [[6,"提出"],[8,"截止"]]){
    docs[1][i][7]="实际日期；历史月/日按 2026 年转换。单独 / 清空，待定时日期留空。";
    Object.assign(docs[1][i+1],{4:kind+"日期状态",6:"ENUM",7:"仅可为 TBD（待定）或空；TBD 与实际日期互斥。"});
  }
  const datesDocUpgrade=present[1].some(r=>r[3]==="requested_date_text");
  const expectedFields=docs[1].map((r,i)=>requesterUpgrade && i===2?oldRequester:datesDocUpgrade && i>=6 && i<10?previousDates[i-6]:oldDocs && r===refDoc?oldField:r);
  if(present.some(r=>r.length))assert.deepEqual(present,[docs[0].map(r=>oldDocs && r===summaryDoc?oldSummary:r),expectedFields]);
  const datesUpgrade=installed?.[0][0][7]==="requested_date_text";
  if(datesUpgrade){
    assert.deepEqual(installed[0][0],tables[0].columns.map(k=>k.replace("_date_status","_date_text")));
    const convertedDates=installed[0].slice(1).map(row=>[6,8].flatMap(i=>{
      assert.ok(!row[i+1] || row[i]==null || row[i]==="","Conflicting date and date text");
      return requirementDate(row[i+1] || row[i]);
    }));
    if(apply){
      assert.deepEqual(await read(databaseId,tabNames),installed);
      await update(databaseId,[{updateCells:{start:{sheetId:tables[0].id,rowIndex:0,columnIndex:6},rows:rowData([tables[0].columns.slice(6),...convertedDates]),fields:"userEnteredValue,userEnteredFormat.numberFormat"}}]);
      const after=await read(databaseId,tabNames);
      assert.equal(after[0].length,installed[0].length);assert.deepEqual(after[1],installed[1]);
      after[0].forEach((r,i)=>{assert.deepEqual(r.slice(0,6),installed[0][i].slice(0,6));assert.deepEqual([6,7,8,9].map(k=>r[k]??""),i?convertedDates[i-1]:tables[0].columns.slice(6));});
    }
  }
  if(upgrade && apply){
    assert.deepEqual(await read(databaseId,tabNames),installed);
    await update(databaseId,[{updateCells:{start:{sheetId:tables[0].id,rowIndex:0,columnIndex:1},rows:rowData([["project_id"],...projectIds.map(id=>[id])]),fields:"userEnteredValue"}}]);
    const after=await read(databaseId,tabNames);
    assert.deepEqual(after,[installed[0].map((r,i)=>[r[0],i?projectIds[i-1]:"project_id",...r.slice(2)]),installed[1]]);
  }
  if(!installed && apply){
    assert.deepEqual((await read(databaseId,["Sheet1"]))[0],source);
    await update(databaseId,tables.flatMap((t,i)=>[
      {addSheet:{properties:{title:t.name,sheetId:t.id,index:i,gridProperties:{frozenRowCount:1,hideGridlines:true}}}},
      {updateCells:{start:{sheetId:t.id,rowIndex:0,columnIndex:0},rows:rowData([t.columns,...data[i]]),fields:"userEnteredValue,userEnteredFormat.numberFormat"}},
      {repeatCell:{range:{sheetId:t.id,startRowIndex:0,endRowIndex:1,endColumnIndex:t.columns.length},cell:{userEnteredFormat:{textFormat:{bold:true}}},fields:"userEnteredFormat.textFormat"}}
    ]));
  }
  if(apply||(installed&&!upgrade&&!datesUpgrade)){
    const grids=await read(databaseId,tabNames);
    grids.forEach((g,i)=>{assert.deepEqual(g[0],tables[i].columns);if(!installed)data[i].forEach((row,j)=>assert.deepEqual(row,row.map((_,k)=>g[j+1]?.[k]??"")));});
    joinRows(grids[0].slice(1).map(r=>r.filter((_,k)=>k!==7)),grids[1].slice(1));assert.deepEqual((await read(databaseId,["Sheet1"]))[0],source);
  }
  if(apply && (datesDocUpgrade || requesterUpgrade)){
    assert.deepEqual(await read(dict,names,"FORMULA"),before);
    const sheetId=dictionary.sheets.find(s=>s.properties.title===names[1]).properties.sheetId;
    const edits=[...(datesDocUpgrade?previousDates.map((old,i)=>[old,docs[1][i+6]]):[]),...(requesterUpgrade?[[oldRequester,docs[1][2]]]:[])];
    await update(dict,edits.map(([old,next])=>{
      const rowIndex=before[1].findIndex(r=>JSON.stringify(r)===JSON.stringify(old));assert.ok(rowIndex>=0);
      return {updateCells:{start:{sheetId,rowIndex,columnIndex:3},rows:rowData([next.slice(3,10)]),fields:"userEnteredValue"}};
    }));
    assert.deepEqual((await read(dict,names,"FORMULA")).map(ours),docs);
  }else if(apply && oldDocs){
    assert.deepEqual(await read(dict,names,"FORMULA"),before);
    const targets=[[summaryDoc,oldSummary,6,7],[refDoc,oldField,3,9]];
    await update(dict,targets.map(([next,old,start,end],i)=>{
      const index=before[i].findIndex(r=>JSON.stringify(r)===JSON.stringify(old));assert.ok(index>=0);
      return {updateCells:{start:{sheetId:dictionary.sheets.find(s=>s.properties.title===names[i]).properties.sheetId,rowIndex:index,columnIndex:start},rows:rowData([next.slice(start,end)]),fields:"userEnteredValue"}};
    }));
    assert.deepEqual((await read(dict,names,"FORMULA")).map(ours),docs);
  }else if(apply && !present[0].length){
    assert.deepEqual(await read(dict,names,"FORMULA"),before);
    await update(dict,names.flatMap((n,i)=>{
      const p=dictionary.sheets.find(s=>s.properties.title===n).properties,index=i?before[1].length:at;
      const rows=rowData(docs[i]);rows.forEach((r,j)=>{r.values[1]={userEnteredValue:{formulaValue:docs[i][j][1]}};});
      const grow=index+rows.length-p.gridProperties.rowCount;
      return [...(!i?[{insertDimension:{range:{sheetId:p.sheetId,dimension:"ROWS",startIndex:index,endIndex:index+rows.length},inheritFromBefore:true}}]:grow>0?[{appendDimension:{sheetId:p.sheetId,dimension:"ROWS",length:grow}}]:[]),
        {updateCells:{start:{sheetId:p.sheetId,rowIndex:index,columnIndex:0},rows,fields:"userEnteredValue"}}];
    }));
    assert.deepEqual((await read(dict,names,"FORMULA")).map(ours),docs);
  }
  if(apply)await requireDates(apply);
}
run().catch(e=>{console.error("Installation stopped:",e.code??e.response?.status??e.name,e.stack?.split("\n").find(s=>s.includes("at run ("))?.trim()??"");process.exitCode=1;});
