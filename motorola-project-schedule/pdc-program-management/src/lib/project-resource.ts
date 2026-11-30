export const resourceBook="1LEtNClWQFj-cKpUwqXaifPoSSopI4cQDZlgNhkE03kw";
export const teams=[
  {name:"PDC",roles:["TPM","ME","BB","RF","Audio","ANT","Display","Battery","charger","WLC","FPS","Camera HW","Camera SE","CXPM","RPA","SPM"]},
  {name:"Core Team",roles:["GPM","PM","Camera PM","NPI","PQM","SQE","Budget & Expense","ID","CMF"]},
];
export const roles=teams.flatMap(team=>team.roles);
export const gates=["TR","DVT Exit","PVT Exit","OK2Ship"];
export const resourceTables=[
  {id:6101,name:"resource_rosters",columns:["roster_id","project_id"]},
  {id:6102,name:"resource_assignments",columns:["roster_id","role","assignment_text"]},
  {id:6103,name:"resource_milestones",columns:["roster_id","milestone","milestone_date","source_note"]},
];
export type ResourceDraft={projectId:string; assignments:Record<string,string>};
export function draftValid(value:unknown):value is ResourceDraft{
  if(!value||typeof value!=="object")return false;
  const d=value as ResourceDraft;
  const fields=(x:unknown,keys:string[])=>!!x&&typeof x==="object"&&!Array.isArray(x)&&Object.entries(x).every(([k,v])=>keys.includes(k)&&typeof v==="string"&&v.length<=4000);
  return typeof d.projectId==="string"&&!!d.projectId&&fields(d.assignments,roles)&&Object.values(d.assignments).some(v=>v.trim());
}
export function rosterRows(id:string,d:ResourceDraft){
  return [[[id,d.projectId]],roles.flatMap(role=>d.assignments[role]?.trim()?[[id,role,d.assignments[role].trim()]]:[])];
}
