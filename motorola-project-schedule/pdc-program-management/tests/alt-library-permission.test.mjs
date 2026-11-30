import assert from "node:assert/strict";
import test from "node:test";
import {registerHooks} from "node:module";
import {readFileSync} from "node:fs";
import ts from "typescript";
import {ALT_BOOK,ALT_TABLES,ALT_PRODUCT_TABLE,ALT_ROW_TABLE,altCaseRows,columnPassRate} from "../src/lib/alt-dvt.ts";

// Exercise the route and store together; only the signed-in session and external I/O are fixtures.
const src=new URL("../src/",import.meta.url), writes=[];
let email="editor@example.invalid";
const tests=[["std-a","","HW","ME","Torque"],["std-b","","HW","ME","Drop"]];
const values=[tests,[["proj","std-a",true]],[["proj","PVT",1]],[],[["std-a","Phone"],["std-b","Phone"]],[]];
let hasRowTable=false;
const catalog=["PVT","EVT1","EVT2","DVT1B","EVT","PVT1"].map(name=>({id:name,name,aliases:name==="EVT1"?["EVT"]:[]}));
globalThis.altSchedule={category:"Phone",plan:{timelines:[
 {domain:"Main",milestones:[{standardFieldId:"PVT"},{standardFieldId:"EVT1"},{standardFieldId:"DVT1B"},{standardFieldId:"EVT2",scheduleExcluded:true},{standardFieldId:"PVT1",standardHidden:true}]},
 {domain:"Camera",milestones:[{standardFieldId:"EVT"}]}]},library:{catalog:{Main:catalog}}};
globalThis.altAuth=()=>({ok:true,session:{email,role:"super_admin",canEdit:true}});
const mockTables=[...ALT_TABLES,ALT_PRODUCT_TABLE,ALT_ROW_TABLE];
globalThis.altSheets={
 get:async()=>({data:{sheets:mockTables.filter(t=>hasRowTable||t!==ALT_ROW_TABLE).map(t=>({properties:{title:t.name}}))}}),
 values:{batchGet:async({spreadsheetId,ranges})=>{
   if(spreadsheetId!==ALT_BOOK)return {data:{valueRanges:[{values:[[],["proj","Demo"],["other","Other"]]},{values:[[],["proj"],["other"]]}]}};
   return {data:{valueRanges:ranges.map(range=>{
     const [name,part]=range.split("!"),i=mockTables.findIndex(t=>t.name===name);
     assert.ok(i>=0 && (hasRowTable||mockTables[i]!==ALT_ROW_TABLE),"avoid reads of missing tabs");
     const grid=[mockTables[i].columns,...values[i]];
     if(!part){assert.ok(i===0||i===4,"only library tables can be read in full");return {values:grid};}
     if(part==="A2:A")return {values:values[i].map(r=>[r[0]])};
     const [start,end]=part.split(":").map(Number);
     return {values:grid.slice(start-1,end)};
   })}};
 }},
 batchUpdate:async b=>{
   const requests=b.requestBody.requests;writes.push(...requests);
   if(requests.some(r=>r.addSheet)){
     hasRowTable=true;
     for(const {appendCells:a} of requests.filter(r=>r.appendCells)){
       const i=mockTables.findIndex(t=>t.gid===a.sheetId);
       const rows=a.rows.map(row=>row.values.map(c=>Object.values(c.userEnteredValue)[0]));
       values[i].push(...(mockTables[i]===ALT_ROW_TABLE?rows.slice(1):rows));
     }
   }
 }
};
const mocks={
 "server-only":"",
 "googleapis":"export const google={auth:{GoogleAuth:class{}},sheets:()=>({spreadsheets:globalThis.altSheets})}",
 "@/lib/auth-guard":"export const requireViewer=globalThis.altAuth,getEditSession=()=>null",
 "./project-schedule-service":"export const loadProjectSchedule=()=>globalThis.altSchedule",
 "./project-schedule":"export const timelineDomain=lane=>lane.domain",
};
const hook=registerHooks({resolve(s,c,n){
 if(Object.hasOwn(mocks,s))return {url:"fixture:"+s,shortCircuit:true};
 if(s.startsWith("@/")||s.startsWith(".")&&c.parentURL?.startsWith(src.href))return n(new URL((s.startsWith("@/")?s.slice(2):s)+".ts",s.startsWith("@/")?src:c.parentURL).href,c);
 return n(s,c);
},load(u,c,n){
 if(u.startsWith("fixture:"))return {format:"module",source:mocks[u.slice(8)],shortCircuit:true};
 if(u.startsWith(src.href)&&u.endsWith(".ts"))return {format:"module",shortCircuit:true,source:ts.transpileModule(readFileSync(new URL(u),"utf8"),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText};
 return n(u,c);
}});
const {GET,POST}=await import("../src/app/api/alt-dvt/route.ts");hook.deregister();
const url="https://app.invalid/api/alt-dvt?project=Demo";
const read=async()=>(await GET(new Request(url))).json();
const save=draft=>POST(new Request(url,{method:"POST",headers:{origin:"https://app.invalid",host:"app.invalid"},body:JSON.stringify({project:"Demo",draft})}));
test("ALT stages follow the project's active HW fields, not other lanes, excluded fields or old names",async()=>{
 const d=await read();
 assert.deepEqual(d.stages,["EVT1","DVT1B","PVT"]);
 for(const [stage,status] of [["EVT1",200],["EVT",400],["EVT2",400]]){
   const r=await save({...d,suppliers:{...d.suppliers,[stage]:1},results:{[JSON.stringify(["std-a",stage,1])]:"Pass"}});
   assert.equal(r.status,status);
 }
 writes.length=0;
});
test("shared library writes require the owner session; project writes remain available",async()=>{
 const d=await read(),[a,b]=d.tests;
 assert.equal(d.canEditLibrary,false);
 for(const edited of [[b,a],[a],[{...a,name:"New name"},b],[{...a,standard:"Other"},b],[{...a,category:"Other"},b],[{...a,productType:"Earbuds"},b],[a,b,{...a,id:"standard-00000000-0000-0000-0000-000000000001"}]]){
   assert.equal((await save({...d,canEditLibrary:true,tests:edited})).status,403);
 }
 assert.equal(writes.length,0);
 const custom={...a,source:"custom",id:"custom-00000000-0000-0000-0000-000000000001"};
 assert.equal((await save({...d,tests:[a,b,custom],selected:[a.id,b.id,custom.id],results:{'["std-a","PVT",1]':"Pass"}})).status,200);
 assert.deepEqual(writes.map(r=>r.appendCells.sheetId),[ALT_TABLES[0].gid,ALT_TABLES[1].gid,ALT_TABLES[3].gid]);
 assert.equal(writes[0].appendCells.rows[0].values[1].userEnteredValue.stringValue,"proj");
 writes.length=0;email="YUANYL10@motorola.com";
 assert.equal((await read()).canEditLibrary,true);
 assert.equal((await save({...d,tests:[b,{...a,name:"New name"}]})).status,200);
 assert.equal(writes.length,2);
 assert.ok(writes.every(r=>r.updateCells.start.sheetId===ALT_TABLES[0].gid));
});
test("non-owner splits project rows without rewriting original results or shared cases",async(t)=>{
 t.mock.timers.enable({apis:["Date"],now:Date.now()});t.mock.timers.tick(30_001);
 email="editor@example.invalid";writes.length=0;
 values[3].push(["proj","std-a","PVT",1,"Fail"]);
 const d=await read(),id="row-00000000-0000-4000-8000-000000000001";
 const first={id:"std-a",caseId:"std-a",note:"一配色"},second={id,caseId:"std-a",note:"TCC 复测"};
 const draft={...d,caseRows:[first,second],selected:[...d.selected,id],results:{...d.results,[JSON.stringify([id,"PVT",1])]:"Pass"}};
 for(const row of [{...second,caseId:"unavailable"},{...second,note:" "},{...second,note:first.note},{...second,id:"std-b"}]){
   assert.equal((await save({...draft,caseRows:[first,row]})).status,400);
 }
 assert.equal(writes.length,0);assert.equal((await save(draft)).status,200);
 assert.equal(writes[0].addSheet.properties.title,ALT_ROW_TABLE.name);
 assert.equal(hasRowTable,true);
 const tabs=[...ALT_TABLES,ALT_PRODUCT_TABLE,ALT_ROW_TABLE];
 for(const req of writes.slice(1)){
   const t=tabs.findIndex(t=>t.gid===req.appendCells.sheetId);assert.ok([1,3,5].includes(t));
   const rows=req.appendCells.rows.map(row=>row.values.map(cell=>Object.values(cell.userEnteredValue)[0]));
   if(t===5)assert.deepEqual(rows.shift(),ALT_ROW_TABLE.columns);
   if(t===3)assert.deepEqual(rows,[["proj",id,"PVT",1,"Pass"]]);
   assert.ok(rows.length);
 }
 const next=await read(),items=altCaseRows(next).filter(t=>next.selected.includes(t.id));
 assert.deepEqual(items.map(t=>t.note),[first.note,second.note]);
 assert.deepEqual(columnPassRate(items,next.results,"PVT",1),{passed:1,total:2});
 assert.equal((await save(draft)).status,409);
 writes.length=0;assert.equal((await save(next)).status,200);assert.equal(writes.length,0);
 assert.equal((await save({...next,caseRows:[first,{...second,caseId:"std-b"}]})).status,400);
 const other=await (await GET(new Request(url.replace("Demo","Other")))).json();
 assert.deepEqual(other.caseRows,[]);assert.deepEqual(other.results,{});
});
