import {cleanupCovers,validateNewCovers} from './cover-files.mjs';
import { createHash } from 'node:crypto';
import { sheets, options, spreadsheetId, PlanError } from './plan-store.mjs';
export const toolHeaders = ['ID', 'Name', 'Summary', 'Description', 'Category', 'Status', 'Owner', 'Tags', 'Tool URL', 'Cover URL', 'Workstream IDs', 'Problem & Scenario', 'Benefits & Time Savings', 'Version', 'Language', 'SOP URL'];
import {categories,validateTools,validateCategoryNames,prepareCategoryChange} from './validation.mjs';
export {categories,stages,safeURL,validateTools,validateCategoryNames,prepareCategoryChange} from './validation.mjs';
const fields = ['id', 'name', 'summary', 'description', 'category', 'status', 'owner', 'tags', 'url', 'cover', 'workstreamIds', 'problem', 'benefits', 'version', 'language', 'sopUrl'];
const revisionOf = raw => createHash('sha256').update(JSON.stringify(raw)).digest('hex');
export function encodeTools(tools) { return [[...toolHeaders],...tools.map(t => fields.map(key => key === 'workstreamIds' ? JSON.stringify(t[key]) : (t[key]||'')))]; }
export function decodeTools(raw, allowedCategories = categories) {
 if (!raw.length) return [];
 if (toolHeaders.slice(0,11).some((h,i) => raw[0]?.[i] !== h) || (raw[0].length>11 && toolHeaders.some((h,i)=>raw[0]?.[i]!==h))) throw new PlanError('The tool sheet columns have changed. Restore the Automation Tools column headers before saving.',409);
 return validateTools(raw.slice(1).filter(row => row.some(v => v !== '')).map(row => Object.fromEntries(fields.map((key,i) => {
  if (key !== 'workstreamIds') return [key,String(row[i] || '')];
  try { return [key,JSON.parse(row[i] || '[]')]; } catch { throw new PlanError('Linked workstream IDs must be a JSON list.'); }
 }))), allowedCategories);
}
export async function readTools(title = 'Automation Tools') {
 const meta = await sheets.spreadsheets.get({spreadsheetId,fields:'sheets.properties(sheetId,title,gridProperties)'},options);
 const target = meta.data.sheets.find(s=>s.properties.title === title)?.properties;
 const raw = target ? (await sheets.spreadsheets.values.get({spreadsheetId,range:`'${title.replaceAll("'","''")}'!A1:${target.gridProperties.columnCount>=toolHeaders.length?'P':'K'}2001`,valueRenderOption:'UNFORMATTED_VALUE'},options)).data.values || [] : [];
 const categoryTarget = meta.data.sheets.find(s=>s.properties.title === 'Automation Categories')?.properties;
 const categoryRaw = categoryTarget ? (await sheets.spreadsheets.values.get({spreadsheetId,range:"'Automation Categories'!A1:A101",valueRenderOption:'UNFORMATTED_VALUE'},options)).data.values || [] : [];
 if (categoryRaw.length && categoryRaw[0]?.[0] !== 'Category') throw new PlanError('Restore the Automation Categories column header before saving.',409);
 const names = categoryRaw.length ? validateCategoryNames(categoryRaw.slice(1).filter(r=>r[0]).map(r=>r[0])) : categories;
 return {tools:decodeTools(raw,names),revision:revisionOf([raw,categoryRaw]),target,raw,categories:names,categoryTarget,categoryRaw};
}
export async function saveTools(tools, revision, title = 'Automation Tools') {
 const current = await readTools(title), clean = validateTools(tools,current.categories);
 if (current.revision !== revision) throw new PlanError('The showcase has newer changes. Close the editor, refresh tools and try again. Your draft is still open.',409);
 await validateNewCovers(current.tools,clean);
 let target = current.target;
 if (!target) {
  const result = await sheets.spreadsheets.batchUpdate({spreadsheetId,requestBody:{requests:[{addSheet:{properties:{title,gridProperties:{rowCount:1000,columnCount:toolHeaders.length,frozenRowCount:1}}}}]}},options);
  target = result.data.replies[0].addSheet.properties;
 }
 const values = encodeTools(clean), length = Math.max(values.length,current.raw.length,2), sheetId = target.sheetId;
 const requests = [];
 if (target.gridProperties.rowCount < length || target.gridProperties.columnCount < toolHeaders.length) requests.push({updateSheetProperties:{properties:{sheetId,gridProperties:{rowCount:Math.max(length,target.gridProperties.rowCount),columnCount:Math.max(toolHeaders.length,target.gridProperties.columnCount)}},fields:'gridProperties.rowCount,gridProperties.columnCount'}});
 requests.push({updateCells:{range:{sheetId,startRowIndex:0,endRowIndex:length,startColumnIndex:0,endColumnIndex:toolHeaders.length},rows:Array.from({length},(_,r)=>({values:Array.from({length:toolHeaders.length},(_,c)=>values[r]?.[c] ? {userEnteredValue:{stringValue:values[r][c]}} : {})})),fields:'userEnteredValue'}});
 if (!current.raw.length) requests.push({repeatCell:{range:{sheetId,startRowIndex:0,endRowIndex:1,startColumnIndex:0,endColumnIndex:toolHeaders.length},cell:{userEnteredFormat:{backgroundColor:{red:.09,green:.15,blue:.23},textFormat:{bold:true,foregroundColor:{red:1,green:1,blue:1}}}},fields:'userEnteredFormat'}});
 await sheets.spreadsheets.batchUpdate({spreadsheetId,requestBody:{requests}},options);
 const saved = await readTools(title);
 if (JSON.stringify(saved.tools)!==JSON.stringify(clean)) throw new PlanError('Tool save verification failed. Refresh the showcase to check your changes.',502);
 const warning=await cleanupCovers(current.tools,saved.tools);
 return {...saved,...(warning?{warning}:{})};
}

export async function saveCategories(entries, revision) {
 const current=await readTools();
 if (current.revision!==revision) throw new PlanError('The collection has newer changes. Close the editor and refresh before trying again.',409);
 const {names,tools}=prepareCategoryChange(entries,current);
 const sheetId=current.categoryTarget?.sheetId ?? Math.floor(Math.random()*1000000000);
 const requests=[];
 if (!current.categoryTarget) requests.push({addSheet:{properties:{sheetId,title:'Automation Categories',gridProperties:{rowCount:100,columnCount:1,frozenRowCount:1}}}});
 const rows=[['Category'],...names.map(name=>[name])], length=Math.max(rows.length,current.categoryRaw.length);
 requests.push({updateCells:{range:{sheetId,startRowIndex:0,endRowIndex:length,startColumnIndex:0,endColumnIndex:1},rows:Array.from({length},(_,i)=>({values:[rows[i]?{userEnteredValue:{stringValue:rows[i][0]}}:{}]})),fields:'userEnteredValue'}});
 // Rename only the Category cells, in the same atomic batch as the category list.
 let toolIndex=0;
 current.raw.slice(1).forEach((row,i)=>{
  if (!row.some(v=>v!=='')) return;
  const tool=tools[toolIndex++];
  if (row[4]!==tool.category) requests.push({updateCells:{start:{sheetId:current.target.sheetId,rowIndex:i+1,columnIndex:4},rows:[{values:[{userEnteredValue:{stringValue:tool.category}}]}],fields:'userEnteredValue'}});
 });
 await sheets.spreadsheets.batchUpdate({spreadsheetId,requestBody:{requests}},options);
 const saved=await readTools();
 if (JSON.stringify(saved.categories)!==JSON.stringify(names) || JSON.stringify(saved.tools)!==JSON.stringify(tools)) throw new PlanError('Save verification failed. Refresh the collection to check your changes.',502);
 return saved;
}
