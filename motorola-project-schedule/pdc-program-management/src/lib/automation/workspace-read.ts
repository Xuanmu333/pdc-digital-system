import {createHash} from 'node:crypto';
import {createReadCache} from '@/lib/read-cache';
import {sheets,options,spreadsheetId,decodeRows,PlanError} from './plan-store.mjs';
import {decodeTools,toolHeaders,categories,validateCategoryNames} from './tool-store.mjs';

const revisionOf=(raw:unknown)=>createHash('sha256').update(JSON.stringify(raw)).digest('hex');
const range=(title:string,columns:string)=>`'${title.replaceAll("'","''")}'!${columns}`;

// Read-only snapshots: saves still validate revisions against uncached Sheets reads.
async function loadWorkspace(){
 const meta=await sheets.spreadsheets.get({spreadsheetId,fields:'sheets.properties(sheetId,title,gridProperties)'},options);
 const tabs=meta.data.sheets??[];
 const plan=tabs.find(tab=>tab.properties?.sheetId===0)?.properties;
 if(!plan?.title)throw new PlanError('Plan worksheet not found. Check whether it was deleted.',404);
 const tools=tabs.find(tab=>tab.properties?.title==='Automation Tools')?.properties;
 const category=tabs.find(tab=>tab.properties?.title==='Automation Categories')?.properties;
 const ranges=[range(plan.title,'A1:H2001')];
 if(tools)ranges.push(range('Automation Tools',`A1:${(tools.gridProperties?.columnCount??0)>=toolHeaders.length?'P':'K'}2001`));
 if(category)ranges.push(range('Automation Categories','A1:A101'));
 const response=await sheets.spreadsheets.values.batchGet({spreadsheetId,ranges,valueRenderOption:'UNFORMATTED_VALUE',dateTimeRenderOption:'SERIAL_NUMBER'},options);
 const values=response.data.valueRanges??[];
 const planRaw=values[0]?.values??[];
 const toolRaw=tools?values[1]?.values??[]:[];
 const categoryRaw=category?values[tools?2:1]?.values??[]:[];
 if(categoryRaw.length&&categoryRaw[0]?.[0]!=='Category')throw new PlanError('Restore the Automation Categories column header before saving.',409);
 const names=categoryRaw.length?validateCategoryNames(categoryRaw.slice(1).filter(row=>row[0]).map(row=>row[0])):categories;
 return {collection:{tools:decodeTools(toolRaw,names),categories:names,revision:revisionOf([toolRaw,categoryRaw])},plan:{tasks:decodeRows(planRaw),revision:revisionOf(planRaw)}};
}

const cache=createReadCache(30_000,loadWorkspace);
export const invalidateWorkspaceRead=()=>cache.invalidate();
export function readWorkspace(refresh=false){
 if(refresh)cache.invalidate();
 return cache.get();
}
