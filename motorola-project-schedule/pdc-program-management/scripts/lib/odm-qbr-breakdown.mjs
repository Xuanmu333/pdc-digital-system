import assert from "node:assert/strict";
import {ODM_BOOK, TABLES, HISTORICAL_TOTALS, isoDate} from "../../src/lib/odm-reviews.ts";

export const BREAKDOWN = {name:"historical_qbr_dimension_scores",id:8812,columns:["product_group","supplier_id","period_start","rule_set_id","dimension_id","score"]};
const labels = ["Cost","Supply","Technical","Quality","NPI","Service","PM"];
const groupKey = (group,supplier,period)=>JSON.stringify([group,supplier,period]);
const score = v=>Number.isFinite(v)&&v>=0&&v<=100;

export function normalizeBreakdown(sourceGrid,merges,supplierGrid,dimensionGrid,historyGrid,periods){
  const [shares,headers,...records]=sourceGrid;
  assert(records.length,"No breakdown records");
  assert.deepEqual(headers,["Prodcut","Quarter","Supplier",...labels,"Total"]);
  assert.deepEqual(shares.slice(0,3),["","","Split share"]);
  assert.equal(shares.length,headers.length);
  const weights=shares.slice(3,-1);
  assert(weights.every(w=>Number.isFinite(w)&&w>0&&w<=1)&&Math.abs(weights.reduce((a,b)=>a+b,0)-1)<1e-12&&shares.at(-1)===1,"Invalid split shares");
  assert.deepEqual(supplierGrid[0],TABLES.suppliers.columns);
  assert.deepEqual(dimensionGrid[0],TABLES.dimensions.columns);
  assert.deepEqual(historyGrid[0],HISTORICAL_TOTALS.columns);
  const rules=Map.groupBy(dimensionGrid.slice(1),r=>r[0]);
  const matches=[...rules].filter(([id,dims])=>id&&dims.length===labels.length&&
    new Set(dims.map(r=>r[1])).size===labels.length&&
    labels.every((name,i)=>dims.some(r=>r[1]&&r[2]===name&&r[3]===weights[i])));
  assert.equal(matches.length,1,"Expected one rule set matching every dimension and weight");
  const [rule,definitions]=matches[0],dimensionIds=labels.map(name=>definitions.find(r=>r[2]===name)[1]);
  const suppliers=supplierGrid.slice(1);
  const totals=Map.groupBy(historyGrid.slice(1).filter(r=>r[0]==="QBR"),r=>groupKey(r[1],r[2],r[3]));
  for(const m of merges){
    const col=m.startColumnIndex??0,start=m.startRowIndex??0;
    assert([0,1].includes(col)&&m.endColumnIndex===col+1&&start>=2&&start<m.endRowIndex&&m.endRowIndex<=sourceGrid.length,"Unexpected source merge");
  }
  function mergedValue(row,col){
    const ranges=merges.filter(m=>(m.startColumnIndex??0)===col&&m.startRowIndex<=row&&row<m.endRowIndex);
    assert(ranges.length<=1,"Overlapping merged groups");
    const start=ranges[0]?.startRowIndex??row;
    assert(start===row||!sourceGrid[row][col],"Conflicting value in a merged group");
    return sourceGrid[start][col];
  }
  const seen=new Set(),out=[];
  for(const [n,row] of records.entries()){
    assert(row.length===headers.length&&row.slice(3).every(score),"Missing or invalid score at source row "+(n+3));
    const group=mergedValue(n+2,0),label=mergedValue(n+2,1),date=periods.get(label);
    assert.equal(group,"IoT","Unexpected product group");
    assert(Number.isSafeInteger(date)&&/-(01|04|07|10)-01$/.test(isoDate(date)),"Unmapped or invalid fiscal quarter: "+label);
    const found=suppliers.filter(r=>r[1]===row[2]);
    assert(found.length===1&&found[0][0]&&suppliers.filter(r=>r[0]===found[0][0]).length===1,"Missing or ambiguous supplier: "+row[2]);
    const supplier=found[0][0],key=groupKey(group,supplier,date),history=totals.get(key);
    assert(!seen.has(key),"Repeated supplier quarter in source");
    assert(history?.length===1&&history[0][4]===row.at(-1),"Historical total missing, duplicated or different at source row "+(n+3));
    seen.add(key);
    dimensionIds.forEach((dim,i)=>out.push([group,supplier,date,rule,dim,row[i+3]]));
  }
  return out;
}

export function breakdownDictionary(title){
  const {id,name,columns}=BREAKDOWN;
  const prefix=[title.trim(),`=HYPERLINK("https://docs.google.com/spreadsheets/d/${ODM_BOOK}/edit#gid=${id}","打开工作簿")`,name];
  const fields=[
    ["TEXT","产品类别（本次导入 IoT）。与供应商、财季共同关联 historical_review_totals 中的 QBR 记录。","主键组成"],
    ["TEXT","供应商编号，引用 suppliers.supplier_id。","主键组成 / 外键"],
    ["DATE","财季首日。Q1 为 4–6 月，Q2 为 7–9 月；按日期与历史总分关联。","主键组成"],
    ["TEXT","历史评分适用的规则版本，与 dimension_id 共同引用 qbr_dimensions，以获取当时的权重。","外键组成"],
    ["TEXT","QBR 分项编号（如 technical）；与 rule_set_id 共同定位当时的维度定义。","主键组成 / 外键组成"],
    ["DECIMAL","来源表中的分项成绩，0–100，保留原始精度。不是总分，也不是按权重折算后的分数。","—"]
  ];
  return [[[...prefix,"历史 QBR 已发布分项评分","产品类别 × 供应商 × 财季 × 评分维度","product_group + supplier_id + period_start + dimension_id","权重引用 qbr_dimensions；总分保留在 historical_review_totals，不重复存储。","MTR & QBR"]],
    fields.map(([type,meaning,key],i)=>[...prefix,columns[i],columns[i].replaceAll("_"," "),type,type,meaning,key,"必填","MTR & QBR"])];
}
