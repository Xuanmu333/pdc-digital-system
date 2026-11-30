import { DESIGN_TEAM_OPTIONS, PRODUCT_FAMILY_OPTIONS } from "./constants";
import { PRODUCT_CATEGORY_MAPPING, type ProductCategory } from "./schedule-product-category";

export type DesignOptionKind = "pd" | "vendor";
export type Classification = { kind: "team" | "family" | DesignOptionKind; key: string; name: string; category: ProductCategory | "" };
export const isDesignOption=(kind:unknown):kind is DesignOptionKind=>kind==="pd"||kind==="vendor";
export type DesignGroup={team:string;label:"PD"|"Vendor";options:{value:string;label:string}[]};
export function designGroups(teams:Classification[],children:Classification[]):DesignGroup[] {
  return teams.filter(r=>r.kind==="team"&&(r.key==="Inhouse"||r.key==="ODM")).map(r=>{
    const kind=r.key==="Inhouse"?"pd":"vendor";
    return {team:r.name,label:kind==="pd"?"PD":"Vendor",options:children.filter(c=>c.kind===kind).map(c=>({value:kind+":"+c.key,label:c.name}))};
  });
}
export const classificationHeader = ["kind","stable_key","name","product_category"];
export const defaultClassifications = (): Classification[] => [
  ...DESIGN_TEAM_OPTIONS.map(name => ({kind:"team" as const,key:name,name,category:"" as const})),
  ...PRODUCT_FAMILY_OPTIONS.map(name => ({kind:"family" as const,key:name,name,category:PRODUCT_CATEGORY_MAPPING[name]})),
];
const norm = (s:string) => s.trim().toLowerCase();
export function findClassification(rows:Classification[],kind:Classification["kind"],name:string) {
  return rows.find(r=>r.kind===kind && norm(r.name)===norm(name));
}
export class ClassificationError extends Error {}
export function changeClassification(rows:Classification[],input:{kind?:unknown;key?:unknown;name?:unknown;category?:unknown;previousName?:unknown;previousCategory?:unknown}) {
  const {kind,key,category} = input, name=typeof input.name==="string"?input.name.trim():"";
  if ((kind!=="team" && kind!=="family" && !isDesignOption(kind)) || !name || name.length>80 || /[\x00-\x1f]/.test(name) || (kind==="family" && category!=="Phone" && category!=="IoT"))
    throw new ClassificationError("Enter a name and choose a valid product category.");
  const old=key===undefined?undefined:rows.find(r=>r.kind===kind && r.key===key);
  if(key!==undefined && (!old || (old.name!==name || old.category!==(kind==="family"?category:"")) && (old.name!==input.previousName || old.category!==input.previousCategory)))throw new ClassificationError("This option changed. Reload before saving.");
  const owner=findClassification(rows,kind,name);
  if((owner && owner!==old)||rows.some(r=>r!==old&&r.kind===kind&&norm(r.key)===norm(name)))throw new ClassificationError("That name already belongs to another option.");
  return {kind,key:old?.key??name,name,category:kind==="family"?category:""} as Classification;
}
export function classificationMove(rows:Classification[],kind:unknown,key:unknown,target:unknown,previousOrder:unknown) {
  const group=rows.filter(r=>r.kind===kind), from=rows.findIndex(r=>r.kind===kind&&r.key===key),to=rows.findIndex(r=>r.kind===kind&&r.key===target);
  if(from<0||to<0||from===to||JSON.stringify(previousOrder)!==JSON.stringify(group.map(r=>r.key)))
    throw new ClassificationError("The order changed. Reload before moving this option.");
  return {from,to};
}
export function classifyProject(rows:Classification[],design:string,family:string) {
  const team=findClassification(rows,"team",design), type=findClassification(rows,"family",family);
  return {designTeam:team?.name??design,productFamily:type?.name??family,productCategory:type?.category||null,
    familyKey:type?.key??family};
}
