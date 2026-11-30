import assert from "node:assert/strict";
import test from "node:test";
import {standardCaseRows,resultRuleName,altResultValue,resultKey} from "../src/lib/alt-dvt.ts";

const a={id:"template-2",source:"standard",category:"HW",standard:"ALT",name:"ALT2019"};
const b={...a,id:"template-3",standard:"ME",name:"Torque"};
const c={...b,id:"custom-01",source:"custom",name:"Pilot test"};
test("reordering and renaming standards keeps IDs; custom cases are never shared",()=>{
 const renamed={...a,name:"New ALT score"};
 assert.deepEqual(standardCaseRows([a,c,b],[b,c,renamed]),[
  [b.id,"","HW","ME","Torque"],[a.id,"","HW","ALT","New ALT score"]
 ]);
 assert.equal(resultKey(renamed.id,"PVT",1),resultKey(a.id,"PVT",1));
 assert.equal(altResultValue(resultRuleName(renamed),"4.47"),4.47);
});
test("new shared cases keep their draft position and cannot claim existing or invalid IDs",()=>{
 const n={...b,id:"standard-fd32ec36-c752-47b2-8746-8a4c6afec213",name:"Hinge life"};
 assert.deepEqual(standardCaseRows([a,c,b],[b,c,n,a]).map(r=>r[0]),[b.id,n.id,a.id]);
 assert.deepEqual(standardCaseRows([],[n]),[[n.id,"","HW","ME","Hinge life"]]);
 for(const bad of [[n,n],[{...n,id:"custom-unknown"}],[{...n,name:" "}]])assert.equal(standardCaseRows([],bad),null);
});
test("incomplete drafts cannot delete or duplicate shared cases or promote a custom case",()=>{
 for(const draft of [[a,c],[a,a],[{...a,category:" "},b]])assert.equal(standardCaseRows([a,b,c],draft),null);
 assert.deepEqual(standardCaseRows([a,b,c],[a,b,{...c,source:"standard"}]).map(r=>r[0]),[a.id,b.id]);
});
