export type FilterProject={id:string;project:string;designTeam:string;productFamily:string;launchYear:string};
export const projectFacets={designTeam:"Design Team",productFamily:"Product Family",launchYear:"Launch Year"} as const;
export type FacetKey=keyof typeof projectFacets;
export const missingFacet="__uncategorized__";
const normalize=(s:string)=>s.trim().toLowerCase().replace(/[\s_-]+/g,"");
export function matchesProject(p:FilterProject,query:string,filters:Record<FacetKey,string[]>){
  return normalize(p.project).includes(normalize(query)) && (Object.keys(filters) as FacetKey[]).every(k=>!filters[k].length||filters[k].includes(p[k]||missingFacet));
}
