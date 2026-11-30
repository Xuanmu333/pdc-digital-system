import {dateProgress} from './progress.mjs';
export class PlanError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}
export function validDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}
export function validateTasks(tasks) {
  if (!Array.isArray(tasks) || tasks.length > 100) throw new PlanError('A plan supports up to 100 tasks.');
  const ids = new Set();
  for (const task of tasks) {
    if (!task || typeof task !== 'object' || !/^[a-zA-Z0-9_-]{1,80}$/.test(task.id || '') || ids.has(task.id)) throw new PlanError('Task IDs are duplicated or invalid. Please reload.');
    ids.add(task.id);
    for (const [key, max] of [['name', 100], ['owner', 100], ['notes', 2000], ['parentId', 80]]) {
      if (typeof task[key] !== 'string' || task[key].length > max) throw new PlanError('Please check the length of names, owners and notes.');
    }
    if (!task.name.trim()) throw new PlanError('Please name every task.');
    if (task.parentId || !tasks.some(child => child?.parentId === task.id)) {
      if (!validDate(task.startDate) || !validDate(task.endDate)) throw new PlanError(`Dates for ${task.name} must use YYYY-MM-DD.`);
      if (task.startDate > task.endDate) throw new PlanError(`The end date for ${task.name} cannot precede its start date.`);
    }
    if (!Number.isInteger(task.progress) || task.progress < 0 || task.progress > 100) throw new PlanError('Progress must be an integer from 0 to 100.');
  }
  for (const task of tasks.filter(t => t.parentId)) {
    const parent = tasks.find(t => t.id === task.parentId);
    if (!parent || parent.id === task.id || parent.parentId) throw new PlanError('Every subtask must belong to a valid workstream.');
  }
  return tasks.map(t => {
    const children = t.parentId ? [] : tasks.filter(child => child.parentId === t.id);
    const startDate = children.length ? children.map(child => child.startDate).sort()[0] : t.startDate;
    const endDate = children.length ? children.map(child => child.endDate).sort().at(-1) : t.endDate;
    return { id: t.id, parentId: t.parentId, name: t.name.trim(), startDate, endDate, progress: dateProgress(startDate,endDate), owner: t.owner.trim(), notes: t.notes.trim() };
  });
}

export const categories = ['Data & Integration', 'Documents', 'Approvals', 'Reporting', 'Quality', 'Engineering'];
export const stages = ['Live', 'Pilot', 'In development', 'Planned'];
export const profileLimits = {problem:5000,benefits:5000,version:80,language:100,sopUrl:2000};
const fields = ['id', 'name', 'summary', 'description', 'category', 'status', 'owner', 'tags', 'url', 'cover', 'workstreamIds'];
export function safeURL(value, cover = false) {
 if (!value) return true;
 if (cover && /^\/(?:api\/automation\/)?covers\/[a-f0-9-]{36}\.(png|jpg|webp)$/.test(value)) return true;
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
  const profile={};
  for(const [key,max] of Object.entries(profileLimits)){
   const value=tool[key]??'';
   if(typeof value!=='string'||value.length>max)throw new PlanError(`Please check the ${key} field.`);
   if(value.trim())profile[key]=value.trim();
  }
  if(!safeURL(profile.sopUrl))throw new PlanError('Use an http or https SOP URL without embedded credentials.');
  return {...Object.fromEntries(fields.map(key => [key, key === 'workstreamIds' ? [...new Set(tool[key])] : tool[key].trim()])),...profile};
 });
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

export function validateWorkspace(input){
 if(!input||typeof input!=='object')throw new PlanError('Invalid workspace draft.');
 const tasks=validateTasks(input.tasks),categories=validateCategoryNames(input.categories),tools=validateTools(input.tools,categories);
 const subtasks=new Set(tasks.filter(task=>task.parentId).map(task=>task.id)),linked=new Set();
 for(const tool of tools){
  if(tool.workstreamIds.length===0){if(tool.status!=='Live')throw new PlanError('Tools without a plan must be marked as Live.');continue}
  const id=tool.workstreamIds[0];
  if(tool.workstreamIds.length!==1||!subtasks.has(id)||linked.has(id))throw new PlanError('Each tool must link to one unique plan subtask.');
  linked.add(id);
 }
 return {tasks,categories,tools};
}
