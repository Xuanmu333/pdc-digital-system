export type ThermalField = { code: string; label: string; slot: number; decimal: boolean; limit: number | null; na: boolean };
export type ThermalScenario = { id: string; name: string; category: string; version: string; ambient: number; duration: number; fields: ThermalField[] };
export type ThermalEntry = { scenario: string; name?: string; posture: string; values: Record<string, string> };
export type ThermalRun = { id: string; project: string; version: string; form: string; entries: ThermalEntry[] };
export const SURFACES = ["Front", "Backlight", "Back Glass", "Back Plastic/PU", "Back Metal", "Metal Frame"];
export const BASE = ["Project", "Scenarios", "Category", "Test scenarios", ...SURFACES];
export const EXTRA = ["Form factor","Posture","Scenario ID","Slot","Unit No","Infrared cam No","Result","Comments","Test ID"];
const names: Record<string,string> = {front:"Front",back_metal:"Back Metal",back_glass:"Back Glass",back_plastic_pu:"Back Plastic/PU",metal_frame:"Metal Frame",unit_no:"Unit No",infrared_cam_no:"Infrared cam No",overall_result:"Result",comments:"Comments"};
export const fieldKey = (f: ThermalField) => f.code + ":" + f.slot;
export const customFields: ThermalField[] = Object.entries(names).map(([code,label])=>({code,label,slot:1,decimal:SURFACES.includes(label),limit:null,na:false}));
export const editableThermalField = (label:string) => SURFACES.includes(label) || ["Unit No","Infrared cam No","Result","Comments"].includes(label);
const number = (s:string) => /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(s.trim()) && Number.isFinite(Number(s));

export function parseTemplates(scenarios:string[][], fields:string[][]):ThermalScenario[]{
  function objects(table:string[][],required:string[]) {
    const [headers=[],...rows]=table;
    if(required.some(k=>!headers.includes(k)))throw new Error("Thermal template schema is incomplete.");
    return rows.filter(r=>r.some(Boolean)).map(r=>Object.fromEntries(headers.map((h,i)=>[h,String(r[i]??"")])));
  }
  const defs=objects(fields,["scenario_id","field_code","field_label","field_order","value_type","slot_start","limit_kind","limit_c"]);
  return objects(scenarios,["scenario_id","scenario_name","version_code","scenario_order","ambient_c","duration_min","category"]).sort((a,b)=>Number(a.scenario_order)-Number(b.scenario_order)).map(s=>({
    id:s.scenario_id,name:s.scenario_name,category:s.category,version:s.version_code,ambient:Number(s.ambient_c),duration:Number(s.duration_min),
    fields:defs.filter(f=>f.scenario_id===s.scenario_id).sort((a,b)=>Number(a.field_order)-Number(b.field_order)||Number(a.slot_start)-Number(b.slot_start)).map(f=>{
      if(!Object.hasOwn(names,f.field_code)||!Number.isInteger(Number(f.slot_start))||Number(f.slot_start)<1||(f.limit_kind==="specified"&&!number(f.limit_c)))throw new Error("Unsupported thermal template field.");
      return {code:f.field_code,label:f.field_label,slot:Number(f.slot_start),decimal:f.value_type==="decimal",limit:f.limit_kind==="specified"?Number(f.limit_c):null,na:f.limit_kind==="not_applicable"};
    })
  }));
}

export function runRows(run:ThermalRun,templates:ThermalScenario[],headers:string[]):(string|number)[][] {
  if(!run || !/^[\da-f-]{36}$/i.test(run.id)||typeof run.project!=="string"||!run.project.trim()||run.project.length>150||!["Bar","Foldable"].includes(run.form)||!["V09","V10"].includes(run.version)||!templates.some(s=>s.version===run.version)||!Array.isArray(run.entries)||!run.entries.length||run.entries.length>300)throw new Error("Choose a project, form factor and version, and enter at least one result.");
  const seen=new Set<string>();
  return run.entries.flatMap(e=>{
    if(!e || !(run.form==="Foldable"?["Close","Open"].includes(e.posture):e.posture==="")||typeof e.scenario!=="string"||!e.values||typeof e.values!=="object"||Array.isArray(e.values))throw new Error("Invalid test state or values.");
    const custom=/^custom:[0-9a-f-]{36}$/i.test(e.scenario);
    const def=templates.find(s=>s.id===e.scenario&&s.version===run.version);
    if(!(def||custom&&typeof e.name==="string"&&e.name.trim()&&e.name.length<=180))throw new Error("Invalid scenario for this version.");
    const key=e.posture+"/"+e.scenario;
    if(seen.has(key))throw new Error("Duplicate test item in this state."); seen.add(key);
    const bySlot=new Map<number,Record<string,string|number>>();
    for(const [k,v] of Object.entries(e.values)){
      const f=(def?.fields??customFields).find(f=>fieldKey(f)===k);
      if(!f||typeof v!=="string"||v.length>2000||!v.trim()||(f.decimal&&!number(v)))throw new Error("Check measurement values and field names.");
      const row=bySlot.get(f.slot)??{Project:run.project.trim(),Scenarios:run.version,Category:def?.category??"Additional test","Test scenarios":def?.name??e.name!.trim(),"Form factor":run.form,Posture:e.posture,"Scenario ID":e.scenario,Slot:f.slot,"Test ID":run.id};
      row[names[f.code]]=f.decimal?Number(v):v.trim();bySlot.set(f.slot,row);
    }
    if(!bySlot.size)throw new Error("Empty test item.");
    return [...bySlot].sort(([a],[b])=>a-b).map(([,row])=>headers.map(h=>row[h]??""));
  });
}
export function readingStatus(raw:string, fields:ThermalField[],surface:string,slot:string) {
  const candidates=fields.filter(f=>names[f.code]===surface&&(!slot||f.slot===Number(slot)));
  if(!number(raw)||candidates.length!==1||candidates[0].limit===null)return {status:"unrated",limit:null};
  const limit=candidates[0].limit;
  return {status:Number(raw)>limit?"over":"within",limit};
}

type ReviewedCell = {value:string; status:string; limit:number|null};
export function summarizeThermalReadings<T extends {cells:ReviewedCell[]}>(rows:T[]) {
  const surfaces=SURFACES.map(label=>({label,recorded:0,rated:0,over:0}));
  const exceptions:{row:T;surface:string;value:string;limit:number;delta:number}[]=[];
  for(const row of rows) row.cells.forEach((cell,i)=>{
    if(!cell.value)return;
    const surface=surfaces[i];
    surface.recorded++;
    if(cell.limit===null)return;
    surface.rated++;
    if(cell.status==="over"){
      surface.over++;
      exceptions.push({row,surface:surface.label,value:cell.value,limit:cell.limit,delta:Number(cell.value)-cell.limit});
    }
  });
  return {surfaces,exceptions:exceptions.sort((a,b)=>b.delta-a.delta)};
}
