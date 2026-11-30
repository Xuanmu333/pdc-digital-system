export const exchangeBook = "1HaCUqHjsoHTG5nTsghd29r-_TsZB6mHrqNrosKfoVbY";
export const exchangeTab = "tech_exchanges";
export const exchangeSheetId = 7801;
export const fields = [
  ["function_name","Function"], ["convener","Convener"], ["internal_attendees","PDIII attendees"],
  ["organization_name","Organization"], ["external_attendees","External attendees"], ["exchange_date","Date"],
  ["location","Location"], ["topic","Topic"], ["key_output","Key output"], ["reference_url","Reference link"],
] as const;
export const columns = ["exchange_id", ...fields.map(([key])=>key)];
export type Exchange = Record<(typeof fields)[number][0],string>;
export type Entry = Exchange & {exchange_id:string};
export const required = new Set<string>(["function_name","exchange_date","organization_name","topic"]);
const epoch = Date.UTC(1899,11,30);
export function isoDate(serial:number){return new Date(epoch+serial*86400000).toISOString().slice(0,10);}
export function serialDate(iso:string){return (Date.parse(iso+"T00:00:00Z")-epoch)/86400000;}
export function validDraft(raw:unknown):raw is Exchange {
  if(!raw || typeof raw!=="object")return false;
  const d=raw as Exchange;
  if(!fields.every(([k])=>typeof d[k]==="string" && d[k].length<=12000 && (!required.has(k)||d[k].trim())))return false;
  const s=serialDate(d.exchange_date);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(d.exchange_date)||!Number.isInteger(s)||isoDate(s)!==d.exchange_date)return false;
  if(d.reference_url){try{if(!["https:","http:"].includes(new URL(d.reference_url).protocol))return false;}catch{return false;}}
  return true;
}
export function exchangeStats(rows:Entry[]){
  const count=(key:(e:Entry)=>string)=>{const m=new Map<string,number>();for(const e of rows){const k=key(e);m.set(k,(m.get(k)??0)+1);}return [...m.entries()];};
  return {total:rows.length, months:count(e=>e.exchange_date.slice(0,7)).sort(([a],[b])=>a.localeCompare(b)),functions:count(e=>e.function_name).sort(([a,x],[b,y])=>y-x||a.localeCompare(b))};
}
