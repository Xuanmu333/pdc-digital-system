// One-time application database migration. Run without --apply to inspect.
import assert from "node:assert/strict";
import {google} from "googleapis";
import {ALT_BOOK as spreadsheetId,ALT_PRODUCT_TABLE as table} from "../src/lib/alt-dvt.ts";
const api=google.sheets({version:"v4",auth:new google.auth.GoogleAuth({scopes:["https://www.googleapis.com/auth/spreadsheets"]})}).spreadsheets;
const read=async range=>(await api.values.get({spreadsheetId,range})).data.values??[];
async function run(){
 const tabs=(await api.get({spreadsheetId,fields:"sheets(properties(sheetId,title))"})).data.sheets.map(s=>s.properties);
 const [header,...catalog]=await read("alt_tests!A:B");
 assert.deepEqual(header,["test_id","owner_project_id"]);
 const ids=catalog.filter(([id,owner])=>!owner&&/^template-\d+$/.test(id)).map(r=>r[0]);
 assert.deepEqual(new Set(ids),new Set(Array.from({length:174},(_,i)=>"template-"+(i+2))));assert.equal(ids.length,174);
 const present=tabs.find(t=>t.title===table.name||t.sheetId===table.gid);
 if(present){assert.equal(present.title,table.name);assert.equal(present.sheetId,table.gid);}
 const existing=present?await read(table.name):[table.columns];assert.deepEqual(existing[0],table.columns);
 const byId=new Map(existing.slice(1));assert.equal(byId.size,existing.length-1);
 const missing=ids.filter(id=>!byId.has(id));const phone=ids.filter(id=>byId.get(id)==="Phone").length;
 console.log("Verified original shared IDs:",ids.length,"Phone:",phone,"missing:",missing.length);
 if(!missing.length||!process.argv.includes("--apply"))return;
 const rows=[...(!present?[table.columns]:[]),...missing.map(id=>[id,"Phone"])];
 await api.batchUpdate({spreadsheetId,requestBody:{requests:[...(!present?[{addSheet:{properties:{title:table.name,sheetId:table.gid,gridProperties:{frozenRowCount:1,columnCount:2}}}}]:[]),
 {appendCells:{sheetId:table.gid,rows:rows.map(row=>({values:row.map(stringValue=>({userEnteredValue:{stringValue}}))})),fields:"userEnteredValue"}}]}},{retry:false});
 const saved=new Map((await read(table.name)).slice(1));for(const id of ids)assert.equal(saved.get(id),byId.get(id)??"Phone");
 console.log("Verified saved Phone records:",ids.filter(id=>saved.get(id)==="Phone").length);
}
run().catch(e=>{console.error("Migration stopped:",e.response?.data?.error?.status??e.code??e.name);process.exitCode=1;});
