import test from "node:test";
import assert from "node:assert/strict";
import {normalizeBreakdown} from "./odm-qbr-breakdown.mjs";

const names=["Cost","Supply","Technical","Quality","NPI","Service","PM"];
const weights=[.15,.2,.2,.15,.15,.05,.1];
const quarter=(Date.UTC(2026,6,1)-Date.UTC(1899,11,30))/86400000;
function fixture(){
  const source=[["","","Split share",...weights,1],
    ["Prodcut","Quarter","Supplier",...names,"Total"],
    ["IoT","F27 Q2","Supplier A",75.75,82,68.33,88.1,83,82.04,75,78.69],
    ["","","Supplier B",0,0,0,0,0,0,0,0]];
  const merges=[0,1].map(col=>({startRowIndex:2,endRowIndex:4,startColumnIndex:col,endColumnIndex:col+1}));
  const suppliers=[["supplier_id","name","is_active"],["a","Supplier A",true],["b","Supplier B",true]];
  const dims=[["rule_set_id","dimension_id","name","weight","sort_order"],...names.map((n,i)=>["r1",n.toLowerCase(),n,weights[i],i])];
  const totals=[["review_type","product_group","supplier_id","period_start","total_score"],["QBR","IoT","a",quarter,78.69],["QBR","IoT","b",quarter,0]];
  return [source,merges,suppliers,dims,totals,new Map([["F27 Q2",quarter]])];
}

test("retains source precision and genuine zeroes; joins each merged supplier-quarter to all seven dimensions",()=>{
  const args=fixture(),sourceScores=args[0][2].slice(3,-1);
  assert.equal((sourceScores.reduce((s,n,i)=>s+n*weights[i],0)).toFixed(2),"78.70");
  // The separately published total is 78.69; importing a breakdown must not replace it.
  const rows=normalizeBreakdown(...args);
  assert.deepEqual(rows,["a","b"].flatMap(s=>names.map((n,i)=>["IoT",s,quarter,"r1",n.toLowerCase(),s==="a"?sourceScores[i]:0])));
  assert.equal(args[4][1][4],78.69);
});
for(const [name,change] of [
  ["repeated source supplier-quarter",a=>{a[0][3]=["","","Supplier A",...a[0][2].slice(3)];}],
  ["missing matching fiscal quarter",a=>a[5].clear()],
  ["published history total differs",a=>{a[4][1][4]=78.7;}],
  ["history total is ambiguous",a=>a[4].push([...a[4][1]])],
  ["dimension weights differ despite totaling one",a=>{[a[0][0][3],a[0][0][4]]=[a[0][0][4],a[0][0][3]];}],
  ["unmerged blank product group",a=>a[1].shift()],
  ["unmerged blank quarter",a=>a[1].pop()],
  ["missing score is not zero",a=>{a[0][3][4]="";}],
]){
  test("rejects "+name,()=>{const args=fixture();change(args);assert.throws(()=>normalizeBreakdown(...args));});
}
