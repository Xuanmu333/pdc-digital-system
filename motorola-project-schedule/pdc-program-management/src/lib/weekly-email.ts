import { productCategory } from "./schedule-product-category";
import { statusWeekNumber } from "./status-week";
import { parseCalendarDate } from "./apple-calendar";
import { DESIGN_TEAM_OPTIONS } from "./constants";
import type { Classification } from "./project-classifications";

export type WeeklyOdmDetails = {family:string;vendor:string};
export function weeklyOdmProjects(projects:string[], meta:Record<string,{designTeam:string;productFamily:string;productCategory:string|null;designAssignment?:string}>, catalog:Classification[]):Record<string,WeeklyOdmDetails> {
  const team=catalog.find(row=>row.kind==="team"&&row.key==="ODM");
  const vendors=new Map(catalog.filter(row=>row.kind==="vendor").map(row=>["vendor:"+row.key,row.name]));
  return Object.fromEntries(projects.flatMap(project=>{
    const row=meta[project];
    return team&&row?.designTeam===team.name&&(row.productCategory==="Phone"||row.productCategory==="IoT")
      ? [[project,{family:row.productFamily,vendor:vendors.get(row.designAssignment??"")??""}]] : [];
  }));
}
export function weeklyProjectLabel(project:string, details?:WeeklyOdmDetails, phase?:string) {
  return details ? project+" ("+[details.family,details.vendor,phase].map(value=>value||"—").join(", ")+")" : project;
}

export function weeklyProjectGroup(meta?: {productFamily:string; designTeam:string; productCategory?:"Phone"|"IoT"|null}) {
  if (!meta) return "";
  const category = meta.productCategory ?? productCategory(meta.productFamily);
  if (category === "IoT" || /^iot$/i.test(meta.productFamily.trim())) return "IOT";
  if (category !== "Phone") return "";
  return meta.designTeam.trim();
}

export function weeklyProgramName(projects: string[], groups: Record<string,string>) {
  if (projects.length < 2) return projects[0] ?? "";
  const order = [...DESIGN_TEAM_OPTIONS, "IOT"];
  const selected = new Set(projects.map(p => groups[p] || p));
  return [...order.filter(g => selected.has(g)), ...[...selected].filter(g => !order.includes(g)).sort()].join(" / ");
}

export function weeklySubject(projects: string[], groups: Record<string,string>, week: string) {
  const start = parseCalendarDate(week);
  if (!projects.length || start === null) return "";
  const date = (days:number) => new Date(start + days * 86400000);
  const monthDay = (d:Date) => (d.getUTCMonth()+1) + "/" + d.getUTCDate();
  const name = weeklyProgramName(projects,groups);
  return "MBG PDC, PDⅢ - Weekly " + name + " Program Progress Letter| " + date(3).getUTCFullYear() + "." + statusWeekNumber(week) + "," + monthDay(date(0)) + "-" + monthDay(date(6));
}

export type WeeklyRecipient = { name: string; address: string };

export function formatRecipients(people: WeeklyRecipient[]) {
  return people.map(({name,address}) => name ? JSON.stringify(name)+" <"+address+">" : address).join("; ");
}

export function weeklyRecipients(to: string, cc: string) {
  const seen = new Set<string>(), invalid: string[] = [];
  function parse(list:string) {
    const people: WeeklyRecipient[] = [];
    let start=0, quoted=false;
    function add(token:string) {
      if (!token) return;
      const named=/^(.*?)\s*<([^<>]+)>$/u.exec(token);
      let name=named?.[1]?.trim()??"";
      if(name.startsWith('"') && name.endsWith('"')) name=name.slice(1,-1).replace(/\\(["\\])/g,"$1");
      const address=(named?.[2]??token).trim();
      if (/[\u0000-\u001f\u007f<>]/.test(name) || /[\u0000-\u001f\u007f"]/.test(address) || !/^[^\s@<>(),;:]+@[^\s@<>(),;:]+\.[^\s@<>(),;:]+$/.test(address)) { invalid.push(token); return; }
      const key = address.toLowerCase();
      if (!seen.has(key)) { seen.add(key); people.push({name,address}); }
    }
    for(let i=0;i<list.length;i++){
      const ch=list[i];
      if(quoted && ch==="\\"){i++;continue;}
      if(ch==='"') quoted=!quoted;
      else if(!quoted && /[,;\r\n]/.test(ch)){add(list.slice(start,i).trim());start=i+1;}
    }
    const tail=list.slice(start).trim();
    if(quoted) invalid.push(tail); else add(tail);
    return people;
  }
  return {to:parse(to), cc:parse(cc), invalid};
}
