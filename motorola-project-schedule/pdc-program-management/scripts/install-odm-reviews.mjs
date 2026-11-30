import "./lib/pdc-maintenance-env.mjs";
import assert from "node:assert/strict";
import {mkdtemp,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {google} from "googleapis";
import {ODM_BOOK as book,TABLES,HISTORICAL_TOTALS} from "../src/lib/odm-reviews.ts";
import {definitionKeys,installedInitialRules,templateRules,templateGrids} from "./lib/odm-review-template.mjs";
import {historyDictionary} from "./lib/odm-history.mjs";
const dictionary="18N1sRSltRP7jJv4GmfDKg2D32SP1yLJkA0ELWvWQddo",apply=process.argv.includes("--apply");
const api=google.sheets({version:"v4",auth:new google.auth.GoogleAuth({scopes:["https://www.googleapis.com/auth/spreadsheets"]})}).spreadsheets;
const options={timeout:25000,retry:false};
const meta=async id=>(await api.get({spreadsheetId:id,fields:"properties(title),sheets(properties)"},options)).data;
const read=async(id,ranges,mode="UNFORMATTED_VALUE")=>(await api.values.batchGet({spreadsheetId:id,ranges,valueRenderOption:mode},options)).data.valueRanges.map(r=>r.values??[]);
const write=async(id,requests)=>api.batchUpdate({spreadsheetId:id,requestBody:{requests}},options);
const cell=v=>({userEnteredValue:typeof v==="number"?{numberValue:v}:typeof v==="boolean"?{boolValue:v}:{stringValue:String(v??"")}});
const rows=values=>values.map(r=>({values:r.map(cell)}));
const same=(a,b,message)=>assert.deepEqual(a,b,message);
const tableInfo={
  categories:["一级评分维度及版本权重","规则版本 × 一级维度","rule_set_id + category_id"],
  criteria:["11 项评分标准及子权重","规则版本 × 评分项","rule_set_id + criterion_id"],
  modes:["ODM1 / ODM2 / Mix 团队比例","规则版本 × ODM 模式","rule_set_id + odm_mode"],
  dimensions:["QBR 七个维度及权重","规则版本 × QBR 维度","rule_set_id + dimension_id"],
  suppliers:["可维护的供应商主数据","供应商","supplier_id"],
  reviews:["独立 MTR / QBR 评审记录","供应商 × 类型 × 周期","review_id"],
  scores:["PD / SW 评分明细及 comments","评审 × 评分项","review_id + criterion_id"],
  qbr:["QBR 总评维度明细，Technical 自动计算","QBR 评审 × 维度","review_id + dimension_id"],
  rules:["不可变评分规则版本，新配置只用于新评分","规则版本","rule_set_id"],
  projects:["评审关联的 Roadmap 项目，可多选","评审 × 项目","review_id + project_id"],
};
const explanations={
  rule_set_id:"规则版本唯一编号。新增百分比设置创建新版本；历史评审继续使用原版本，不回算。",
  category_id:"一级评分维度编号；与 rule_set_id 组成复合关系键。",
  criterion_id:"评分项编号；与评审的规则版本共同关联 score_criteria。",
  dimension_id:"QBR 维度编号：cost、supply、technical、quality、npi、service、pm。",
  name:"显示名称。供应商可在 Scoring settings 新增、改名或停用。",
  weight:"0–1 小数权重（显示为百分比）；一级维度权重之和与 QBR 维度权重之和各为 1。",
  sub_weight:"所属一级维度内的 0–1 子权重；同一级维度内合计 1。有效权重 = 一级权重 × 子权重。",
  sort_order:"从 0 开始的显示顺序整数；不影响关系键。",
  criterion:"原 MTR 评分标准说明，保留原文和换行；MTR 与独立 QBR PD 评分共用标准。",
  odm_mode:"ODM1、ODM2 或 Mix。默认 PD/SW：50/50、70/30、60/40，可在设置中调整。",
  pd_weight:"PD 贡献比例，0–1；同模式 pd_weight + sw_weight = 1。",
  sw_weight:"SW 贡献比例，0–1；同模式 pd_weight + sw_weight = 1。",
  supplier_id:"供应商稳定唯一编号，关联 suppliers；新评分只能选择启用供应商。",
  is_active:"真实布尔值 TRUE/FALSE，不使用勾选框。停用不删除历史评分。",
  review_id:"评审稳定唯一编号；一供应商、评审类型、周期最多一份记录。MTR 与 QBR 独立。",
  review_type:"MTR（月度）或 QBR（季度），保存后不可变。",
  period_start:"真实日期。MTR 为当月 1 日；QBR 为季度首日。财年 Q1=4–6月，Q2=7–9月，Q3=10–12月，Q4=次年1–3月。",
  pd_score:"0–100 数字，可空。11 项按照一级权重 × 子权重独立汇总；QBR PD 不取 MTR 成绩。",
  sw_score:"0–100 数字，可空。在 reviews：仅 QBR 手工输入单个 SW 总分；在 review_scores：仅 MTR 每项 SW 评分。",
  pd_comments:"PD 评分说明，可空。",
  sw_comments:"SW 评分说明，可空。位置与 sw_score 对应。",
  comments:"评审整体、评分项综合或 QBR 维度的说明（按所属表区分），可空。",
  revision:"每次保存生成的新版本标记，用于拒绝过期编辑覆盖。不是评分规则版本。",
  created_at:"创建时间，UTC ISO 8601 时间戳。",
  updated_at:"最近修改时间，UTC ISO 8601 时间戳。",
  created_by:"规则配置创建者账号；初始规则为 template-migration。",
  updated_by:"最近保存此评审的已认证账号。",
  score:"0–100 数字，可空。Technical = 独立 PD 加权总分 × pd_weight + 手填 SW 总分 × sw_weight；其余六维手填。QBR 总分为七维加权和，排名按同季度完整成绩计算，不持久化。",
  project_id:"关联 Roadmap Onepage.project_id（工作簿 1aggq47JEj3cn0ZoV5x-54Azd6XDVKXeDNtfAspt7urQ）。只能从 Roadmap 搜索选择，不存重复项目名。",
};
async function main(){
  const [wb,dm]=await Promise.all([meta(book),meta(dictionary)]);
  const installed=wb.sheets.some(s=>s.properties.title==="rule_sets");
  const sourceNames=["MTR评分标准","QBR总分表"];
  const [source,docs]=await Promise.all([installed?null:read(book,sourceNames.map(n=>`'${n}'`)),read(dictionary,["表说明","字段说明"],"FORMULA")]);
  let rules,seed;
  const tableEntries=Object.entries(TABLES);
  const newTables=[...tableEntries,["history",HISTORICAL_TOTALS]];
  assert(docs[0][2][0]==="Workbook 名称"&&docs[1][0][3]==="字段名","Dictionary layout changed");
  if(installed){
    for(const t of Object.values(TABLES))assert(wb.sheets.some(s=>s.properties.title===t.name&&s.properties.sheetId===t.id),"Partial/conflicting schema");
    const history=wb.sheets.find(s=>s.properties.title===HISTORICAL_TOTALS.name||s.properties.sheetId===HISTORICAL_TOTALS.id);
    if(history)assert(history.properties.title===HISTORICAL_TOTALS.name&&history.properties.sheetId===HISTORICAL_TOTALS.id,"Historical totals table conflicts");
    const installedTables=history?newTables:tableEntries;
    const actual=await read(book,installedTables.map(([k,t])=>`'${t.name}'${definitionKeys.includes(k)?"":"!1:1"}`));
    installedTables.forEach(([,t],i)=>same(actual[i][0],t.columns,"Existing headers differ"));
    rules=installedInitialRules(Object.fromEntries(installedTables.map(([k],i)=>[k,actual[i]])));
  }else{
    assert(wb.sheets.length===2,"Source has unexpected tabs; review before migration");
    assert(wb.sheets.find(s=>s.properties.title===sourceNames[0]).properties.sheetId===0);
    assert(wb.sheets.find(s=>s.properties.title===sourceNames[1]).properties.sheetId===1601709622);
    rules=templateRules(...source);seed={...templateGrids(rules,new Date().toISOString()),history:[]};
  }
  const expected=[[],[]];
  for(const [k,t] of Object.entries(TABLES)){
    const prefix=[wb.properties.title.trim(),`=HYPERLINK("https://docs.google.com/spreadsheets/d/${book}/edit#gid=${t.id}","打开工作簿")`,t.name];
    expected[0].push([...prefix,tableInfo[k][0],tableInfo[k][1],tableInfo[k][2],"关联使用稳定 ID；空分不按 0；原例分不导入","MTR & QBR"]);
    for(const field of t.columns){
      const type=field==="is_active"?"BOOLEAN":field==="period_start"?"DATE":field.endsWith("_at")?"TIMESTAMP":field==="sort_order"?"INTEGER":/weight|score$/.test(field)?"DECIMAL":"TEXT";
      const optional=/comments|score$/.test(field);const relation=tableInfo[k][2].split(" + ").includes(field)?"主键组成":field.endsWith("_id")?"外键":"—";
      assert(explanations[field],"Missing field explanation: "+field);
      expected[1].push([...prefix,field,field.replaceAll("_"," "),type,type,explanations[field],relation,optional?"可空":"必填","MTR & QBR"]);
    }
  }
  if(!installed)historyDictionary(wb.properties.title.trim()).forEach((rows,i)=>expected[i].push(...rows));
  const pending=expected.map((list,i)=>list.filter(r=>{
    const found=docs[i].filter(x=>String(x[1]).includes(book)&&x[2]===r[2]&&(!i||x[3]===r[3]));
    if(found.length){same(found,[r],"Conflicting field dictionary");return false;}return true;
  }));
  if(apply){
    const backup=await mkdtemp(join(tmpdir(),"pdc-odm-backup-"));
    await writeFile(join(backup,"source-and-dictionary.json"),JSON.stringify({wb,source,dm,docs}),{mode:0o600});
    if(!installed){
      same(await read(book,sourceNames.map(n=>`'${n}'`)),source,"Source changed before migration");
      const requests=[{updateSheetProperties:{properties:{sheetId:0,title:"archive_mtr_template"},fields:"title"}},{updateSheetProperties:{properties:{sheetId:1601709622,title:"archive_qbr_template"},fields:"title"}}];
      for(const [k,t] of newTables){
        requests.push({addSheet:{properties:{sheetId:t.id,title:t.name,gridProperties:{rowCount:1000,columnCount:t.columns.length,frozenRowCount:1}}}},
          {updateCells:{start:{sheetId:t.id,rowIndex:0,columnIndex:0},rows:rows([t.columns,...seed[k]]),fields:"userEnteredValue"}},
          {repeatCell:{range:{sheetId:t.id,startRowIndex:0,endRowIndex:1},cell:{userEnteredFormat:{backgroundColor:{red:.1,green:.15,blue:.23},textFormat:{bold:true,foregroundColor:{red:1,green:1,blue:1}}}},fields:"userEnteredFormat"}},
          {updateDimensionProperties:{range:{sheetId:t.id,dimension:"COLUMNS",startIndex:0,endIndex:t.columns.length},properties:{pixelSize:180},fields:"pixelSize"}});
      }
      requests.push({repeatCell:{range:{sheetId:TABLES.reviews.id,startRowIndex:1,startColumnIndex:3,endColumnIndex:4},cell:{userEnteredFormat:{numberFormat:{type:"DATE",pattern:"yyyy-mm-dd"}}},fields:"userEnteredFormat.numberFormat"}});
      requests.push({repeatCell:{range:{sheetId:HISTORICAL_TOTALS.id,startRowIndex:1,startColumnIndex:3,endColumnIndex:4},cell:{userEnteredFormat:{numberFormat:{type:"DATE",pattern:"yyyy-mm-dd"}}},fields:"userEnteredFormat.numberFormat"}});
      await write(book,requests);
      same(await read(book,["archive_mtr_template","archive_qbr_template"]),source,"Archived originals changed");
      const actual=await read(book,newTables.map(([,t])=>`'${t.name}'`));
      newTables.forEach(([k,t],i)=>same(actual[i],[t.columns,...seed[k]],"Migrated values differ"));
    }
    if(pending.some(r=>r.length)){
      same(await read(dictionary,["表说明","字段说明"],"FORMULA"),docs,"Dictionary changed before update");
      const requests=[];
      for(const [i,title] of ["表说明","字段说明"].entries()){
        if(!pending[i].length)continue;
        const p=dm.sheets.find(s=>s.properties.title===title).properties;
        const start=i?docs[i].length:docs[i].findIndex(r=>r[0]==="使用约定");assert(start>0);
        if(!i)requests.push({insertDimension:{range:{sheetId:p.sheetId,dimension:"ROWS",startIndex:start,endIndex:start+pending[i].length},inheritFromBefore:true}});
        else if(start+pending[i].length>p.gridProperties.rowCount)requests.push({appendDimension:{sheetId:p.sheetId,dimension:"ROWS",length:start+pending[i].length-p.gridProperties.rowCount}});
        requests.push({updateCells:{start:{sheetId:p.sheetId,rowIndex:start,columnIndex:0},rows:pending[i].map(r=>({values:r.map((v,j)=>j===1?{userEnteredValue:{formulaValue:v}}:cell(v))})),fields:"userEnteredValue"}});
      }
      await write(dictionary,requests);
    }
    const verified=await read(dictionary,["表说明","字段说明"],"FORMULA");
    const owned=new Set(expected[0].map(r=>r[2]));
    verified.forEach((g,i)=>same(g.filter(r=>String(r[1]).includes(book)&&owned.has(r[2])),expected[i],"Dictionary verification failed"));
    console.log({backup});
  }
  console.log({apply,alreadyInstalled:installed,managedDictionaryTables:expected[0].length,documentedFields:expected[1].length,criteria:rules.criteria.length,qbrDimensions:rules.dimensions.length,templateScoresImported:0});
}
main().catch(e=>{console.error(e.code==="ERR_ASSERTION"?e.message:"Migration failed: "+(e.response?.data?.error?.message??e.code??"unknown"));process.exitCode=1;});
