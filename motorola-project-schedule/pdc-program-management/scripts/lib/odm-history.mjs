import assert from "node:assert/strict";
import {ODM_BOOK,serialDate,HISTORICAL_TOTALS as table} from "../../src/lib/odm-reviews.ts";

const months="jan feb mar apr may jun jul aug sep oct nov dec".split(" ");
function period(type,header){
  const m=type==="MTR"?/^FY(\d{2}) ([a-z]{3})\.$/i.exec(header):/^FY(\d{2})\.Q([1-4])$/.exec(header);
  assert(m,"Unrecognised period: "+header);
  const month=type==="MTR"?months.indexOf(m[2].toLowerCase())+1:([4,7,10,1])[Number(m[2])-1];
  assert(month,"Unrecognised month");
  const year=2000+Number(m[1])+(type==="QBR"&&month===1?1:0);
  return serialDate(year+"-"+String(month).padStart(2,"0")+"-01");
}
export function normalizeHistory(type,values,merges,supplierRows){
  assert(["MTR","QBR"].includes(type));assert.deepEqual(values[0].slice(0,2),["Product","ODM"]);
  const dates=values[0].slice(2).map(h=>period(type,h));assert(dates.length&&new Set(dates).size===dates.length,"Repeated or missing period");
  const clean=s=>String(s).normalize("NFKC").trim().toLowerCase();
  const suppliers=new Map(supplierRows.map(([id,name])=>[clean(name),id]));
  assert.equal(suppliers.size,supplierRows.length,"Duplicate supplier name");
  const rows=[],keys=new Set();let blanks=0;
  for(let i=1;i<values.length;i++){
    const row=values[i];assert(row.length>=2&&row.length<=dates.length+2,"Unexpected source row");
    const merge=merges.find(m=>(m.startColumnIndex??0)===0&&m.endColumnIndex===1&&i>=(m.startRowIndex??0)&&i<m.endRowIndex);
    const family=row[0]||values[merge?.startRowIndex]?.[0];
    assert(["Phone","IoT"].includes(family),"Missing or unknown product group");
    const id=suppliers.get(clean(row[1]));assert(id,"Unknown supplier: "+row[1]);
    const key=family+":"+id;assert(!keys.has(key),"Duplicate supplier within a product group");keys.add(key);
    for(const [j,date] of dates.entries()){
      const value=row[j+2];if(value==null||value===""){blanks++;continue;}
      assert(typeof value==="number"&&Number.isFinite(value)&&value>=0&&value<=100,"Invalid score at row "+(i+1)+", column "+(j+3));
      rows.push([type,family,id,date,value]);
    }
  }
  return {rows,blanks};
}

export function historyDictionary(workbookTitle){
  const prefix=[workbookTitle.trim(),`=HYPERLINK("https://docs.google.com/spreadsheets/d/${ODM_BOOK}/edit#gid=${table.id}","打开工作簿")`,table.name];
  const fields=[
    ["review_type","TEXT","MTR 为月度总分；QBR 为季度总分。"],
    ["product_group","TEXT","原表 Product：Phone 或 IoT。同一供应商在不同产品类别可有独立总分。"],
    ["supplier_id","TEXT","关联 suppliers.supplier_id，使用同一个供应商主数据编号。"],
    ["period_start","DATE","MTR 取自然年月的首日；QBR 取财季首日，Q1 从 4 月开始，Q4 为次年 1 月。"],
    ["total_score","DECIMAL","来源表中的最终总分，0–100，保留原始精度。空白不产生记录；0 为有效成绩。不是 Technical、PD 或 SW 的分项分。"]
  ];
  return [[ [...prefix,"供应商历史公布总分（有 QBR 分项时另表关联）","评审类型 × 产品类别 × 供应商 × 周期",table.columns.slice(0,4).join(" + "),"与项目评分明细独立，不回算、不补空值","MTR & QBR"] ],
    fields.map(([name,type,info],i)=>[...prefix,name,name.replaceAll("_"," "),type,type,info,i===2?"主键组成 / 外键":i<4?"主键组成":"—","必填","MTR & QBR"])];
}
