import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {validateRules,TABLES} from "../../src/lib/odm-reviews.ts";
export const INITIAL_RULES="odm-rules-v1";
export const definitionKeys=["categories","criteria","modes","dimensions"];
// Fingerprint of the normalized initial definitions, not supplier scores or template examples.
const initialDefinitionsHash="51301ac89242d59af42d1a2fca3d96842d77d4a4bfaaa7fced6f269be0dbc057";
export function installedInitialRules(grids){
  const [cats,items,modes,dims]=definitionKeys.map(k=>{
    assert.deepEqual(grids[k]?.[0],TABLES[k].columns,"Unexpected scoring definition headers");
    return grids[k].slice(1).filter(r=>r[0]===INITIAL_RULES);
  });
  assert.equal(createHash("sha256").update(JSON.stringify([cats,items,modes,dims])).digest("hex"),initialDefinitionsHash,"Original scoring definitions differ");
  const rules={id:INITIAL_RULES,categories:cats.map(([,id,name,weight,order])=>({id,name,weight,order})),
    criteria:items.map(([,id,categoryId,name,weight,criterion,order])=>({id,categoryId,name,weight,criterion,order})),
    modes:Object.fromEntries(modes.map(([,mode,pd,sw])=>[mode,{pd,sw}])),
    dimensions:dims.map(([,id,name,weight,order])=>({id,name,weight,order}))};
  validateRules(rules);return rules;
}
export function templateRules(mtr,qbr){
  assert.deepEqual(mtr[0].slice(0,5),["Weight","Items","Sub Items","Sub Weight","Criterion"]);
  assert.equal(mtr.slice(2).filter(r=>r[2]).length,11);
  assert.deepEqual(qbr[1].slice(1,8),["Cost","Supply","Technical","Quality","NPI","Service","PM"]);
  const categories=[],criteria=[];let category;
  for(const row of mtr.slice(2).filter(r=>r[2])){
    if(row[1]){category={id:`category-${categories.length+1}`,name:row[1].trim(),weight:row[0],order:categories.length};categories.push(category);}
    assert(category&&typeof row[3]==="number"&&typeof row[4]==="string");
    criteria.push({id:`criterion-${criteria.length+1}`,categoryId:category.id,name:row[2].trim(),weight:row[3],criterion:row[4],order:criteria.length});
  }
  const rules={id:INITIAL_RULES,categories,criteria,dimensions:qbr[1].slice(1,8).map((name,i)=>({id:name.toLowerCase(),name,weight:qbr[0][i+1],order:i})),modes:{ODM1:{pd:.5,sw:.5},ODM2:{pd:.7,sw:.3},Mix:{pd:.6,sw:.4}}};
  validateRules(rules);return rules;
}
export function templateGrids(r,time){
  const g=Object.fromEntries(Object.keys(TABLES).map(k=>[k,[]]));
  g.categories=r.categories.map(c=>[r.id,c.id,c.name,c.weight,c.order]);
  g.criteria=r.criteria.map(c=>[r.id,c.id,c.categoryId,c.name,c.weight,c.criterion,c.order]);
  g.dimensions=r.dimensions.map(c=>[r.id,c.id,c.name,c.weight,c.order]);
  g.modes=Object.entries(r.modes).map(([m,w])=>[r.id,m,w.pd,w.sw]);
  g.rules=[[r.id,time,"template-migration"]];
  return g;
}
