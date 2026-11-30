export const ALT_BOOK="1I3vZHj0Vk_p5K6fiC3VPezfxwBZ3iBCifYSxP48nD68";
export const ALT_STAGES=["EVT","EVT1","EVT2","DVT1","DVT1A","DVT1B","DVT1C","DVT2","DVT2A","DVT2B","DVT2C","PVT","PVT1","PVT2","PVT3"];
export const ALT_TABLES=[
  {name:"alt_tests",gid:7643101,columns:["test_id","owner_project_id","category","testing_standard","testing_item"]},
  {name:"alt_project_tests",gid:7643102,columns:["project_id","test_id","selected"]},
  {name:"alt_stage_suppliers",gid:7643103,columns:["project_id","stage","supplier_count"]},
  {name:"alt_results",gid:7643104,columns:["project_id","test_id","stage","supplier_rank","result"]},
] as const;
export const ALT_PRODUCT_TABLE={name:"alt_test_product_types",gid:7643105,columns:["test_id","product_type"]} as const;
export const ALT_ROW_TABLE={name:"alt_project_case_rows",gid:7643106,columns:["project_id","row_id","base_test_id","note"]} as const;
export const ALT_PRODUCT_TYPES=["Phone","Watch/Band","Earbuds"];
export type AltTest={productType?:string;id:string;category:string;standard:string;name:string;source:"standard"|"custom"};
// Sheet1 row 2 is the original ALT2019 case. Renaming it must not change its result type.
export const resultRuleName=(t:Pick<AltTest,"id"|"name">&{caseId?:string})=>(t.caseId??t.id)==="template-2"?"ALT2019":t.name;
export function sameStandardLibrary(current:AltTest[],draft:AltTest[]){
  const standards=(tests:AltTest[])=>tests.filter(t=>t.source==="standard");
  const a=standards(current),b=standards(draft);
  return a.length===b.length&&a.every((t,i)=>t.id===b[i].id&&t.name===b[i].name&&t.category===b[i].category&&t.standard===b[i].standard&&t.productType===b[i].productType);
}
export function standardCaseRows(current:AltTest[],draft:AltTest[]){
  const shared=new Set(current.filter(t=>t.source==="standard").map(t=>t.id));
  const existing=new Set(current.map(t=>t.id));
  const rows=draft.filter(t=>shared.has(t.id)||(t.source==="standard"&&!existing.has(t.id)));
  const ids=new Set(rows.map(t=>t.id));
  if(ids.size!==rows.length||[...shared].some(id=>!ids.has(id))||
    rows.some(t=>!shared.has(t.id)&&!/^standard-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(t.id))||
    rows.some(t=>[t.category,t.standard,t.name].some(v=>typeof v!=="string"||!v.trim()||v.length>500)))return null;
  return rows.map(t=>[t.id,"",t.category.trim(),t.standard.trim(),t.name.trim()]);
}
export const ALT_VERDICTS=["Pass","Marginal Pass","Fail","Marginal Fail"];
export const isAltNumeric=(name:string)=>name.trim().toUpperCase()==="ALT2019";
export function altResultValue(name:string,value:unknown):string|number|null{
  if(value==="")return "";
  if(!isAltNumeric(name))return typeof value==="string"&&ALT_VERDICTS.includes(value)?value:null;
  if(typeof value==="string"&&/^-?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value))value=Number(value);
  return typeof value==="number"&&Number.isFinite(value)?value:null;
}
export type AltCaseRow={id:string;caseId:string;note:string};
export type AltData={projectType:string;version:string;tests:AltTest[];caseRows?:AltCaseRow[];stages:string[];selected:string[];suppliers:Record<string,number>;results:Record<string,string|number>};
// Keep the original test ID for the first row so historical results never move.
export function altCaseRows(d:Pick<AltData,"tests"|"caseRows">){
  const groups=new Map<string,AltCaseRow[]>();
  for(const r of d.caseRows??[]){const group=groups.get(r.caseId)??[];group.push(r);groups.set(r.caseId,group);}
  return d.tests.flatMap(t=>{
    const rows=groups.get(t.id)??[];
    return [{...t,caseId:t.id,note:rows.find(r=>r.id===t.id)?.note??""},...rows.filter(r=>r.id!==t.id).map(r=>({...t,...r}))];
  });
}
export const altRowLabel=(t:{name:string;note:string})=>t.note?t.name+" · "+t.note:t.name;
export const resultKey=(test:string,stage:string,rank:number)=>JSON.stringify([test,stage,rank]);
export function columnPassRate(items:AltTest[],results:AltData["results"],stage:string,rank:number){
  let passed=0,total=0;
  for(const test of items){
    if(isAltNumeric(resultRuleName(test)))continue;
    const value=String(results[resultKey(test.id,stage,rank)]??"").trim().toLowerCase();
    if(!value)continue;
    total++;
    if(value==="pass"||value==="marginal pass")passed++;
  }
  return {passed,total};
}
export const ordinal=(n:number)=>n+((n%100>=11&&n%100<=13)?"th":({1:"st",2:"nd",3:"rd"}[n%10]??"th"));
export const altStageColumns=(d:Pick<AltData,"stages"|"suppliers">)=>ALT_STAGES.filter(s=>d.stages.includes(s)).flatMap(stage=>
  Array.from({length:d.suppliers[stage]??0},(_,i)=>({label:stage+" · "+ordinal(i+1),stage,rank:i+1})));
