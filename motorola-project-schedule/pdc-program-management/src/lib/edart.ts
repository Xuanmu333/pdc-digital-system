export const EDART_BOOK = "1MvJ4QVu6JRV4qrJGZbPYdAaH_mPxpvdVBTI5d3GxGiM";
export const EDART_TABLES = [
  { name: "dart_stage_weeks", gid: 16450301, columns: ["project_id", "stage", "week_count"] },
  { name: "dart_weekly_rates", gid: 16450302, columns: ["project_id", "stage", "week_offset", "function", "target", "cwv"] },
] as const;
export const FUNCTIONS = ["ME", "BB", "RF", "ANT", "Audio"] as const;
export type Rates = {target:number|null; cwv:number|null};
export function dartCwvTone(rates: Rates | undefined): "red" | "yellow" | null {
  if (rates?.target == null || rates.cwv == null) return null;
  const gap = rates.target - rates.cwv;
  // Decimal rates exactly 20 points apart can subtract to slightly less than 0.2.
  return gap >= 0.2 - Number.EPSILON ? "red" : gap > 0 ? "yellow" : null;
}
export type DartData = {version:string; stages:string[]; weeks:Record<string,number>; rates:Record<string,Rates>};
export const rateKey = (stage:string, week:number, fn:string) => [stage,week,fn].join(":");
export const validCount = (n:unknown):n is number => typeof n==="number" && Number.isInteger(n) && n>=0 && n<=99;
export function validEdits(stages:string[], weeks:Record<string,number>, edits:Record<string,Rates>) {
  if (!weeks || typeof weeks!=="object" || Array.isArray(weeks) || Object.keys(weeks).length!==stages.length ||
      !stages.every(s=>Object.hasOwn(weeks,s)&&validCount(weeks[s])) || !edits || typeof edits!=="object" || Array.isArray(edits)) return false;
  return Object.entries(edits).every(([key,r])=>{
    const [s,w,f]=key.split(":"), n=Number(w);
    const pct=(v:unknown)=>v===null||(typeof v==="number"&&Number.isFinite(v)&&v>=0&&v<=1);
    return key===rateKey(s,n,f)&&stages.includes(s)&&Number.isInteger(n)&&n>=1&&n<=weeks[s]&&FUNCTIONS.some(fn=>fn===f)&&r&&pct(r.target)&&pct(r.cwv);
  });
}
