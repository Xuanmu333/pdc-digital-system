import test from "node:test";
import assert from "node:assert/strict";
import { altResultValue } from "../src/lib/alt-dvt.ts";

test("ALT2019 accepts finite numbers, retains zero, and distinguishes a cleared result",()=>{
  for(const [input,want] of [[0,0],["0",0],["6.70",6.7],["-.25",-0.25],[4.47,4.47],["",""]])
    assert.equal(altResultValue(" ALT2019 ",input),want);
  for(const invalid of ["Pass"," ","0x10",NaN,Infinity,"1e999",null,true])
    assert.equal(altResultValue("ALT2019",invalid),null);
});

test("other tests allow only the four listed verdicts or an empty result",()=>{
  for(const name of ["MDu04","ALT2019 extended","Custom test"]){
    for(const value of ["Pass","Marginal Pass","Fail","Marginal Fail",""])
      assert.equal(altResultValue(name,value),value);
    for(const invalid of [0,"4.47","N/A","pass",null])
      assert.equal(altResultValue(name,invalid),null);
  }
});
