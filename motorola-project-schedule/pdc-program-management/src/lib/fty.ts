export const FTY_STAGES = ["DVT1","DVT1A","DVT1B","DVT1C","DVT2","DVT2A","DVT2B","DVT2C","PVT","PVT1","PVT2","PVT3","OK2Pilot","OK2Ramp","OK2Ship"] as const;
export const TITC_STAGES = ["EVT","EVT1","EVT2",...FTY_STAGES.slice(0,12)] as const;
export type MetricKind = "fty"|"titc";
export type FtyStage = typeof FTY_STAGES[number] | "EVT" | "EVT1" | "EVT2";
export const stagesFor=(kind:MetricKind):readonly FtyStage[]=>kind==="fty"?FTY_STAGES:TITC_STAGES;
export type FtyWeek = {stage:FtyStage; week:number; target:number|null; cwv:number|null;tcTarget?:number|null;tcCwv?:number|null};
export const FTY_SHEET = "fty_weekly";
export const FTY_SHEET_ID = 16450230;
export const FTY_COLUMNS = ["project_id","stage","week_offset","target","cwv","active","source_row"];
export const TITC_COLUMNS=["project_id","stage","week_offset","ti_target","ti_cwv","tc_target","tc_cwv","active","source_row"];
export function stageFromName(name:string,kind:MetricKind="fty") {
  const n=name.toLowerCase().replace(/\s/g,"");
  if(kind==="titc")return TITC_STAGES.find(s=>s.toLowerCase()===n);
  return FTY_STAGES.find(s=>s.toLowerCase()===n) ?? ({pilot:"OK2Pilot",ramp:"OK2Ramp",ship:"OK2Ship"} as Record<string,FtyStage>)[n];
}
export const stageLabel=(s:FtyStage)=>s==="OK2Pilot"?"Pilot":s==="OK2Ramp"?"Ramp":s;
export const weekKey=(r:Pick<FtyWeek,"stage"|"week">)=>r.stage+":"+r.week;
export const defaultWeeks=(s:FtyStage)=>s==="OK2Ship"?0:s==="OK2Pilot"?1:s.startsWith("PVT")?2:4;
export const percentOK=(n:unknown)=>n===null||(typeof n==="number"&&Number.isFinite(n)&&n>=0&&n<=1);
export const gap=(r:Pick<FtyWeek,"target"|"cwv">)=>r.target===null||r.cwv===null?null:Number((r.target-r.cwv).toFixed(12));
export const sortWeeks=(rows:FtyWeek[],kind:MetricKind="fty")=>rows.sort((a,b)=>stagesFor(kind).indexOf(a.stage)-stagesFor(kind).indexOf(b.stage)||a.week-b.week);
export function makeWeeks(stages:FtyStage[],stored:(FtyWeek&{active:boolean})[],kind:MetricKind="fty") {
  const known=new Set(stored.map(r=>r.stage));const rows:FtyWeek[]=stored.filter(r=>r.active).map(({stage,week,target,cwv,tcTarget,tcCwv})=>({stage,week,target,cwv,...(kind==="titc"?{tcTarget,tcCwv}:{})}));
  for (const stage of new Set(stages)) if (!known.has(stage)) {
    const n=defaultWeeks(stage);
    for(let week=n?1:0;week<=n;week++)rows.push({stage,week,target:null,cwv:null,...(kind==="titc"?{tcTarget:null,tcCwv:null}:{})});
  }
  return sortWeeks(rows,kind);
}
export function validWeeks(rows:unknown,stages:FtyStage[],kind:MetricKind="fty"):rows is FtyWeek[] {
  return Array.isArray(rows)&&rows.length<=1500&&rows.every(r=>r&&stages.includes(r.stage)&&Number.isInteger(r.week)&&r.week>=(r.stage==="OK2Ship"?0:1)&&r.week<=99&&percentOK(r.target)&&percentOK(r.cwv)&&(kind==="fty"||percentOK(r.tcTarget)&&percentOK(r.tcCwv)))&&new Set(rows.map(weekKey)).size===rows.length;
}
