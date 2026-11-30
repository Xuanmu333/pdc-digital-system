import {cleanupCovers,validateNewCovers} from './cover-files.mjs';
import {randomInt} from 'node:crypto';
import {sheets,options,spreadsheetId,readPlan,encodeTasks} from './plan-store.mjs';
import {readTools,encodeTools,toolHeaders} from './tool-store.mjs';
import {PlanError,validateWorkspace} from './validation.mjs';
import {prepareToolPlan} from './tool-plan.mjs';
import {prepareCategoryPlan} from './category-plan.mjs';

const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const result=(collection,plan)=>({collection:{tools:collection.tools,categories:collection.categories,revision:collection.revision,...(collection.warning?{warning:collection.warning}:{})},plan:{tasks:plan.tasks,revision:plan.revision}});

export async function saveToolWithPlan(input){
 const [collection,plan]=await Promise.all([readTools(),readPlan()]);
 if(input.collectionRevision!==collection.revision||input.planRevision!==plan.revision)throw new PlanError('The workspace has newer changes. Your tool draft is preserved. Refresh before saving again.',409);
 const draft=prepareToolPlan(input,{tools:collection.tools,tasks:plan.tasks,categories:collection.categories});
 return saveWorkspace({...draft,collectionRevision:collection.revision,planRevision:plan.revision});
}

export async function saveCategoriesWithPlan(input){
 const [collection,plan]=await Promise.all([readTools(),readPlan()]);
 if(input.collectionRevision!==collection.revision||input.planRevision!==plan.revision)throw new PlanError('The workspace has newer changes. Close the editor and refresh before saving categories.',409);
 const draft=prepareCategoryPlan(input.categories,{categories:collection.categories,tools:collection.tools,tasks:plan.tasks});
 return saveWorkspace({...draft,collectionRevision:collection.revision,planRevision:plan.revision});
}

export async function saveWorkspace(input){
 const clean=validateWorkspace(input);
 const [collection,plan]=await Promise.all([readTools(),readPlan()]);
 if(input.collectionRevision!==collection.revision||input.planRevision!==plan.revision)throw new PlanError('The workspace has newer changes. Your draft is preserved. Cancel and refresh before editing again.',409);
 await validateNewCovers(collection.tools,clean.tools);
 const requests=[],usedIds=new Set([plan.target.sheetId,collection.target?.sheetId,collection.categoryTarget?.sheetId]);
 function write(target,title,values,previous,columnCount){
  let sheetId=target?.sheetId;
  if(sheetId===undefined){do{sheetId=randomInt(1,2147483647)}while(usedIds.has(sheetId));usedIds.add(sheetId);requests.push({addSheet:{properties:{sheetId,title,gridProperties:{rowCount:1000,columnCount,frozenRowCount:1}}}})}
  const length=Math.max(values.length,previous.length,2);
  if(target&&(target.gridProperties.rowCount<length||target.gridProperties.columnCount<columnCount))requests.push({updateSheetProperties:{properties:{sheetId,gridProperties:{rowCount:Math.max(length,target.gridProperties.rowCount),columnCount:Math.max(columnCount,target.gridProperties.columnCount)}},fields:'gridProperties.rowCount,gridProperties.columnCount'}});
  requests.push({updateCells:{range:{sheetId,startRowIndex:0,endRowIndex:length,startColumnIndex:0,endColumnIndex:columnCount},rows:Array.from({length},(_,r)=>({values:Array.from({length:columnCount},(_,c)=>{const value=values[r]?.[c];return value===undefined||value===''?{}:{userEnteredValue:typeof value==='number'?{numberValue:value}:{stringValue:value}}})})),fields:'userEnteredValue'}});
  return {sheetId,length};
 }
 if(!equal(clean.tasks,plan.tasks)||plan.needsDateSync){
  const {sheetId,length}=write(plan.target,plan.target.title,encodeTasks(clean.tasks),plan.raw,8);
  for(const [startColumnIndex,endColumnIndex,type,pattern] of [[3,5,'DATE','yyyy-mm-dd'],[5,6,'PERCENT','0%']])requests.push({repeatCell:{range:{sheetId,startRowIndex:1,endRowIndex:length,startColumnIndex,endColumnIndex},cell:{userEnteredFormat:{numberFormat:{type,pattern}}},fields:'userEnteredFormat.numberFormat'}});
 }
 if(!equal(clean.tools,collection.tools))write(collection.target,'Automation Tools',encodeTools(clean.tools),collection.raw,toolHeaders.length);
 if(!equal(clean.categories,collection.categories))write(collection.categoryTarget,'Automation Categories',[['Category'],...clean.categories.map(name=>[name])],collection.categoryRaw,1);
 if(!requests.length){const warning=await cleanupCovers(collection.tools,collection.tools);return result({...collection,...(warning?{warning}:{})},plan)}
 // Sheets applies the entire batch atomically: categories, cards and plans stay consistent.
 await sheets.spreadsheets.batchUpdate({spreadsheetId,requestBody:{requests}},options);
 const [savedCollection,savedPlan]=await Promise.all([readTools(),readPlan()]);
 if(savedPlan.needsDateSync||!equal(savedCollection.tools,clean.tools)||!equal(savedCollection.categories,clean.categories)||!equal(savedPlan.tasks,clean.tasks))throw new PlanError('Save verification failed. Your draft is preserved. Refresh to check the workspace.',502);
 const warning=await cleanupCovers(collection.tools,savedCollection.tools);
 return result({...savedCollection,...(warning?{warning}:{})},savedPlan);
}
