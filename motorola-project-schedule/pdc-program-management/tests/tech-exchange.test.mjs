import assert from "node:assert/strict";
import test from "node:test";
import {registerHooks} from "node:module";
import {validDraft,fields,columns,exchangeSheetId,exchangeStats,serialDate,isoDate} from "../src/lib/tech-exchange.ts";
import {pageIdFromPath} from "../src/lib/access-pages.ts";
import {workspaceFromRows} from "../src/lib/tpm-workspace.ts";

const data={...Object.fromEntries(fields.map(([k])=>[k,""])),exchange_date:"2026-07-31",topic:"Materials",organization_name:"Supplier",function_name:"BB&SE"};
test("exchange counts use the event month and preserve joint functions",()=>{
  assert.deepEqual(exchangeStats([data,{...data,exchange_date:"2026-08-01"}]),{total:2,months:[["2026-07",1],["2026-08",1]],functions:[["BB&SE",2]]});
});
test("dates round trip and unsafe links or missing required values are rejected",()=>{
  assert.equal(isoDate(serialDate(data.exchange_date)),data.exchange_date);
  assert.equal(validDraft(data),true);
  for(const override of [{exchange_date:"2026-02-30"},{reference_url:"javascript:noop"},{topic:"  "},{function_name:""}])assert.equal(validDraft({...data,...override}),false);
});
test("Tech Exchange follows Component in Database, keeping its original link and permissions",async()=>{
  const {NAV_GROUPS,resolveNav}=await import("../src/lib/nav.ts");
  const {ACCESS_PAGES}=await import("../src/lib/access-pages.ts");
  const path="/function/tpm/tech-exchange";assert.equal(pageIdFromPath(path),"function-tech-exchange");
  const items=NAV_GROUPS.find(g=>g.key==="database").items;
  assert.equal(items[items.findIndex(i=>i.path==="/component")+1].path,path);
  assert.deepEqual(resolveNav(path),{groupKey:"database",itemPath:path});
  assert.equal(ACCESS_PAGES.find(p=>p.path===path).group,"Database");
  const w=workspaceFromRows([["custom","daily","Tech Exchange",path],["saved","daily","Renamed","https://pdc-program-management-yji4fivn2a-de.a.run.app"+path+"/?old=1"]],[["me","custom","TRUE"],["me","suggested:tech-exchange","TRUE"]],"me",true);
  assert.ok(!w.links.some(l=>["suggested:tech-exchange","custom","saved"].includes(l.id)));
  assert.deepEqual(w.pins,[]);
});

test("viewer cannot append; editor appends a typed date; filters and pagination use all records",async()=>{
  const mock=s=>"data:text/javascript,"+encodeURIComponent(s);
  const hook=registerHooks({resolve(name,ctx,next){
    if(name==="@/lib/auth-guard")return next(mock("export const requireViewer=()=>({ok:true,session:{canEdit:false}}),requireEditor=()=>globalThis.txEditor?{ok:true}:{ok:false,response:new Response(null,{status:403})}"),ctx);
    if(name==="@/lib/function-data-sheets")return next(mock("export const getFunctionSheets=()=>({spreadsheets:globalThis.txApi})"),ctx);
    if(name.startsWith("@/lib/"))return next(new URL("../src/lib/"+name.slice(6)+".ts",import.meta.url).href,ctx);
    return next(name,ctx);
  }});
  let writes=0;
  try{
    const {POST,GET,PATCH}=await import("../src/app/api/tech-exchange/route.ts");
    const rows=Array.from({length:51},(_,i)=>["t"+i,...fields.map(([k])=>k==="exchange_date"?serialDate(data[k]):data[k])]);
    rows[9][columns.indexOf("key_output")]="改良 prototype";
    rows[9][columns.indexOf("function_name")]="ME";
    let registerReads=0;
    globalThis.txApi={values:{get:({range})=>{if(!range.endsWith("1:1"))registerReads++;return {data:{values:range.endsWith("1:1")?[columns]:[columns,...rows]}};}},batchUpdate:({requestBody})=>{
      const append=requestBody.requests[0].appendCells;assert.equal(append.sheetId,exchangeSheetId);assert.equal(append.rows[0].values[6].userEnteredValue.numberValue,serialDate(data.exchange_date));writes++;
    }};
    const url="http://localhost/api/tech-exchange";
    const post=()=>POST(new Request(url,{method:"POST",body:JSON.stringify(data)}));
    const update=(id,before,draft)=>PATCH(new Request(url,{method:"PATCH",body:JSON.stringify({id,before,draft})}));
    assert.equal((await post()).status,403);assert.equal(writes,0);
    assert.equal((await update("t9",data,data)).status,403);
    const second=await (await GET(new Request(url+"?page=2&function=BB%26SE&function=ME"))).json();
    const first=await (await GET(new Request(url))).json();
    assert.equal(first.entries.length,50);assert.equal(second.entries.length,1);assert.equal(second.stats.total,51);assert.equal(second.pages,2);
    assert.equal(new Set([...first.entries,...second.entries].map(r=>r.exchange_id)).size,51);
    const filtered=await (await GET(new Request(url+"?month=2026-08"))).json();assert.equal(filtered.count,0);assert.equal(filtered.stats.total,51);
    const search=async(q)=>await (await GET(new Request(url+"?"+q))).json();
    const exact=await search("function=BB%26SE&page=2");
    assert.deepEqual([exact.entries.length,exact.page,exact.pages],[50,1,1]);
    const hit=await search(new URLSearchParams({q:" Supplier   PROTOTYPE 改良 ",function:"ME",month:"2026-07",page:"2"}));
    assert.deepEqual(hit.entries.map(e=>e.exchange_id),["t9"]);assert.equal(hit.page,1);assert.equal(hit.filteredStats.total,1);
    assert.equal((await search("q=prototype&function=BB%26SE")).count,0);
    assert.equal((await search("q=prototype&month=2026-08")).count,0);
    assert.equal((await search("q=%20%20")).count,51);assert.equal(registerReads,1);
    globalThis.txEditor=true;assert.equal((await post()).status,201);assert.equal(writes,1);
    const original=hit.entries[0],draft={...original,function_name:"RF",exchange_date:"2026-08-01",key_output:"Updated"};
    globalThis.txApi.batchUpdate=({requestBody})=>{
      const {start,rows:edited}=requestBody.requests[0].updateCells;
      assert.deepEqual(start,{sheetId:exchangeSheetId,rowIndex:10,columnIndex:1});
      rows[9]=[rows[9][0],...edited[0].values.map(c=>c.userEnteredValue.stringValue??c.userEnteredValue.numberValue)];
      writes++;
    };
    assert.equal((await update("unknown",original,draft)).status,404);
    assert.equal((await update("t9",original,{...draft,exchange_date:""})).status,400);
    assert.equal((await update("t9",data,draft)).status,409);assert.equal(writes,1);
    assert.equal((await update("t9",original,draft)).status,200);assert.equal(writes,2);
    const updated=await search("month=2026-08&function=RF&q=updated");
    assert.equal(updated.count,1);assert.equal(updated.stats.total,51);assert.deepEqual(updated.filteredStats.months,[["2026-08",1]]);
    assert.equal(updated.entries[0].exchange_id,"t9");assert.equal(updated.entries[0].exchange_date,draft.exchange_date);
  }finally{hook.deregister();delete globalThis.txApi;delete globalThis.txEditor;}
});
