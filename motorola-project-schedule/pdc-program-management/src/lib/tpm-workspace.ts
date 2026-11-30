export type TpmGroup = "project" | "daily";
export type TpmLink = { id: string; group: TpmGroup; name: string; url: string; icon?: string };
export function validTpmIcon(value: unknown): value is string {
  return typeof value === "string" && value.length <= 45000 && /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(value);
}
export type WorkPoint = {x:number;y:number};
export type TpmWorkspace = { links: TpmLink[]; pins: string[]; order?: string[]; positions?: Record<string,number>; workPositions?:Record<string,WorkPoint>; dropPositions?:Record<string,WorkPoint> };
export function personalLayout(rows:string[][], email:string, links:TpmLink[]) {
  const allowed=new Set(links.map(l=>l.id)), ranks=new Map<string,number>(), slots=new Map<string,number>();
  const workPoints=new Map<string,WorkPoint>();
  const dropped=new Map<string,WorkPoint>();
  for(const [owner,id,rank,slot,x,y,dx,dy] of rows){
    if(owner?.trim().toLowerCase()!==email.trim().toLowerCase()||!allowed.has(id))continue;
    if(String(rank??"").trim()!==""&&Number.isInteger(+rank)&&+rank>=0)ranks.set(id,+rank);
    if(String(slot??"").trim()!==""&&+slot>=0&&+slot<=1)slots.set(id,+slot);
    if([x,y].every(v=>String(v??"").trim()!==""&&+v>=0&&+v<=1))workPoints.set(id,{x:+x,y:+y});
    if([dx,dy].every(v=>String(v??"").trim()!==""&&+v>=0&&+v<=1))dropped.set(id,{x:+dx,y:+dy});
  }
  return {order:[...ranks].sort((a,b)=>a[1]-b[1]).map(([id])=>id),positions:Object.fromEntries(slots),workPositions:Object.fromEntries(workPoints),...(dropped.size?{dropPositions:Object.fromEntries(dropped)}:{})};
}
const suggested:TpmLink[] = [
  {id:"suggested:status", group:"project", name:"Product Status", url:"/schedule"},
  {id:"suggested:events", group:"project", name:"Key Project Events", url:"/project-milestones"},
  {id:"suggested:weekly", group:"daily", name:"Weekly Report", url:"/weekly-report"},
  {id:"suggested:requirements", group:"daily", name:"New Requirement", url:"/new-requirement"},
  {id:"suggested:tools", group:"daily", name:"TPM Tools", url:"/toolbox/automation"},
  {id:"suggested:project-resource", group:"project", name:"Project Resource", url:"/function/tpm/project-resource"},
  {id:"suggested:odm-reviews", group:"daily", name:"MTR & QBR", url:"/function/tpm/odm-reviews"},
];
export const defaultTpmEntry=(id:string)=>suggested.find(entry=>entry.id===id);
export function isTechExchangeLink(url:string) {
  return /^(?:https:\/\/pdc-program-management-yji4fivn2a-de\.a\.run\.app)?\/function\/tpm\/tech-exchange\/?(?:[?#].*)?$/.test(url);
}
export function safeTpmUrl(raw: string) {
  const value = raw.trim();
  if (!value || value.length > 2048 || /[\\\s]/.test(value) || value.startsWith("//")) return "";
  if (value.startsWith("/")) return value;
  try {
    const u = new URL(value);
    return u.protocol === "https:" && !u.username && !u.password ? u.href : "";
  } catch { return ""; }
}
export function workspaceFromRows(entries: string[][], shortcuts: string[][], email: string, includeSuggestions=false): TpmWorkspace {
  const links: TpmLink[] = [];
  for (const [id, group, name, raw, icon] of entries) {
    const url = safeTpmUrl(raw || "");
    if (isTechExchangeLink(url)) continue;
    if (id && name && url && (group === "project" || group === "daily")) links.push({ id, group, name, url, ...(validTpmIcon(icon) ? { icon } : {}) });
  }
  const selected = new Set<string>();
  for (const [owner, id, pinned] of shortcuts) {
    if (owner?.trim().toLowerCase() !== email.trim().toLowerCase()) continue;
    if (String(pinned).toLowerCase() === "true") selected.add(id); else selected.delete(id);
  }
  if(includeSuggestions){
    const required=new Set(["/new-requirement","/weekly-report","/project-milestones","/function/tpm/project-resource","/function/tpm/odm-reviews"]);
    const existingGroups=new Set(links.filter(l=>!defaultTpmEntry(l.id)).map(l=>l.group));
    for(const item of suggested){
      if(links.some(link=>link.id===item.id))continue;
      if(required.has(item.url)){
        const existing=links.find(l=>l.url===item.url);
        if(existing){
          if(selected.has(item.id)&&!selected.has(existing.id))existing.id=item.id;
          continue;
        }
      }else if(existingGroups.has(item.group)&&!selected.has(item.id))continue;
      links.push(item);
    }
  }
  return { links, pins: links.filter(link => selected.has(link.id)).map(link => link.id) };
}
