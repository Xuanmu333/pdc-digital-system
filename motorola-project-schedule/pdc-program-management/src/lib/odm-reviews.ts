export const ODM_BOOK = "1SWgho5m_sHYbRf0bh_hmsR4sl0UpnfmdosEHa-0Idq4";
export const ODM_PAGE = "function-odm-reviews";
export const HISTORICAL_TOTALS = {name:"historical_review_totals",id:8811,columns:["review_type","product_group","supplier_id","period_start","total_score"]} as const;
export const TABLES = {
  categories: {name:"score_categories", id:8801, columns:["rule_set_id","category_id","name","weight","sort_order"]},
  criteria: {name:"score_criteria", id:8802, columns:["rule_set_id","criterion_id","category_id","name","sub_weight","criterion","sort_order"]},
  modes: {name:"score_modes", id:8803, columns:["rule_set_id","odm_mode","pd_weight","sw_weight"]},
  dimensions: {name:"qbr_dimensions", id:8804, columns:["rule_set_id","dimension_id","name","weight","sort_order"]},
  suppliers: {name:"suppliers", id:8805, columns:["supplier_id","name","is_active"]},
  reviews: {name:"reviews", id:8806, columns:["review_id","review_type","supplier_id","period_start","odm_mode","sw_score","sw_comments","comments","revision","created_at","updated_at","updated_by","rule_set_id"]},
  scores: {name:"review_scores", id:8807, columns:["review_id","criterion_id","pd_score","pd_comments","sw_score","sw_comments","comments"]},
  qbr: {name:"QBR总分表", id:8808, columns:["review_id","dimension_id","score","comments"]},
  rules: {name:"rule_sets", id:8809, columns:["rule_set_id","created_at","created_by"]},
  projects: {name:"review_projects", id:8810, columns:["review_id","project_id"]},
} as const;
export type ReviewType = "MTR" | "QBR";
export type OdmMode = "ODM1" | "ODM2" | "Mix";
export type Category = {id:string;name:string;weight:number;order:number};
export type Criterion = {id:string;categoryId:string;name:string;weight:number;criterion:string;order:number};
export type Dimension = {id:string;name:string;weight:number;order:number};
export type Rules = {id:string;categories:Category[];criteria:Criterion[];dimensions:Dimension[];modes:Record<OdmMode,{pd:number;sw:number}>};
export type Supplier = {id:string;name:string;active:boolean};
export type Score = {criterionId:string;pd:number|null;pdComments:string;sw:number|null;swComments:string;comments:string};
export type QbrScore = {dimensionId:string;score:number|null;comments:string};
export type ReviewDraft = {type:ReviewType;supplierId:string;projectIds:string[];ruleSetId:string;period:string;mode:OdmMode;sw:number|null;swComments:string;comments:string;scores:Score[];qbr:QbrScore[]};
export type Review = ReviewDraft & {id:string;revision:string;updatedAt:string};
export const epoch = Date.UTC(1899,11,30);
export const serialDate = (iso:string)=>(Date.parse(iso+"T00:00:00Z")-epoch)/86400000;
export const isoDate = (serial:number)=>new Date(epoch+serial*86400000).toISOString().slice(0,10);
export const scoreText = (n:number|null)=>n===null?"—":n.toFixed(2);
export function fiscalPeriod(iso:string) {
  const y=Number(iso.slice(0,4)),m=Number(iso.slice(5,7));
  return {year:m<4?y-1:y,quarter:Math.floor(((m+8)%12)/3)+1};
}
export function periodLabel(type:ReviewType,period:string) {
  if(type==="MTR")return new Intl.DateTimeFormat("en",{month:"short",year:"numeric",timeZone:"UTC"}).format(new Date(period+"T00:00:00Z"));
  const {year,quarter}=fiscalPeriod(period);return `FY ${year}/${String(year+1).slice(-2)} · Q${quarter}`;
}
export function periodStart(type:ReviewType,iso:string) {
  const year=iso.slice(0,4),month=Number(iso.slice(5,7));
  return `${year}-${String(type==="MTR"?month:Math.floor((month-1)/3)*3+1).padStart(2,"0")}-01`;
}
const numberOrNull=(v:unknown)=>v===null||typeof v==="number"&&Number.isFinite(v)&&v>=0&&v<=100;
const text=(v:unknown,max=12000):v is string=>typeof v==="string"&&v.length<=max;
export function draftError(raw:unknown,rules:Rules):string|null {
  if(!raw||typeof raw!=="object")return "Invalid review.";
  const d=raw as ReviewDraft;
  if(!["MTR","QBR"].includes(d.type)||!Object.hasOwn(rules.modes,d.mode))return "Choose a review type and ODM mode.";
  if(!text(d.supplierId,160)||!d.supplierId||d.ruleSetId!==rules.id)return "Choose a supplier and valid scoring rules.";
  if(!Array.isArray(d.projectIds)||!d.projectIds.length||d.projectIds.length>100||new Set(d.projectIds).size!==d.projectIds.length||d.projectIds.some(id=>!text(id,160)||!id))return "Select at least one Roadmap project.";
  if(!text(d.period)||!/^20\d{2}-\d{2}-01$/.test(d.period)||!Number.isFinite(serialDate(d.period))||isoDate(serialDate(d.period))!==d.period||periodStart(d.type,d.period)!==d.period)return "Choose a valid reporting period.";
  if(!numberOrNull(d.sw)||!text(d.swComments)||!text(d.comments))return "Scores must be between 0 and 100.";
  if(!Array.isArray(d.scores)||d.scores.length!==rules.criteria.length||new Set(d.scores.map(s=>s?.criterionId)).size!==rules.criteria.length)return "All scoring criteria are required.";
  if(d.scores.some(s=>!s||!rules.criteria.some(c=>c.id===s.criterionId)||!numberOrNull(s.pd)||!numberOrNull(s.sw)||!text(s.pdComments)||!text(s.swComments)||!text(s.comments)))return "Check criterion scores and comments.";
  if(!Array.isArray(d.qbr))return "Invalid QBR dimensions.";
  if(d.type==="MTR") {
    if(d.sw!==null||d.swComments||d.qbr.length)return "MTR uses SW scores for each criterion.";
  }else{
    if(d.scores.some(s=>s.sw!==null||s.swComments))return "QBR uses one manually entered SW score.";
    const ids=rules.dimensions.filter(c=>c.id!=="technical").map(c=>c.id);
    if(d.qbr.length!==ids.length||new Set(d.qbr.map(s=>s?.dimensionId)).size!==ids.length||d.qbr.some(s=>!s||!ids.includes(s.dimensionId)||!numberOrNull(s.score)||!text(s.comments)))return "Enter the six manual QBR dimensions. Technical is calculated.";
  }
  return null;
}
export function calculateReview(d:ReviewDraft,r:Rules) {
  const byId=new Map(d.scores.map(s=>[s.criterionId,s]));
  const side=(team:"pd"|"sw",criteria=r.criteria):number|null=>{
    if(criteria.some(c=>byId.get(c.id)?.[team]==null))return null;
    return criteria.reduce((sum,c)=>sum+byId.get(c.id)![team]!*c.weight*r.categories.find(g=>g.id===c.categoryId)!.weight,0);
  };
  const pd=side("pd"),sw=d.type==="MTR"?side("sw"):d.sw,weights=r.modes[d.mode];
  const technical=pd===null||sw===null?null:pd*weights.pd+sw*weights.sw;
  const dimensions=r.dimensions.map(dim=>({...dim,score:dim.id==="technical"?technical:d.qbr.find(s=>s.dimensionId===dim.id)?.score??null}));
  const total=d.type==="MTR"?technical:dimensions.some(x=>x.score===null)?null:dimensions.reduce((sum,x)=>sum+x.score!*x.weight,0);
  const categories=r.categories.map(cat=>{
    const items=r.criteria.filter(c=>c.categoryId===cat.id),p=side("pd",items),s=d.type==="MTR"?side("sw",items):null;
    return {...cat,pd:p===null?null:p/cat.weight,sw:s===null?null:s/cat.weight};
  });
  return {pd,sw,technical,total,dimensions,categories,pdCount:d.scores.filter(s=>s.pd!==null).length,swCount:d.scores.filter(s=>s.sw!==null).length};
}
export function emptyReview(type:ReviewType,rules:Rules,today:string):ReviewDraft {
  return {type,supplierId:"",projectIds:[],ruleSetId:rules.id,period:periodStart(type,today),mode:"ODM1",sw:null,swComments:"",comments:"",
    scores:rules.criteria.map(c=>({criterionId:c.id,pd:null,pdComments:"",sw:null,swComments:"",comments:""})),
    qbr:type==="QBR"?rules.dimensions.filter(d=>d.id!=="technical").map(d=>({dimensionId:d.id,score:null,comments:""})):[]};
}
export function validateRules(r:Rules) {
  const sum=(ns:number[])=>Math.abs(ns.reduce((a,b)=>a+b,0)-1)<1e-9;
  if(!r.categories.length||!r.criteria.length||!sum(r.categories.map(c=>c.weight))||!sum(r.dimensions.map(c=>c.weight)))throw Error("Invalid scoring weights");
  for(const list of [r.categories,r.criteria,r.dimensions])if(new Set(list.map(x=>x.id)).size!==list.length||list.some(x=>!x.id||!Number.isFinite(x.weight)||x.weight<=0||x.weight>1))throw Error("Invalid scoring definitions");
  for(const c of r.categories)if(!sum(r.criteria.filter(s=>s.categoryId===c.id).map(s=>s.weight)))throw Error("Invalid sub-weights");
  if(r.criteria.some(c=>!r.categories.some(g=>g.id===c.categoryId))||!r.dimensions.some(d=>d.id==="technical"))throw Error("Invalid scoring relationship");
  for(const mode of ["ODM1","ODM2","Mix"] as const){const w=r.modes[mode];if(!w||![w.pd,w.sw].every(n=>Number.isFinite(n)&&n>=0&&n<=1)||!sum([w.pd,w.sw]))throw Error("PD and SW weights must total 100%");}
}
