import {PlanError,prepareCategoryChange} from './validation.mjs';

// A category names its workstream; child task IDs and dates are never rewritten here.
export function prepareCategoryPlan(entries,current){
 const {names,tools}=prepareCategoryChange(entries,current);
 const mapping=new Map(entries.filter(entry=>entry.original!==null).map(entry=>[entry.original,entry.name.trim()]));
 const parents=current.tasks.filter(task=>!task.parentId),used=new Set(),removed=new Set();
 for(const parent of parents){
  const category=current.categories.find(name=>name.toLowerCase()===parent.name.toLowerCase());
  if(!category||used.has(category))throw new PlanError('Existing categories and workstreams conflict. Review them before changing categories.',409);
  used.add(category);
  if(!mapping.has(category)){
   if(current.tasks.some(task=>task.parentId===parent.id))throw new PlanError('Move tools to another category before removing their workstream.');
   removed.add(parent.id);
  }
 }
 const tasks=current.tasks.filter(task=>!removed.has(task.id)).map(task=>{
  if(task.parentId)return {...task};
  const category=current.categories.find(name=>name.toLowerCase()===task.name.toLowerCase());
  return {...task,name:mapping.get(category)};
 });
 // New empty categories gain their workstream when their first tool plan is saved.
 return {categories:names,tools,tasks};
}
