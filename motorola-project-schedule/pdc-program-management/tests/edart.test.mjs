import {test} from "node:test";
import assert from "node:assert/strict";
import {validEdits,FUNCTIONS,rateKey,dartCwvTone} from "../src/lib/edart.ts";
const stages=["EVT","DVT1","PVT"],weeks={EVT:4,DVT1:5,PVT:2},key=rateKey("PVT",2,"Audio");
test("CWV shortfalls below 20 points are yellow, 20 or more red; ties, leads and blanks stay neutral",()=>{
 for(const [target,cwv,tone] of [[.57,0,"red"],[.2,0,"red"],[.7,.5,"red"],[.8,.6,"red"],[.699999,.5,"yellow"],[.01,0,"yellow"],[.2,.5,null],[.5,.5,null],[0,0,null],[null,0,null],[.57,null,null],[.57,NaN,null]])
  assert.equal(dartCwvTone({target,cwv}),tone);
 assert.equal(dartCwvTone(undefined),null);
});
test("fixed template functions, blank and zero are distinct valid rates",()=>{
 assert.deepEqual(FUNCTIONS,["ME","BB","RF","ANT","Audio"]);
 assert.ok(validEdits(stages,weeks,{[key]:{target:null,cwv:0}}));
 assert.ok(validEdits(stages,{...weeks,PVT:0},{}));
});
test("only actual stages, configured weeks, known functions and percentages may be saved",()=>{
 for(const k of ["DVT1A:1:RF","PVT:3:Audio","EVT:0:ME","EVT:1:Other","EVT:1:ME:x"])
  assert.equal(validEdits(stages,weeks,{[k]:{target:1,cwv:0}}),false);
 for(const n of [-1,1.01,NaN,"50%"])assert.equal(validEdits(stages,weeks,{[key]:{target:n,cwv:null}}),false);
 for(const n of [-1,4.5,100])assert.equal(validEdits(stages,{...weeks,PVT:n},{}),false);
});
