"use client";
import {useState} from "react";
import {matchesProject,missingFacet,projectFacets,type FilterProject,type FacetKey} from "@/lib/project-filter";

export function useProjectFilter(projects:FilterProject[],onChange?:()=>void){
  const [query,search]=useState(""),[filters,setFilters]=useState<Record<FacetKey,string[]>>({designTeam:[],productFamily:[],launchYear:[]});
  const [excluded,setExcluded]=useState<string[]>([]);
  const candidates=projects.filter(p=>matchesProject(p,query,filters)), isSelected=(id:string)=>!excluded.includes(id);
  const visible=candidates.filter(p=>isSelected(p.id)),allVisibleSelected=!!candidates.length&&visible.length===candidates.length;
  const toggleMany=(ids:string[],remove:boolean)=>{onChange?.();const changed=new Set(ids);setExcluded(old=>remove?[...new Set([...old,...ids])]:old.filter(id=>!changed.has(id)));};
  const facets=(Object.keys(projectFacets) as FacetKey[]).map(k=>({
    label:projectFacets[k],values:filters[k],change:(v:string[])=>{onChange?.();setFilters(old=>({...old,[k]:v}));},
    options:[...new Set(projects.map(p=>p[k]||missingFacet))].sort().map(value=>({value,label:value===missingFacet?"Uncategorized":value})),
  }));
  return {visible,reset(){search("");setFilters({designTeam:[],productFamily:[],launchYear:[]});setExcluded([]);},
    sidebar:{query,setQuery:(v:string)=>{onChange?.();search(v);},facets,candidates,count:visible.length,allVisibleSelected,isSelected,
      toggle:(id:string)=>toggleMany([id],isSelected(id)),toggleFiltered:()=>toggleMany(candidates.map(p=>p.id),allVisibleSelected)}};
}
