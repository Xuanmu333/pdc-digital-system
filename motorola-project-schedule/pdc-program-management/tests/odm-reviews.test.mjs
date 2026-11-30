import test from "node:test";
import assert from "node:assert/strict";
import {registerHooks} from "node:module";
import {TABLES,HISTORICAL_TOTALS,calculateReview,emptyReview,draftError,fiscalPeriod,periodLabel,serialDate,validateRules} from "../src/lib/odm-reviews.ts";
import {templateRules,templateGrids} from "../scripts/lib/odm-review-template.mjs";
import {pageIdFromPath} from "../src/lib/access-pages.ts";
import {workspaceFromRows} from "../src/lib/tpm-workspace.ts";
const mtr=[["Weight","Items","Sub Items","Sub Weight","Criterion"],[],
  [.4,"Execution","Schedule",.5,"Schedule criterion"],["","","Engineering",.5,"Engineering criterion"],
  [.3,"CX","Target",.5,"Target criterion"],["","","Experience",.5,"Experience criterion"],
  [.2,"Resources","Development",.4,"Development criterion"],["","","Pool",.3,"Pool criterion"],["","","Equipment",.3,"Equipment criterion"],
  [.1,"Management","Report",.2,"Report criterion"],["","","Edart",.3,"Edart criterion"],["","","Changes",.3,"Changes criterion"],["","","CCL",.2,"CCL criterion"]];
const qbr=[["Split share",.15,.2,.2,.15,.15,.05,.1,1],["Supplier","Cost","Supply","Technical","Quality","NPI","Service","PM","Total"],["EXAMPLE",10,20,30,40,50,60,70,0]];
const rules=templateRules(mtr,qbr);
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,`${a} != ${b}`);
function complete(type="MTR",mode="ODM1"){
  const d=emptyReview(type,rules,"2026-11-18");return {...d,supplierId:"supplier-a",projectIds:["roadmap-a"],mode,scores:d.scores.map(s=>({...s,pd:80,sw:type==="MTR"?60:null})),sw:type==="QBR"?60:null,qbr:d.qbr.map(s=>({...s,score:90}))};
}
test("template-only initialization retains 11 definitions, not supplier example scores",()=>{
  const g=templateGrids(rules,"2026-11-18T00:00:00Z");assert.equal(g.criteria.length,11);assert.equal(g.dimensions.length,7);
  for(const k of ["suppliers","reviews","scores","qbr","projects"])assert.deepEqual(g[k],[]);
});
test("two-level MTR and independent QBR weighting for all three modes",()=>{
  for(const [mode,total] of [["ODM1",70],["ODM2",74],["Mix",72]]){
    const m=calculateReview(complete("MTR",mode),rules);close(m.pd,80);close(m.sw,60);close(m.total,total);
    const q=calculateReview(complete("QBR",mode),rules);close(q.technical,total);close(q.total,90*.8+total*.2);
  }
  const d=complete();d.scores=d.scores.map((s,i)=>({...s,pd:i===0?100:0,sw:0}));close(calculateReview(d,rules).pd,20);
  const q=complete("QBR");q.scores[0].pd=0;close(calculateReview(q,rules).pd,64);close(calculateReview(complete(),rules).pd,80);
});
test("blank is not zero, validation rejects invalid numbers and non-Roadmap identities",()=>{
  const d=complete();d.scores[0].pd=null;assert.equal(calculateReview(d,rules).total,null);assert.equal(draftError(d,rules),null);
  d.scores[0].pd=0;assert.notEqual(calculateReview(d,rules).total,null);
  for(const x of [-1,101,NaN,Infinity,"85"]){d.scores[0].pd=x;assert.ok(draftError(d,rules));}
  assert.ok(draftError({...complete(),projectIds:[]},rules));assert.ok(draftError({...complete(),projectIds:["a","a"]},rules));
  assert.ok(draftError({...complete(),period:"2026-13-01"},rules));
  assert.ok(draftError({...complete("QBR"),period:"2026-11-01"},rules));
  const q=complete("QBR");q.scores[0].sw=50;assert.ok(draftError(q,rules));
  assert.throws(()=>validateRules({...rules,modes:{...rules.modes,Mix:{pd:.5,sw:.4}}}));
});
test("fiscal quarters start in April; new destination has its own access scope",()=>{
  assert.deepEqual(fiscalPeriod("2027-01-01"),{year:2026,quarter:4});
  assert.equal(periodLabel("QBR","2026-04-01"),"FY 2026/27 · Q1");
  assert.equal(periodLabel("QBR","2026-10-01"),"FY 2026/27 · Q3");
  const url="/function/tpm/odm-reviews";assert.equal(pageIdFromPath(url),"function-odm-reviews");
  assert.equal(workspaceFromRows([],[],"me",true).links.filter(l=>l.url===url).length,1);
  assert.equal(workspaceFromRows([["custom","daily","Custom review",url]],[],"me",true).links.filter(l=>l.url===url).length,1);
});
test("authorized API persists typed scores, versioned settings, project links and leaves other records intact",async()=>{
  const mock=s=>"data:text/javascript,"+encodeURIComponent(s);
  const hook=registerHooks({resolve(name,ctx,next){
    if(name==="@/lib/auth-guard")return next(mock('const session=()=>({email:"test@example.invalid",canEdit:!!globalThis.odmEditor});export const requireViewer=()=>({ok:true,session:session()}),requireEditor=()=>globalThis.odmEditor?{ok:true,session:session()}:{ok:false,response:new Response(null,{status:403})};'),ctx);
    if(name==="@/lib/function-data-sheets")return next(mock('export const getFunctionSheets=()=>({spreadsheets:globalThis.odmApi});'),ctx);
    if(name.startsWith("@/lib/"))return next(new URL("../src/lib/"+name.slice(6)+".ts",import.meta.url).href,ctx);
    return next(name,ctx);
  }});
  const prior=process.env.ROADMAP_SPREADSHEET_ID;process.env.ROADMAP_SPREADSHEET_ID="mock-roadmap";
  const grids=templateGrids(rules,"now");grids.suppliers=[["supplier-a","A",true],["supplier-b","B",true]];
  const history=[HISTORICAL_TOTALS.columns];
  const breakdown=[["product_group","supplier_id","period_start","rule_set_id","dimension_id","score"]];
  let writes=0,reads=0;
  globalThis.odmApi={values:{batchGet:({spreadsheetId,ranges})=>{
    if(spreadsheetId==="mock-roadmap")return {data:{valueRanges:[{values:[["project_id","project_name","design_team","product_family"],["roadmap-a","Project A"],["roadmap-b","Project B"]]},{values:[["entry_id","project_id"],["entry-a","roadmap-a"],["entry-b","roadmap-b"]]},{values:[["launch_month"],["2026-11"],["2026-12"]]}]}};
    reads++;return {data:{valueRanges:ranges.map(range=>{if(range.startsWith("\u0027historical_qbr_dimension_scores\u0027!"))return {values:breakdown};if(range.startsWith(`'${HISTORICAL_TOTALS.name}'!`))return {values:history};const key=Object.keys(TABLES).find(k=>range.startsWith(`'${TABLES[k].name}'!`));return {values:[TABLES[key].columns,...grids[key]]};})}};
  }},batchUpdate:({requestBody})=>{writes++;for(const req of requestBody.requests){const op=req.appendCells??req.updateCells;const key=Object.keys(TABLES).find(k=>TABLES[k].id===(op.sheetId??op.start.sheetId));const rows=op.rows.map(r=>r.values.map(c=>c.userEnteredValue?.numberValue??c.userEnteredValue?.boolValue??c.userEnteredValue?.stringValue??""));if(req.appendCells)grids[key].push(...rows);else grids[key].splice(op.start.rowIndex-1,rows.length,...rows);}return {data:{}};}};
  try{
    const {GET,POST,PATCH}=await import("../src/app/api/odm-reviews/route.ts");
    const call=(fn,body)=>fn(new Request("http://localhost/api/odm-reviews",{method:"POST",body:JSON.stringify(body)}));
    const id="review-test-00000001",draft={...complete(),projectIds:["roadmap-a","roadmap-b"]};
    assert.equal((await call(POST,{id,before:null,draft})).status,403);assert.equal((await call(PATCH,{action:"supplier",name:"C",active:true})).status,403);assert.equal(writes,0);
    globalThis.odmEditor=true;
    assert.equal((await call(POST,{id,before:null,draft:{...draft,projectIds:["Free typed project"]}})).status,400);
    const saved=await call(POST,{id,before:null,draft});assert.equal(saved.status,200);const {revision}=await saved.json();
    assert.equal(typeof grids.reviews[0][3],"number");assert.equal(grids.scores[0][2],80);assert.equal(grids.projects.length,2);
    const second="review-test-00000002";assert.equal((await call(POST,{id:second,before:null,draft:{...draft,supplierId:"supplier-b"}})).status,200);
    assert.equal((await call(POST,{id:"review-test-00000003",before:null,draft})).status,409);
    assert.equal((await call(POST,{id,before:"stale",draft})).status,409);
    let r=await call(POST,{id,before:revision,draft:{...draft,projectIds:["roadmap-a"]}});assert.equal(r.status,200);const rev2=(await r.json()).revision;
    assert.deepEqual(grids.projects[1],["",""]);const neighbor=structuredClone(grids.projects.slice(2));
    r=await call(POST,{id,before:rev2,draft:{...draft,projectIds:["roadmap-b"]}});assert.equal(r.status,200);assert.deepEqual(grids.projects.slice(2),neighbor);
    const changed={...rules,modes:{...rules.modes,ODM1:{pd:.8,sw:.2}}};assert.equal((await call(PATCH,{action:"weights",before:rules.id,rules:changed})).status,200);
    const current=grids.rules.at(-1)[0];assert.notEqual(current,rules.id);
    const details=await (await GET(new Request(`http://localhost/api/odm-reviews?id=${id}`))).json();assert.equal(details.rules.modes.ODM1.pd,.5);
    assert.equal((await call(POST,{id:"review-test-00000004",before:null,draft:{...draft,period:"2026-12-01"}})).status,409);
    const quarter={...complete("QBR"),ruleSetId:current};assert.equal((await call(POST,{id:"quarter-test-000001",before:null,draft:quarter})).status,200);
    close(grids.qbr.find(r=>r[1]==="technical")[2],76);
    const index=await (await GET(new Request("http://localhost/api/odm-reviews?type=QBR"))).json();assert.equal(index.count,1);close(index.entries[0].total,87.2);
    const previousReads=reads;await GET(new Request("http://localhost/api/odm-reviews?type=QBR"));assert.equal(reads,previousReads,"Reads share a short cache");
    assert.equal((await call(PATCH,{action:"supplier",name:"New Supplier",active:true})).status,200);assert.equal(typeof grids.suppliers.at(-1)[2],"boolean");
    const first={id:"new-first",name:"First",active:true,before:null},supplierTwo={id:"new-second",name:"Second",active:false,before:null};
    const batch={action:"settings",suppliers:[first,supplierTwo]},initialWrites=writes;
    assert.equal((await call(PATCH,{...batch,before:"obsolete",rules:changed})).status,409);
    assert.equal((await call(PATCH,{...batch,suppliers:[first,{...supplierTwo,name:"FIRST"}]})).status,409);
    assert.equal(writes,initialWrites);
    assert.equal((await call(PATCH,batch)).status,200);assert.equal(writes,initialWrites+1);
    assert.deepEqual(grids.suppliers.slice(-2),[["new-first","First",true],["new-second","Second",false]]);
    assert.equal(grids.rules.at(-1)[0],current,"supplier-only changes keep the same rules");
    const edit={...first,name:"First renamed",before:{id:first.id,name:first.name,active:true}};
    assert.equal((await call(PATCH,{...batch,suppliers:[edit],rules,before:current})).status,200);assert.equal(writes,initialWrites+2);
    assert.equal(grids.suppliers.at(-2)[1],"First renamed");assert.notEqual(grids.rules.at(-1)[0],current);
    assert.equal((await call(PATCH,{...batch,suppliers:[edit]})).status,409);assert.equal(writes,initialWrites+2);
    for(let i=0;i<51;i++){grids.suppliers.push([`s${i}`,`Supplier ${i}`,true]);const row=[...grids.reviews[0]];row[0]=`review-page-${i}`;row[2]=`s${i}`;grids.reviews.push(row);grids.projects.push([row[0],"roadmap-a"]);grids.scores.push(...grids.scores.filter(r=>r[0]===id).map(r=>[row[0],...r.slice(1)]));}
    await call(PATCH,{action:"supplier",name:"Invalidate cache",active:true});
    const pages=await (await GET(new Request("http://localhost/api/odm-reviews?page=2"))).json();assert.equal(pages.pages,2);assert.equal(pages.entries.length,3);
    const start=serialDate("2026-10-01");
    history.push(["QBR","Phone","supplier-a",start,0],["QBR","IoT","supplier-a",start,86],["QBR","IoT","supplier-b",start,86],["QBR","Phone","supplier-b",start,75],["MTR","IoT","supplier-b",serialDate("2024-01-01"),80]);
    breakdown.push(["IoT","supplier-a",start,rules.id,"technical",72.5]);
    await call(PATCH,{action:"supplier",name:"Refresh history fixture",active:true});
    const query=async qs=>(await GET(new Request("http://localhost/api/odm-reviews?"+qs))).json();
    const combined=await query("type=QBR&period=2026-10-01");
    const imported=combined.entries.find(r=>r.productGroup==="IoT"&&r.supplierId==="supplier-a");
    assert.equal(imported.total,86);assert.equal(imported.dimensions[0].score,72.5);assert.equal(imported.dimensions[0].weight,.2);
    assert.equal(combined.history.find(r=>r.group==="IoT").peers,2);
    assert.equal(combined.count,5);assert.equal(combined.completed,5);
    assert.deepEqual(combined.entries.filter(e=>e.productGroup==="IoT").map(e=>e.rank),[1,1]);
    const zero=combined.entries.find(e=>e.total===0);assert.equal(zero.rank,2);assert.equal(zero.productGroup,"Phone");assert.equal(zero.mode,null);assert.equal(zero.pd,null);assert.deepEqual(zero.projectIds,[]);assert.deepEqual(zero.dimensions,[]);
    assert.equal((await query("type=QBR&supplier=supplier-a")).count,3);
    assert.equal((await query("type=QBR&project=roadmap-a")).count,1);
    assert.equal((await query("type=QBR&q=Phone")).count,2);
    assert.ok((await query("type=MTR")).periods.includes("2024-01-01"));
    assert.equal((await GET(new Request("http://localhost/api/odm-reviews?id="+encodeURIComponent(zero.id)))).status,404);
    assert.equal((await call(POST,{id:zero.id,before:null,draft})).status,400);
  }finally{hook.deregister();delete globalThis.odmApi;delete globalThis.odmEditor;if(prior===undefined)delete process.env.ROADMAP_SPREADSHEET_ID;else process.env.ROADMAP_SPREADSHEET_ID=prior;}
});
