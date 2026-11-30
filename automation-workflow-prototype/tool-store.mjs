import { createHash } from 'node:crypto';
import { sheets, options, spreadsheetId, PlanError } from './plan-store.mjs';
export const toolHeaders = ['ID', 'Name', 'Summary', 'Description', 'Category', 'Status', 'Owner', 'Tags', 'Tool URL', 'Cover URL', 'Workstream IDs'];
export const categories = ['Data & Integration', 'Documents', 'Approvals', 'Reporting', 'Quality', 'Engineering'];
export const stages = ['Live', 'Pilot', 'In development', 'Planned'];
const fields = ['id', 'name', 'summary', 'description', 'category', 'status', 'owner', 'tags', 'url', 'cover', 'workstreamIds'];
const revisionOf = raw => createHash('sha256').update(JSON.stringify(raw)).digest('hex');
export function safeURL(value, cover = false) {
 if (!value) return true;
 if (cover && /^\/covers\/[a-f0-9-]{36}\.(png|jpg|webp)$/.test(value)) return true;
 try { const url = new URL(value); return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password; } catch { return false; }
}
export function validateTools(tools, allowedCategories = categories) {
 if (!Array.isArray(tools) || tools.length > 100) throw new PlanError('The showcase supports up to 100 tools.');
 const ids = new Set();
 return tools.map(tool => {
  if (!tool || typeof tool !== 'object' || !/^[a-zA-Z0-9_-]{1,80}$/.test(tool.id || '') || ids.has(tool.id)) throw new PlanError('Tool IDs are duplicated or invalid.');
  ids.add(tool.id);
  for (const [key, max] of [['name',100],['summary',220],['description',5000],['category',80],['status',40],['owner',100],['tags',200],['url',2000],['cover',2000]]) {
   if (typeof tool[key] !== 'string' || tool[key].length > max) throw new PlanError(`Please check the ${key} field.`);
  }
  if (!tool.name.trim() || !tool.summary.trim()) throw new PlanError('A tool needs a name and a short introduction.');
  if (!allowedCategories.includes(tool.category) || !stages.includes(tool.status)) throw new PlanError('Choose a valid category and stage.');
  if (!safeURL(tool.url) || !safeURL(tool.cover, true)) throw new PlanError('Use an http or https URL without embedded credentials.');
  if (!Array.isArray(tool.workstreamIds) || tool.workstreamIds.length > 100 || tool.workstreamIds.some(id => typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(id))) throw new PlanError('Invalid linked workstreams.');
  return Object.fromEntries(fields.map(key => [key, key === 'workstreamIds' ? [...new Set(tool[key])] : tool[key].trim()]));
 });
}
export function encodeTools(tools) { return [toolHeaders,...tools.map(t => fields.map(key => key === 'workstreamIds' ? JSON.stringify(t[key]) : t[key]))]; }
export function decodeTools(raw, allowedCategories = categories) {
 if (!raw.length) return [];
 if (toolHeaders.some((h,i) => raw[0]?.[i] !== h)) throw new PlanError('The tool sheet columns have changed. Restore the Automation Tools column headers before saving.',409);
 return validateTools(raw.slice(1).filter(row => row.some(v => v !== '')).map(row => Object.fromEntries(fields.map((key,i) => {
  if (key !== 'workstreamIds') return [key,String(row[i] || '')];
  try { return [key,JSON.parse(row[i] || '[]')]; } catch { throw new PlanError('Linked workstream IDs must be a JSON list.'); }
 }))), allowedCategories);
}
export async function readTools(title = 'Automation Tools') {
 const meta = await sheets.spreadsheets.get({spreadsheetId,fields:'sheets.properties(sheetId,title,gridProperties)'},options);
 const target = meta.data.sheets.find(s=>s.properties.title === title)?.properties;
 const raw = target ? (await sheets.spreadsheets.values.get({spreadsheetId,range:`'${title.replaceAll("'","''")}'!A1:K2001`,valueRenderOption:'UNFORMATTED_VALUE'},options)).data.values || [] : [];
 const categoryTarget = meta.data.sheets.find(s=>s.properties.title === 'Automation Categories')?.properties;
 const categoryRaw = categoryTarget ? (await sheets.spreadsheets.values.get({spreadsheetId,range:"'Automation Categories'!A1:A101",valueRenderOption:'UNFORMATTED_VALUE'},options)).data.values || [] : [];
 if (categoryRaw.length && categoryRaw[0]?.[0] !== 'Category') throw new PlanError('Restore the Automation Categories column header before saving.',409);
 const names = categoryRaw.length ? validateCategoryNames(categoryRaw.slice(1).filter(r=>r[0]).map(r=>r[0])) : categories;
 return {tools:decodeTools(raw,names),revision:revisionOf([raw,categoryRaw]),target,raw,categories:names,categoryTarget,categoryRaw};
}
export async function saveTools(tools, revision, title = 'Automation Tools') {
 const current = await readTools(title), clean = validateTools(tools,current.categories);
 if (current.revision !== revision) throw new PlanError('The showcase has newer changes. Close the editor, refresh tools and try again. Your draft is still open.',409);
 let target = current.target;
 if (!target) {
  const result = await sheets.spreadsheets.batchUpdate({spreadsheetId,requestBody:{requests:[{addSheet:{properties:{title,gridProperties:{rowCount:1000,columnCount:11,frozenRowCount:1}}}}]}},options);
  target = result.data.replies[0].addSheet.properties;
 }
 const values = encodeTools(clean), length = Math.max(values.length,current.raw.length,2), sheetId = target.sheetId;
 const requests = [];
 if (target.gridProperties.rowCount < length || target.gridProperties.columnCount < 11) requests.push({updateSheetProperties:{properties:{sheetId,gridProperties:{rowCount:Math.max(length,target.gridProperties.rowCount),columnCount:Math.max(11,target.gridProperties.columnCount)}},fields:'gridProperties.rowCount,gridProperties.columnCount'}});
 requests.push({updateCells:{range:{sheetId,startRowIndex:0,endRowIndex:length,startColumnIndex:0,endColumnIndex:11},rows:Array.from({length},(_,r)=>({values:Array.from({length:11},(_,c)=>values[r]?.[c] ? {userEnteredValue:{stringValue:values[r][c]}} : {})})),fields:'userEnteredValue'}});
 if (!current.raw.length) requests.push({repeatCell:{range:{sheetId,startRowIndex:0,endRowIndex:1,startColumnIndex:0,endColumnIndex:11},cell:{userEnteredFormat:{backgroundColor:{red:.09,green:.15,blue:.23},textFormat:{bold:true,foregroundColor:{red:1,green:1,blue:1}}}},fields:'userEnteredFormat'}});
 await sheets.spreadsheets.batchUpdate({spreadsheetId,requestBody:{requests}},options);
 const saved = await readTools(title);
 if (JSON.stringify(saved.tools)!==JSON.stringify(clean)) throw new PlanError('Tool save verification failed. Refresh the showcase to check your changes.',502);
 return saved;
}

export function validateCategoryNames(names) {
 if (!Array.isArray(names) || !names.length || names.length > 30) throw new PlanError('Use between 1 and 30 categories.');
 const seen = new Set(['all tools']);
 return names.map(name=>{
  if (typeof name !== 'string' || !name.trim() || name.trim().length > 80) throw new PlanError('Category names must contain 1–80 characters.');
  const clean=name.trim(), key=clean.toLowerCase();
  if (seen.has(key)) throw new PlanError('Category names must be unique. All tools is reserved.');
  seen.add(key);return clean;
 });
}
export function prepareCategoryChange(entries, current) {
 if (!Array.isArray(entries)) throw new PlanError('Invalid category list.');
 const names=validateCategoryNames(entries.map(e=>e?.name)), mapping=new Map();
 entries.forEach((entry,i)=>{
  if (entry.original !== null) {
   if (!current.categories.includes(entry.original) || mapping.has(entry.original)) throw new PlanError('Categories have changed. Close the editor and refresh before trying again.',409);
   mapping.set(entry.original,names[i]);
  }
 });
 const tools=current.tools.map(tool=>{
  if (!mapping.has(tool.category)) throw new PlanError('Move tools to another category before removing their current category.');
  return {...tool,category:mapping.get(tool.category)};
 });
 return {names,tools};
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
