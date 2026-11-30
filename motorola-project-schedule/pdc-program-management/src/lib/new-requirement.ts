export const databaseId = "1kgXUsPAgrZc24xCpIlXqjII4VkDc4VBG2et8UqNeNbg";
export const tables = [
  {name:"requirements", id:750001, columns:["requirement_id","project_id","requested_by","requirement_text","action_conclusion","status","requested_on","due_on","due_date_status"]},
  {name:"requirement_impacts", id:750002, columns:["requirement_id","dimension","assessment"]},
] as const;
export const dimensions = ["Tech","Schedule","Cost","Expense","Resource"] as const;
export const statuses = ["Pending","Ongoing","Landing","Cancel"];
function displayStatus(value:unknown) {
  const status=String(value??"").trim();
  return status==="Cancelled"?"Cancel":status;
}
export const requesters = ["SW","PM","GPM","CXD","RD"];
export const emptyDraft = {projectId:"",from:"",description:"",action:"",status:"Pending",date:"",due:"",Tech:"",Schedule:"",Cost:"",Expense:"",Resource:""};
export type Draft = typeof emptyDraft;
export type Requirement = Draft & {id:string};
export function requirementMetrics(rows:Pick<Requirement,"from"|"status"|"date">[],today:string) {
  const year=Number(today.slice(0,4))-(today.slice(5,7)<"04"?1:0);
  const start=year+"-04-01", end=(year+1)+"-03-31", months=Array<number>(12).fill(0);
  const byStatus=new Map(statuses.map(s=>[s,0])), byRequester=new Map(requesters.map(s=>[s,0]));
  let fiscal=0;
  for(const r of rows){
    const from=r.from.trim()||"Not recorded";
    byRequester.set(from,(byRequester.get(from)??0)+1);
    const status=displayStatus(r.status)||"Not recorded";
    byStatus.set(status,(byStatus.get(status)??0)+1);
    if(iso(r.date) && r.date>=start && r.date<=end){
      fiscal++; months[(Number(r.date.slice(5,7))+8)%12]++;
    }
  }
  return {start,end,months,fiscal,byStatus:[...byStatus],byRequester:[...byRequester]};
}
const iso=(v:string)=>/^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0,10)===v;
export const validDue=(v:string)=>v==="TBD"||iso(v);
export function requirementDate(value:string|number|undefined):[number|"","TBD"|""] {
  if(typeof value==="number" && Number.isInteger(value))return [value,""];
  const v=String(value??"").trim();
  if(!v || v==="/")return ["",""];
  if(v==="TBD")return ["","TBD"];
  const md=/^(\d{1,2})\/(\d{1,2})$/.exec(v);
  const date=md?`2026-${md[1].padStart(2,"0")}-${md[2].padStart(2,"0")}`:v;
  if(!iso(date))throw new Error("Unrecognized requirement date");
  return [(Date.parse(date)-Date.UTC(1899,11,30))/86400000,""];
}
export function validDraft(value:unknown): value is Draft {
  if(!value || typeof value!=="object") return false;
  const d=value as Draft;
  return Object.keys(emptyDraft).every(k=>typeof d[k as keyof Draft]==="string" && d[k as keyof Draft].length<=50000)
    && !!d.projectId.trim() && requesters.includes(d.from) && !!d.description.trim() && statuses.includes(d.status) && iso(d.date) && validDue(d.due);
}
// Only entries placed on the Roadmap are selectable; retain all catalog names for history.
export function projectCatalog(projectRows:unknown[][],entryRows:unknown[][],months:unknown[][]=[]){
  if(JSON.stringify(projectRows[0]?.slice(0,2))!==JSON.stringify(["project_id","project_name"]) ||
     JSON.stringify(entryRows[0])!==JSON.stringify(["entry_id","project_id"])) throw new Error("Unexpected Roadmap columns");
  const names=new Map<string,string>(), placed=new Set(entryRows.slice(1).map(r=>r[1]));
  for(const [id,name] of projectRows.slice(1)){
    if(typeof id!=="string" || !id || typeof name!=="string" || !name.trim() || names.has(id)) throw new Error("Invalid Roadmap project");
    names.set(id,name);
  }
  const options=[...names].filter(([id])=>placed.has(id)).map(([value,label])=>({value,label})).sort((a,b)=>a.label.localeCompare(b.label));
  const years=new Map<string,string>();
  entryRows.slice(1).forEach((r,i)=>{const year=String(months[i+1]?.[0]??"").match(/^(\d{4})-\d{2}$/)?.[1];
    if(year&&(!years.has(String(r[1]))||year<years.get(String(r[1]))!))years.set(String(r[1]),year);});
  const metadata=new Map(projectRows.slice(1).map(([key,,team,family])=>[String(key),{designTeam:String(team??"").trim(),productFamily:String(family??"").trim(),launchYear:years.get(String(key))??""}]));
  return {names,options,metadata};
}
export function normalizeRow(id:string,r:(string|number)[]) {
  const [requested]=requirementDate(r[0]);
  if(typeof requested!=="number")throw new Error("A concrete request date is required");
  return {parent:[id,r[1],r[2],r[3],r[9],r[10],requested,...requirementDate(r[11])],
    impacts:dimensions.flatMap((dim,i)=>r[i+4]!=="" && r[i+4]!=null?[[id,dim,r[i+4]]]:[])};
}
export const displayRequirementDate=(date:unknown,note:unknown)=>typeof date==="number"?new Date(Date.UTC(1899,11,30)+date*86400000).toISOString().slice(0,10):String(note||date||"");
export function joinRows(parents:unknown[][],impacts:unknown[][]):Requirement[] {
  const byId=new Map<string,Requirement>();
  const display=displayRequirementDate;
  for(const [id,projectId,from,description,action,status,date,due,dueText] of parents){
    if(typeof id!=="string" || !id || byId.has(id)) throw new Error("Invalid requirement key");
    byId.set(id,{...emptyDraft,id,projectId:String(projectId??""),from:String(from??""),description:String(description??""),action:String(action??""),status:displayStatus(status),date:display(date,""),due:display(due,dueText)});
  }
  const seen=new Set<string>();
  for(const [id,dimension,assessment] of impacts){
    const row=byId.get(String(id)),dim=dimension as typeof dimensions[number],key=id+":"+dim;
    if(!row || !dimensions.includes(dim) || seen.has(key)) throw new Error("Invalid impact key");
    seen.add(key);row[dim]=String(assessment??"");
  }
  return Array.from(byId.values());
}
