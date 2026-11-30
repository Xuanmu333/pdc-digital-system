import assert from "node:assert/strict";
import test from "node:test";
import {makeWeeks,validWeeks,gap,stageFromName,FTY_COLUMNS,TITC_COLUMNS,stagesFor} from "../src/lib/fty.ts";
test("TITC: independent ratios, selected stages, custom weeks and no persisted gaps",()=>{
 assert.deepEqual(stagesFor("titc"),["EVT","EVT1","EVT2","DVT1","DVT1A","DVT1B","DVT1C","DVT2","DVT2A","DVT2B","DVT2C","PVT","PVT1","PVT2","PVT3"]);
 const stages=["PVT2","EVT1","DVT2C"],rows=makeWeeks(stages,[],"titc");
 assert.deepEqual(rows.map(r=>r.stage),[...Array(4).fill("EVT1"),...Array(4).fill("DVT2C"),"PVT2","PVT2"]);
 assert.equal(stageFromName("Ramp","titc"),undefined);
 const r={...rows[0],target:.8,cwv:.82,tcTarget:0,tcCwv:0};
 assert.equal(gap(r),-.02);assert.equal(gap({target:r.tcTarget,cwv:r.tcCwv}),0);
 assert.ok(validWeeks([r],stages,"titc"));assert.ok(!validWeeks([{...r,tcTarget:101}],stages,"titc"));
 assert.deepEqual(makeWeeks(["EVT1"],[{...r,week:6,active:true}],"titc"),[{...r,week:6}]);
 assert.ok(![...FTY_COLUMNS,...TITC_COLUMNS].some(k=>k.includes("gap")));
});
test("existing project uses actual weeks (including holes and more than the baseline)",()=>{
 const stored=[2,5].map(week=>({stage:"PVT",week,target:null,cwv:null,active:true}));const rows=makeWeeks(["OK2Ramp","PVT","DVT1B","OK2Pilot","OK2Ship"],stored);
 assert.deepEqual(rows.filter(r=>r.stage==="PVT").map(r=>r.week),[2,5]);
 assert.deepEqual(rows.map(r=>r.stage).filter((x,i,a)=>a.indexOf(x)===i),["DVT1B","PVT","OK2Pilot","OK2Ramp","OK2Ship"]);
 assert.equal(rows.filter(r=>r.stage==="DVT1B").length,4);assert.equal(rows.filter(r=>r.stage==="OK2Pilot").length,1);
 assert.deepEqual(makeWeeks(["PVT"],stored.map(r=>({...r,active:false}))),[]);
});
test("percent math, blank vs zero, range checks and unique project weeks",()=>{
 const r={stage:"PVT",week:2,target:0.33,cwv:0.355};assert.equal(gap(r),-.025);assert.equal(gap({...r,cwv:0}),.33);assert.equal(gap({...r,cwv:null}),null);assert.equal(gap({...r,cwv:.33}),0);
 assert.ok(validWeeks([r],["PVT"]));assert.ok(!validWeeks([r,r],["PVT"]));assert.ok(!validWeeks([{...r,target:33}],["PVT"]));assert.ok(!validWeeks([r],["DVT2"]));assert.equal(stageFromName("Pilot"),"OK2Pilot");
});
