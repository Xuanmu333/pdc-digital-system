const wearableTimes = ["5 min charging capacity（UI）", "15mins charging capacity（UI）", "30mins charging capacity（UI）"];
export const phoneDurations = [
  {value:"UI 100% Charge Time(min)", label:"Time to UI 100%"},
  {value:"50% time(min)", label:"Time to 50%"},
  {value:"10%~80% time(min)", label:"Time from 10% to 80%"},
  {value:"Maximum Current Duration(min)", label:"Time at maximum current"},
];

function reading(raw:string, percent:boolean) {
  const match=raw.trim().match(percent ? /^(\d+(?:\.\d+)?)\s*%$/ : /^(\d+(?:\.\d+)?)\s*(?:mins?|minutes?)?$/i);
  const n=match ? Number(match[1]) : NaN;
  return Number.isFinite(n) && (!percent || n<=100) ? n : null;
}

export function chargingRecords(category:string,headers:string[],rows:string[][],duration=phoneDurations[0].value) {
  const index=new Map(headers.map((h,i)=>[h.trim().normalize("NFKC").toLowerCase(),i]));
  const phone=category==="phone-charging";
  return rows.map(row=>{
    const get=(h:string)=>row[index.get(h.normalize("NFKC").toLowerCase())??-1]?.trim()??"";
    const group=phone?get("Wired or Wireless"):get("Items").replace(/\s*\(mAh\)$/i,"");
    const capacity=get(phone?"Capacity(mAh)":"Battery capacity(mAh)");
    const spec=phone ? [get("Product type"),get("Charging Power(W)")&&get("Charging Power(W)")+" W",get("Battery type")] : [get("Charging Rate(mA)")&&get("Charging Rate(mA)").replace(/^(\d+(?:\.\d+)?)(?=\s*(?:\(|$))/,"$1 mA")];
    return {project:get("Project"),group,spec:[...spec,capacity&&capacity+" mAh"].filter(Boolean).join(" · "),
      levels:(phone?["15min","30min"]:wearableTimes).map(h=>reading(get(h),true)),
      minutes:reading(get(phone?duration:"Full Charging time(UI)"),false)};
  }).filter(r=>r.project);
}
