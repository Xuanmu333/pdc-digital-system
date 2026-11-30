import {PlanError,validateTools,validateTasks,validDate} from './validation.mjs';
import {dateProgress} from './progress.mjs';

// Build only this tool's plan changes. General plan/category editing stays owner-only.
export function prepareToolPlan(input,current){
 const tool=validateTools([input.tool],current.categories)[0];
 const existing=current.tools.find(item=>item.id===tool.id);
 if(existing&&JSON.stringify(existing.workstreamIds)!==JSON.stringify(tool.workstreamIds))throw new PlanError('The tool link changed. Reload before editing its plan.',409);
 if(tool.workstreamIds.length>1)throw new PlanError('This tool has multiple legacy plan links. Review its plan before editing.',409);
 const linkedId=tool.workstreamIds[0],linked=current.tasks.find(task=>task.id===linkedId);
 if(linkedId&&(!linked?.parentId||current.tools.some(item=>item.id!==tool.id&&item.workstreamIds.includes(linkedId))))throw new PlanError('This plan subtask is unavailable or already linked to another tool.',409);
 let tasks=current.tasks.map(task=>({...task}));
 if(input.plan===null){
  if(linkedId)throw new PlanError('Keep the existing delivery plan when editing this tool.');
  if(tool.status!=='Live')throw new PlanError('Tools without a plan must be marked as Live.');
 }else{
  const plan=input.plan;
  if(!plan||!validDate(plan.startDate)||!validDate(plan.endDate)||plan.endDate<plan.startDate)throw new PlanError('Choose a valid start date and end date for the tool plan.');
  if(typeof plan.notes!=='string'||plan.notes.length>2000)throw new PlanError('Plan notes must be no more than 2000 characters.');
  let parent=linked&&(!existing||existing.category===tool.category)?tasks.find(task=>task.id===linked.parentId):undefined;
  if(!parent){
   const matches=tasks.filter(task=>!task.parentId&&task.name.toLowerCase()===tool.category.toLowerCase());
   if(matches.length>1)throw new PlanError('Multiple workstreams match this category. Ask the plan administrator to resolve them.',409);
   parent=matches[0];
  }
  if(!parent){parent={id:crypto.randomUUID(),parentId:'',name:tool.category,startDate:plan.startDate,endDate:plan.endDate,progress:0,owner:'',notes:''};tasks.push(parent)}
  const task={id:linked?.id||crypto.randomUUID(),parentId:parent.id,name:tool.name,startDate:plan.startDate,endDate:plan.endDate,progress:dateProgress(plan.startDate,plan.endDate),owner:tool.owner,notes:plan.notes};
  tasks=linked?tasks.map(item=>item.id===linked.id?task:item):[...tasks,task];
  tool.workstreamIds=[task.id];
  tasks=validateTasks(tasks);
 }
 const tools=existing?current.tools.map(item=>item.id===tool.id?tool:item):[...current.tools,tool];
 return {tasks,tools,categories:current.categories};
}
