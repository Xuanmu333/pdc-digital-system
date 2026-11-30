import {test} from "node:test";
import assert from "node:assert/strict";
import {chargingRecords,phoneDurations} from "../src/lib/bb-charging.ts";
import {functionSheetFromCategory} from "../src/lib/function-data.ts";

test("phone comparisons preserve modes, missing values and the chosen duration",()=>{
  const h=["30min","Project","Wired or Wireless","15min",phoneDurations[0].value,phoneDurations[1].value];
  const rows=[["80%","QA","Wired ","0%","40","12.5"],["","QA","Wireless","NA","90",""]];
  const result=chargingRecords("phone-charging",h,rows,phoneDurations[1].value);
  assert.deepEqual(result.map(r=>[r.group,r.levels,r.minutes]),[["Wired",[0,80],12.5],["Wireless",[null,null],null]]);
});
test("wearable checkpoints, charging current notation and full duration match the source",()=>{
  const h=["Project","Items","Charging Rate(mA)","5 min charging capacity（UI）","Full Charging time(UI)"];
  const rows=[["QA","Earbuds (mAh)","110  (1.83C)","8.80%","55mins"],["QA","Case (mAh)","480","","bad"]];
  const result=chargingRecords("earbuds-charging",h,rows);
  assert.deepEqual(result.map(r=>[r.group,r.spec,r.levels[0],r.minutes]),[["Earbuds","110 mA  (1.83C)",8.8,55],["Case","480 mA",null,null]]);
  assert.equal(functionSheetFromCategory("bb","earbuds-charging").title,"Earbus Charging");
  assert.deepEqual(chargingRecords("watch-charging",h,[["QA","","600(1.4C)","14%","73mins"]])[0],{project:"QA",group:"",spec:"600 mA(1.4C)",levels:[14,null,null],minutes:73});
});
