import assert from "node:assert/strict";
import test from "node:test";
import {columnPassRate,resultKey} from "../src/lib/alt-dvt.ts";

test("each stage and supplier uses all and only nonempty selected non-ALT2019 results",()=>{
  const items=["template-2","alt","a","b","c","d","blank","legacy","zero"].map(id=>({id,name:id==="alt"?"ALT2019":id}));
  const results={};
  for(const [id,value] of Object.entries({"template-2":0,alt:"Pass",a:" Pass ",b:"marginal pass",c:"Marginal Fail",d:"Fail",blank:"  ",legacy:"Not evaluated",zero:0,unselected:"Pass"}))
    results[resultKey(id,"DVT2",1)]=value;
  results[resultKey("a","DVT2",2)]="Fail";
  results[resultKey("a","PVT",1)]="Pass";
  assert.deepEqual(columnPassRate(items,results,"DVT2",1),{passed:2,total:6});
  assert.deepEqual(columnPassRate(items,results,"DVT2",2),{passed:0,total:1});
  assert.deepEqual(columnPassRate(items,results,"PVT",1),{passed:1,total:1});
  assert.deepEqual(columnPassRate(items,results,"PVT",2),{passed:0,total:0});
});
