import type { sheets_v4 } from "googleapis";
import { workspaceFromRows } from "@/lib/tpm-workspace";

const entries="tpm_entries",pins="tpm_shortcuts",layout="tpm_layout";
const headers:Record<string,string>={[entries]:"entry_id|category|name|url",[pins]:"user_email|entry_id|is_pinned",[layout]:"user_email|entry_id|sort_order|rope_position|work_x|work_y"};
// Row numbers are only hints. Always verify owner and entry against Sheets before writing.
const hints=new Map<string,number>();
const key=(table:string,email:string,id:string)=>JSON.stringify([table,table===entries?"":email,id]);
function remember(k:string,row:number){
  if(hints.size>=4096&&!hints.has(k))hints.delete(hints.keys().next().value!);
  hints.set(k,row);
}
export function indexTpmRows(email:string,catalog:string[][],shortcuts:string[][],layouts:string[][]){
  catalog.forEach(([id],i)=>remember(key(entries,email,id),i+2));
  for(const [table,rows] of [[pins,shortcuts],[layout,layouts]] as const)
    rows.forEach(([owner,id],i)=>{if(owner?.trim().toLowerCase()===email)remember(key(table,email,id),i+2);});
}
const unit=(n:unknown)=>typeof n==="number"&&n>=0&&n<=1;
type LayoutChange={id:string;pinned?:boolean;slot?:number;x?:number;y?:number;rank?:number;drop?:{x:number;y:number}|null};
function validChange(c:LayoutChange){
  return c&&typeof c==="object"&&typeof c.id==="string"&&!!c.id&&
    Object.keys(c).every(k=>["id","pinned","slot","x","y","rank","drop"].includes(k))&&Object.keys(c).length>1&&
    (c.drop==null||(unit(c.drop.x)&&unit(c.drop.y)))&&
    (c.pinned===undefined||typeof c.pinned==="boolean")&&(c.slot===undefined||unit(c.slot))&&
    ((c.x===undefined&&c.y===undefined)||(unit(c.x)&&unit(c.y)))&&
    (c.rank===undefined||(Number.isSafeInteger(c.rank)&&c.rank>=0));
}
export async function saveTpmLayout(api:sheets_v4.Resource$Spreadsheets,spreadsheetId:string,email:string,changes:LayoutChange[]){
  if(!Array.isArray(changes)||!changes.length||!changes.every(validChange)||new Set(changes.map(c=>c.id)).size!==changes.length)return false;
  // Read only scalar fields (never icon images). Row numbers come from this read, not the browser.
  const tables=[entries,pins,layout];
  const lastColumn:Record<string,string>={[entries]:"D",[pins]:"C",[layout]:"H"};
  const {data}=await api.get({spreadsheetId,ranges:tables.flatMap(t=>[t+"!A1:"+lastColumn[t]+"1",t+"!A2:"+lastColumn[t]]),
    fields:"sheets(properties(sheetId,title),data(startRow,rowData(values(formattedValue))))"});
  const [catalog,shortcuts,layouts]=tables.map(t=>{
    const sheet=data.sheets?.find(s=>s.properties?.title===t);
    const rows=(block?:sheets_v4.Schema$GridData)=>block?.rowData?.map(r=>r.values?.map(v=>v.formattedValue??"")??[])??[];
    const header=rows(sheet?.data?.find(g=>!g.startRow))[0]?.join("|");
    if(sheet?.properties?.sheetId==null||(header!==headers[t]&&!(t===layout&&header===headers[t]+"|drop_x|drop_y")))throw Error("Invalid TPM schema");
    const values=rows(sheet.data?.find(g=>g.startRow===1));
    const mine=new Map<string,number>();
    values.forEach(([owner,id],i)=>{if(owner?.trim().toLowerCase()===email)mine.set(id,i);});
    return {sheetId:sheet.properties.sheetId,values,mine,header};
  });
  const allowed=new Set(workspaceFromRows(catalog.values,shortcuts.values,email,true).links.map(l=>l.id));
  if(changes.some(c=>!allowed.has(c.id)))return false;
  const requests:sheets_v4.Schema$Request[]=[];
  if(changes.some(c=>c.drop!==undefined)&&layouts.header===headers[layout]){
    if(layouts.values.some(row=>row.slice(6).some(Boolean)))throw Error("Layout columns occupied");
    requests.push({updateCells:{start:{sheetId:layouts.sheetId,rowIndex:0,columnIndex:6},fields:"userEnteredValue",rows:[{values:["drop_x","drop_y"].map(stringValue=>({userEnteredValue:{stringValue}}))}]}});
  }
  function write(table:typeof layouts,id:string,fields:(number|boolean|string|undefined)[]){
    const i=table.mine.get(id);
    const cell=(v:string|number|boolean|undefined)=>({userEnteredValue:typeof v==="number"?{numberValue:v}:typeof v==="boolean"?{boolValue:v}:{stringValue:v??""}});
    if(fields.every(v=>v===undefined))return;
    if(i===undefined){
      requests.push({appendCells:{sheetId:table.sheetId,rows:[{values:[email,id,...fields].map(cell)}],fields:"userEnteredValue"}});
    }else fields.forEach((v,j)=>{
      if(v!==undefined&&String(v).toLowerCase()!==table.values[i][j+2]?.toLowerCase())
        requests.push({updateCells:{start:{sheetId:table.sheetId,rowIndex:i+1,columnIndex:j+2},rows:[{values:[cell(v)]}],fields:"userEnteredValue"}});
    });
  }
  for(const c of changes){write(shortcuts,c.id,[c.pinned]);write(layouts,c.id,[c.rank,c.slot,c.x,c.y,...(c.drop===undefined?[]:c.drop?[c.drop.x,c.drop.y]:["",""])]);}
  if(requests.length)await api.batchUpdate({spreadsheetId,requestBody:{requests}});
  return true;
}
export async function saveTpmMove(api:sheets_v4.Resource$Spreadsheets,spreadsheetId:string,email:string,body:Record<string,unknown>){
  const {action,id,pinned,slot,x,y}=body, hasPoint=x!==undefined||y!==undefined;
  if(typeof id!=="string"||!id||!(action==="place"||action==="position"||action==="pin")||
    (action==="pin"&&typeof pinned!=="boolean")||(action==="position"&&!unit(slot))||(action==="place"&&!hasPoint)||
    (slot!==undefined&&(!unit(slot)||!(action==="position"||action==="pin"&&pinned)))||
    (hasPoint&&(!unit(x)||!unit(y)||!(action==="place"||action==="pin"&&!pinned))))return false;
  const suggested=id.startsWith("suggested:");
  const tables=[entries,...(action!=="place"||suggested?[pins]:[]),...(slot!==undefined||hasPoint?[layout]:[])];
  const last:Record<string,string>={[entries]:"D",[pins]:"C",[layout]:"B"};
  // Suggested links depend on whether the catalog has entries in their group.
  async function lookup(useHints:boolean){
    const ranges=tables.flatMap(t=>{
      const row=useHints&&!(t===entries&&suggested)?hints.get(key(t,email,id as string)):undefined;
      return [t+"!A1:"+(t===layout?"F":last[t])+"1",t+"!A"+(row??2)+":"+last[t]+(row??"")];
    });
    const {data}=await api.get({spreadsheetId,ranges,fields:"sheets(properties(sheetId,title),data(startRow,rowData(values(formattedValue))))"});
    return tables.map(t=>{
      const sheet=data.sheets?.find(s=>s.properties?.title===t);
      const cells=(row:sheets_v4.Schema$RowData)=>row.values?.map(v=>v.formattedValue??"")??[];
      const head=sheet?.data?.find(g=>!g.startRow)?.rowData?.[0];
      if(!head||cells(head).join("|")!==headers[t]||sheet?.properties?.sheetId==null)throw Error("Invalid TPM schema");
      const block=sheet.data?.find(g=>(g.startRow??0)>0);
      const values=block?.rowData?.map(cells)??[];
      const i=values.findLastIndex(r=>t===entries?r[0]===id:r[0]?.trim().toLowerCase()===email&&r[1]===id);
      const row=i<0?0:block!.startRow!+i+1,k=key(t,email,id as string);
      const stale=useHints&&!(t===entries&&suggested)&&hints.has(k)&&!row;
      if(row)remember(k,row);else hints.delete(k);
      return {table:t,sheetId:sheet.properties.sheetId,row,values,match:values[i],stale};
    });
  }
  let found=await lookup(true);
  if(found.some(f=>f.stale))found=await lookup(false);
  const shortcut=found.find(f=>f.table===pins)?.match;
  const ws=workspaceFromRows(found[0].values,shortcut?[shortcut]:[],email,true);
  if(!ws.links.some(l=>l.id===id)||(action==="position"&&!ws.pins.includes(id)))return false;
  function write(table:string,col:number,values:(number|boolean)[]):sheets_v4.Schema$Request{
    const {sheetId,row}=found.find(f=>f.table===table)!;
    const data=row?values:[email,id,...Array(col-2).fill(""),...values];
    const rows=[{values:data.map(v=>({userEnteredValue:typeof v==="number"?{numberValue:v}:typeof v==="boolean"?{boolValue:v}:{stringValue:v}}))}];
    return row?{updateCells:{start:{sheetId,rowIndex:row-1,columnIndex:col},rows,fields:"userEnteredValue"}}:
      {appendCells:{sheetId,rows,fields:"userEnteredValue"}};
  }
  const requests:sheets_v4.Schema$Request[]=[];
  if(action==="pin")requests.push(write(pins,2,[pinned as boolean]));
  if(slot!==undefined)requests.push(write(layout,3,[slot as number]));
  if(hasPoint)requests.push(write(layout,4,[x as number,y as number]));
  await api.batchUpdate({spreadsheetId,requestBody:{requests}});
  return true;
}
