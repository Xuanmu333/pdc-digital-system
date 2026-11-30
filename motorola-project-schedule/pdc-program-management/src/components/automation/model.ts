import {planToday} from '../../lib/automation/progress.mjs';
export type Task={id:string;parentId:string;name:string;startDate:string;endDate:string;progress:number;owner:string;notes:string};
export type ToolPlan={startDate:string;endDate:string;notes:string};
export type Tool={id:string;name:string;summary:string;description:string;category:string;status:string;owner:string;tags:string;url:string;cover:string;workstreamIds:string[];problem?:string;benefits?:string;version?:string;language?:string;sopUrl?:string};
export type Collection={tools:Tool[];categories:string[];revision:string;canEdit:boolean;canManage:boolean;warning?:string};
export type Plan={tasks:Task[];revision:string};
export const categories=['Data & Integration','Documents','Approvals','Reporting','Quality','Engineering'];
export const stages=['Live','Pilot','In development','Planned'];
export const DAY=86400000;
export const dateMs=(date:string)=>Date.parse(date+'T00:00:00Z');
export const iso=(value:number)=>new Date(value).toISOString().slice(0,10);
export const addDays=(date:string,days:number)=>iso(dateMs(date)+days*DAY);
export const today=planToday;
export const status=(t:Task)=>t.progress===100?'Complete':t.progress>0?'In progress':'Planned';
export const stateClass=(t:Task)=>t.progress===100?'done':t.progress>0?'running':'waiting';
export function coverURL(url:string){return url.startsWith('/covers/')?'/api/automation'+url:url}
export async function request<T>(path:string,payload?:unknown,signal?:AbortSignal):Promise<T>{
 const response=await fetch('/api/automation/'+path,{method:payload?'PUT':'GET',cache:'no-store',headers:payload?{'Content-Type':'application/json'}:undefined,body:payload?JSON.stringify(payload):undefined,signal:signal??AbortSignal.timeout(45000)});
 const data=await response.json();if(!response.ok)throw new Error(data.error||'Unable to load workspace data.');return data;
}
export const message=(error:unknown)=>error instanceof Error?(error.name==='TimeoutError'?'Request timed out. Refresh to check your changes before retrying.':error.message):'Unable to save. Please retry.';
export const iconPaths:Record<string,string> = {
 search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
 edit: '<path d="m14 5 5 5M4 20l4-1L20 7a2.1 2.1 0 0 0-3-3L5 16l-1 4Z"/>',
 pause: '<path d="M9 5v14M15 5v14"/>', play: '<path d="m8 5 11 7-11 7V5Z"/>',
 timeline: '<path d="M5 5h7M9 10h10M5 15h7M12 20h7M3 3v18"/>',
 replay: '<path d="M4 10a8 8 0 1 1 0 5M4 4v6h6"/><path d="m11 8 5 4-5 4V8Z"/>',
 refresh: '<path d="M4 10a8 8 0 0 1 14-4l2 2M20 3v5h-5M20 14a8 8 0 0 1-14 4l-2-2M4 21v-5h5"/>',
 external: '<path d="M14 4h6v6M20 4l-9 9M10 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-5"/>',
 close: '<path d="m6 6 12 12M18 6 6 18"/>', check: '<path d="m5 12 4 4L19 6"/>', plus: '<path d="M12 5v14M5 12h14"/>',
 calendar: '<rect x="4" y="5" width="16" height="16" rx="3"/><path d="M8 3v4M16 3v4M4 10h16M8 14h2M14 14h2M8 17h2"/>',
 sheet: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M5 9h14M5 14h14M5 18h14M10 9v12"/>',
 layers: '<path d="m12 3 10 5-10 5L2 8l10-5ZM2 12l10 5 10-5M2 16l10 5 10-5"/>',
 integration: '<ellipse cx="12" cy="5" rx="7" ry="3"/><path d="M5 5v14c0 1.7 3.1 3 7 3s7-1.3 7-3V5M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3"/>',
 document: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9l-6-6ZM14 3v6h6M8 13h8M8 17h5"/>',
 approval: '<path d="m12 3 8 3v6c0 4-5 8-8 9-3-1-8-5-8-9V6l8-3Z"/><path d="m8 12 3 3 5-6"/>',
 report: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 16v-4M12 16V8M16 16v-6"/>',
 alert: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/>',
 release: '<path d="m12 3 9 5v9l-9 5-9-5V8l9-5ZM3 8l9 5 9-5M12 13v9M8 5l9 5"/>',
 chevron: '<path d="m9 5 7 7-7 7"/>',
};
const definitions = [
 ['Data integration','integration','DATA INTEGRATION', 'IT / Data Platform', 'Connect project data with field mapping and scheduled synchronization.'],
 ['Document intelligence','document','DOCUMENT INTELLIGENCE', 'PMO / AI Team', 'Extract, classify and validate document data for structured storage.'],
 ['Approval automation','approval','APPROVAL FLOW', 'PMO / Business Owners', 'Connect business rules and approvals with automated reminders and audit trails.'],
 ['Project reporting','report','REPORT GENERATION', 'PMO / Program Management', 'Bring progress, milestones and risks into automated weekly reports.'],
 ['Risk & alerts','alert','ALERT & NOTIFICATION', 'Quality / Program Management', 'Detect delays and data anomalies, then trigger alerts and follow-up actions.'],
 ['Release & validation','release','RELEASE & VALIDATION', 'IT / Business Teams', 'Validate integrations, complete acceptance testing and launch with monitoring.'],
];
const phaseNames = [['Field mapping & APIs','Sync validation'],['Document classification','Extraction & validation'],['Approval rules','Cross-team validation'],['Report templates','Aggregation & delivery'],['Alert rules','Channel integration'],['Integration & acceptance','Launch & monitoring']];
export const exampleTasks:Task[] = definitions.flatMap((d,i) => {
 const starts=[2,11,22,33,47,64], lengths=[23,26,27,24,23,18], progress=[100,78,55,30,0,0];
 const startDate=addDays('2026-10-05',starts[i]),endDate=addDays(startDate,lengths[i]);
 const task={id:`example-${i}`,parentId:'',name:d[0],startDate,endDate,progress:progress[i],owner:d[3],notes:d[4]};
 return [task,...phaseNames[i].map((name,j)=>({...task,id:`example-${i}-${j}`,parentId:task.id,name,startDate:addDays(startDate,Math.floor(lengths[i]/2)*j),endDate:j?endDate:addDays(startDate,Math.floor(lengths[i]/2)),progress:Math.max(0,Math.min(100,(progress[i]-j*50)*2))}))];
});
export const exampleTools:Tool[] = [
 ['Data Bridge','Connect scattered project data into one reliable source.','Map fields, validate incoming records and keep project information synchronized across teams.','IT / Data Platform','data, sync, integration','Live'],
 ['Document Intelligence','Turn everyday documents into structured knowledge.','Extract key information, classify documents and review the results before they reach downstream systems.','PMO / AI Team','documents, extraction, AI','Pilot'],
 ['Approval Flow','Move decisions forward with less manual follow-up.','Coordinate review steps, route requests to the right owners and keep a clear record of every decision.','PMO / Business Owners','approval, review, process','In development'],
 ['Report Studio','From project updates to a report that is ready to share.','Bring progress, milestones and risks into consistent weekly reports that teams can review together.','PMO / Program Management','report, weekly, dashboard','Pilot'],
 ['Risk Radar','Bring emerging risks into focus, earlier.','Surface schedule changes and data anomalies, then route alerts to the people who can act on them.','Quality / Program Management','risk, alerts, quality','Planned'],
 ['Release Console','Bring every release checkpoint into one clear view.','Coordinate integration testing, acceptance and release readiness with a shared delivery plan.','IT / Engineering','release, validation, engineering','Planned'],
].map((d,i)=>({id:'demo-tool-'+i,name:d[0],summary:d[1],description:d[2],category:categories[i],status:d[5],owner:d[3],tags:d[4],url:'',cover:'',workstreamIds:[`example-${i}-0`,`example-${i}-1`]}));

export function buildToolCards(tasks:Task[],tools:Tool[],availableCategories:string[]):Tool[]{
 return tasks.filter(task=>task.parentId).map(task=>{
  const saved=tools.find(tool=>tool.workstreamIds.includes(task.id));
  return {...(saved?{problem:saved.problem,benefits:saved.benefits,version:saved.version,language:saved.language,sopUrl:saved.sopUrl}:{}),id:saved?.workstreamIds.length===1?saved.id:`subtask-card:${task.id}`,name:task.name,summary:saved?.summary||task.notes||'Add an introduction to this automation.',description:saved?.description||task.notes,category:saved?.category||availableCategories[0]||'Uncategorized',status:saved?.status||(task.progress===100?'Live':task.progress>0?'In development':'Planned'),owner:saved?.owner||task.owner,tags:saved?.tags||'',url:saved?.url||'',cover:saved?.cover||'',workstreamIds:[task.id]};
 }).concat(tools.filter(tool=>tool.workstreamIds.length===0));
}

export async function uploadCover(file:File):Promise<string>{
 const response=await fetch('/api/automation/covers',{method:'POST',headers:{'Content-Type':file.type},body:file,signal:AbortSignal.timeout(30000)});
 const data=await response.json();if(!response.ok)throw new Error(data.error||'Unable to upload cover.');return data.url;
}
