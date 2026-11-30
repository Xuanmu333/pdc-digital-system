// Remove only the FTY generated Gap, never the original Sheet1 or an entered value.
import assert from "node:assert/strict";
import {google} from "googleapis";
import {FTY_COLUMNS,FTY_SHEET,FTY_SHEET_ID} from "../src/lib/fty.ts";
const book="1Ibviw_l4bBwpftONOHtHLr5HqCbeo_JwWbgMXgDlbz0",dict="18N1sRSltRP7jJv4GmfDKg2D32SP1yLJkA0ELWvWQddo";
const s=google.sheets({version:"v4",auth:new google.auth.GoogleAuth({scopes:["https://www.googleapis.com/auth/spreadsheets"]})}).spreadsheets;
const get=async(id,range)=>(await s.values.get({spreadsheetId:id,range,valueRenderOption:"FORMULA"})).data.values??[];
const tab=async(id,title)=>(await s.get({spreadsheetId:id,fields:"sheets(properties(sheetId,title))"})).data.sheets.find(v=>v.properties.title===title).properties.sheetId;
const change=(id,req)=>s.batchUpdate({spreadsheetId:id,requestBody:{requests:[req]}},{retry:false});
async function run(){
 const [rows,d,gid,fid]=await Promise.all([get(book,FTY_SHEET),get(dict,"字段说明"),tab(book,FTY_SHEET),tab(dict,"字段说明")]);assert.equal(gid,FTY_SHEET_ID);
 const pos=FTY_COLUMNS.indexOf("active"),old=[...FTY_COLUMNS];old.splice(pos,0,"gap");
 const remove=rows[0].includes("gap");assert.deepEqual(rows[0],remove?old:FTY_COLUMNS);
 if(remove)rows.slice(1).forEach((r,i)=>{const n=i+2;assert([undefined,"",`=IF(COUNT(D${n}:E${n})=2,D${n}-E${n},"")`,'=IF(COUNT(INDEX(D:D,ROW()),INDEX(E:E,ROW()))=2,INDEX(D:D,ROW())-INDEX(E:E,ROW()),"")'].includes(r[pos]),"Unexpected value in Gap at row "+n);});
 const own=r=>r[2]===FTY_SHEET&&String(r[1]).includes(book)&&r[3]==="gap";const found=d.flatMap((r,i)=>own(r)?[i]:[]);assert(found.length<=1);if(found.length){assert.equal(d[found[0]][6],"GENERATED DECIMAL");assert.equal(d[found[0]].length,11);}
 console.log("Validated",rows.length-1,"FTY records; derived column",remove,"dictionary definitions",found.length);
 if(!process.argv.includes("--apply"))return;
 if(remove){assert.deepEqual(await get(book,FTY_SHEET),rows);await change(book,{deleteDimension:{range:{sheetId:gid,dimension:"COLUMNS",startIndex:pos,endIndex:pos+1}}});}
 assert.deepEqual(await get(book,FTY_SHEET),remove?rows.map(r=>r.filter((_,j)=>j!==pos)):rows);
 if(found.length){const i=found[0];assert.deepEqual(await get(dict,"字段说明"),d);await change(dict,{deleteDimension:{range:{sheetId:fid,dimension:"ROWS",startIndex:i,endIndex:i+1}}});assert.deepEqual(await get(dict,"字段说明"),d.filter((_,j)=>i!==j));}
 console.log("Verified retained source columns and field definitions.");
}
run().catch(e=>{console.error("Stopped:",e.response?.data?.error?.message??e.name);process.exitCode=1;});
