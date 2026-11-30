export const categories = ["Capacity building/enhancement", "Process optimization", "Others"];
export const columns = {
  project: "project_name", date: "event_date", category: "category", tpm: "tpm_name", owner: "owner_name",
  issue: "issue_description", solution: "countermeasure", impact: "impact", remarks: "remarks", report: "report",
};
export type Field = keyof typeof columns;
export type Milestone = Record<Field, string>;
export type SavedMilestone = Milestone & {id:string};
export type EventIndexRow = Pick<SavedMilestone,"id"|"date"|"category"|"project"> & {row:number;projectId:string};
export const eventPageSize=50;
export const fields = Object.keys(columns) as Field[];
export const emptyRecord: Milestone = {
  project: "", date: "", category: "", tpm: "", owner: "", issue: "", solution: "", impact: "", remarks: "", report: "",
};
function validField(key:Field,value:unknown) {
  if(typeof value!=="string" || value.length>50000) return false;
  if(key==="category") return categories.includes(value);
  if(key==="date"){
    const time=Date.parse(value);
    return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(time) && new Date(time).toISOString().slice(0,10)===value;
  }
  return ["impact","remarks","report"].includes(key) || Boolean(value.trim());
}
export function validRecord(data: unknown): data is Milestone {
  return !!data && typeof data==="object" && fields.every(key=>validField(key,(data as Milestone)[key]));
}
export function validChanges(data: unknown): data is Partial<Milestone> {
  if (!data || typeof data !== "object" || Array.isArray(data)) return false;
  // Validate the patch shape; the API also validates the complete merged event.
  const entries=Object.entries(data);
  return entries.length>0 && entries.every(([key,value])=>fields.includes(key as Field) && validField(key as Field,value));
}
export function dateText(value: unknown): string {
  if (typeof value === "number") {
    const date = new Date(Date.UTC(1899, 11, 30) + Math.floor(value) * 86400000);
    if (Number.isFinite(date.getTime())) return date.toISOString().slice(0, 10);
  }
  const text = String(value ?? "").trim();
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text);
  return us ? [us[3], us[1].padStart(2, "0"), us[2].padStart(2, "0")].join("-") : text;
}
