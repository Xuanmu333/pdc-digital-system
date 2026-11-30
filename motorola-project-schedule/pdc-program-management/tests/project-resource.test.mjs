import test from "node:test";
import assert from "node:assert/strict";
import {registerHooks} from "node:module";
import {draftValid,rosterRows,resourceTables,teams} from "../src/lib/project-resource.ts";
import {pageIdFromPath} from "../src/lib/access-pages.ts";

const sample={projectId:"roadmap-id",assignments:{TPM:"Team A\nTeam B"}};
test("team sections preserve the source assignment keys and order",()=>{
  assert.deepEqual(teams.map(t=>[t.name,t.roles.join("|")]),[
    ["PDC","TPM|ME|BB|RF|Audio|ANT|Display|Battery|charger|WLC|FPS|Camera HW|Camera SE|CXPM|RPA|SPM"],
    ["Core Team","GPM|PM|Camera PM|NPI|PQM|SQE|Budget & Expense|ID|CMF"]]);
});
test("a roster needs a project and at least one recognized role",()=>{
  assert.equal(draftValid(sample),true);
  for(const d of [{projectId:""},{assignments:{TPM:" "}},{assignments:{Unknown:"x"}}])assert.equal(draftValid({...sample,...d}),false);
  assert.equal(rosterRows("r",sample)[1][0][2],"Team A\nTeam B");
  assert.equal(pageIdFromPath("/function/tpm/project-resource"),"function-project-resource");
});
const mock=code=>"data:text/javascript,"+encodeURIComponent(code);
const hook=registerHooks({resolve(name,ctx,next){
  if(name==="@/lib/project-schedule-service")return next(mock("export const loadProjectSchedule=name=>globalThis.resourceSchedule(name)"),ctx);
  if(name.startsWith(".")&&!/\.(ts|js|mjs)$/.test(name)&&ctx.parentURL?.includes("/src/lib/"))return next(name+".ts",ctx);
  if(name==="@/lib/auth-guard")return next(mock("export const requireViewer=id=>globalThis.resourceGuard(id,false),requireEditor=id=>globalThis.resourceGuard(id,true)"),ctx);
  if(name==="@/lib/function-data-sheets")return next(mock("export const getFunctionSheets=()=>({spreadsheets:globalThis.resourceApi})"),ctx);
  if(name.startsWith("@/lib/"))return next(new URL("../src/lib/"+name.slice(6)+".ts",import.meta.url).href,ctx);
  return next(name,ctx);
}});
const {GET,POST,PATCH}=await import("../src/app/api/project-resource/route.ts");hook.deregister();
test("dates come only from visible HW milestones, never from a roster write",async()=>{
  const previous=process.env.ROADMAP_SPREADSHEET_ID;process.env.ROADMAP_SPREADSHEET_ID="fixture";
  let editor=false,batch;
  let points=[{name:"TR",date:"2027-01-01",cwvDate:"2027-02-10"},{name:"DVT Exit",cwvDate:"2027-03-01"},
    {name:"OK2Ship",date:"2027-05-01",scheduleExcluded:true},{name:"PVT Exit",date:"2027-04-01",standardHidden:true}];
  globalThis.resourceSchedule=name=>{
    assert.equal(name,"Example");
    return {library:{catalog:{Main:[]}},plan:{timelines:[{name:"SW",milestones:[{name:"DVT Exit",date:"2027-03-02"}]},{name:"Main",milestones:points}]}};
  };
  globalThis.resourceGuard=(id,edit)=>{assert.equal(id,"function-project-resource");return edit&&!editor?{ok:false,response:new Response(null,{status:403})}:{ok:true,session:{canEdit:editor}};};
  globalThis.resourceApi={values:{batchGet:async()=>({data:{valueRanges:[{values:[["project_id","project_name"],["roadmap-id","Example"]]},{values:[["entry_id","project_id"],["entry","roadmap-id"]]}]}}),
    batchGetByDataFilter:async({requestBody})=>{
      assert.deepEqual(requestBody.dataFilters.map(f=>f.gridRange.sheetId),[6101,6102]);
      return {data:{valueRanges:resourceTables.slice(0,2).map((t,i)=>({dataFilters:[{gridRange:{sheetId:t.id}}],valueRange:{values:[t.columns,...rosterRows("r",sample)[i]]}}))}};
    }},
    batchUpdate:async args=>{batch=args;}};
  const post=d=>POST(new Request("http://localhost/api/project-resource",{method:"POST",body:JSON.stringify(d)}));
  try{
    assert.equal((await post(sample)).status,403);
    const index=await (await GET(new Request("http://localhost/api/project-resource"))).json();
    assert.equal(index.rosters[0].name,"Example");assert.deepEqual(index.projects,[]);
    const detail=await (await GET(new Request("http://localhost/api/project-resource?roster=r"))).json();
    assert.deepEqual(detail,{assignments:sample.assignments,dates:{TR:"2027-01-01"}});
    points=[];
    assert.deepEqual((await (await GET(new Request("http://localhost/api/project-resource?roster=r"))).json()).dates,{});
    editor=true;assert.equal((await post({...sample,projectId:"not-on-roadmap"})).status,400);assert.equal(batch,undefined);
    assert.equal((await post({...sample,dates:{TR:"2099-01-01"}})).status,201);assert.deepEqual(batch.requestBody.requests.map(r=>r.appendCells.sheetId),[6101,6102]);
  }finally{if(previous===undefined)delete process.env.ROADMAP_SPREADSHEET_ID;else process.env.ROADMAP_SPREADSHEET_ID=previous;delete globalThis.resourceApi;delete globalThis.resourceGuard;delete globalThis.resourceSchedule;}
});
test("editing an existing roster updates, clears and adds roles only for its roster ID",async()=>{
  const rows=[[["r","p"],["other","p"]],[["other","TPM","Unchanged"],["r","TPM","Old"],["r","ME","Previous"]]];
  let editor=false;const writes=[];
  globalThis.resourceGuard=(_id,editing)=>editing&&editor?{ok:true}:{ok:false,response:new Response(null,{status:403})};
  globalThis.resourceApi={values:{batchGetByDataFilter:async()=>({data:{valueRanges:resourceTables.slice(0,2).map((t,i)=>({dataFilters:[{gridRange:{sheetId:t.id}}],valueRange:{values:[t.columns,...rows[i]]}}))}})},batchUpdate:async({requestBody})=>writes.push(requestBody.requests)};
  const original={TPM:"Old",ME:"Previous"},draft={id:"r",projectId:"p",before:original,assignments:{TPM:"New",ME:"",PM:"Added"}};
  const patch=(d=draft)=>PATCH(new Request("http://localhost/api/project-resource",{method:"PATCH",body:JSON.stringify(d)}));
  try{
    assert.equal((await patch()).status,403);editor=true;
    assert.equal((await patch({...draft,id:"missing"})).status,404);
    assert.equal((await patch({...draft,projectId:"other"})).status,409);
    assert.equal((await patch({...draft,before:{TPM:"stale"}})).status,409);
    assert.equal((await patch({...draft,assignments:{}})).status,400);
    assert.deepEqual(await (await patch()).json(),{id:"r",assignments:{TPM:"New",PM:"Added"}});
    assert.equal(writes.length,1);
    const [rename,clear,add]=writes[0];
    assert.deepEqual([rename,clear].map(r=>r.updateCells.start),[2,3].map(rowIndex=>({sheetId:6102,rowIndex,columnIndex:2})));
    assert.deepEqual(clear.updateCells.rows[0].values,[{}]);assert.equal(add.appendCells.sheetId,6102);
    assert.deepEqual(add.appendCells.rows[0].values.map(c=>c.userEnteredValue.stringValue),["r","PM","Added"]);
  }finally{delete globalThis.resourceApi;delete globalThis.resourceGuard;}
});
