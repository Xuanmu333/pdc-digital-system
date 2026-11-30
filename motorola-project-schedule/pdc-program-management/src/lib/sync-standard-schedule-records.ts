import { findStandard, timelineDomain } from './project-schedule';
import { productCategory } from './schedule-product-category';
import { STANDARD_CATEGORIES, type StandardCatalog, type StandardField } from './standard-milestone-library';
import { decodeSchedule, object, type DatabaseData, type DatabaseRow } from './unified-database-model';

export class StandardSyncConflict extends Error {}

// Called on the store's private transaction copy, before any Sheets writes.
export function syncStandardScheduleRecords(data: DatabaseData, catalog: StandardCatalog, previous: StandardCatalog,
  families: Record<string,{productFamily:string;productCategory?:"IoT"|"Phone"|null}>) {
  const byId=new Map(STANDARD_CATEGORIES.flatMap(category=>catalog[category].map(field=>[field.id,{category,field}] as const)));
  for(const schedule of data.schedules){
    const removed=new Set<DatabaseRow>();
    const project=data.projects.find(p=>p.project_id===schedule.project_id)?.project_name;
    const label=String(project||schedule.schedule_name), settings=object(schedule.settings_json);
    const meta=families[String(project)];
    const category=meta?.productCategory??productCategory(meta?.productFamily||'')??settings.productCategory;
    const redirects=new Map<string,DatabaseRow>();
    let changed=false;
    const set=(row:DatabaseRow,key:string,value:DatabaseRow[string])=>{if(row[key]!==value){row[key]=value;changed=true;}};
    const nodes=data.milestones.filter(m=>m.schedule_id===schedule.schedule_id);
    for(const lane of data.timelines.filter(l=>l.schedule_id===schedule.schedule_id)){
      const domain=timelineDomain({...object(lane.style_json),id:String(lane.timeline_id),name:String(lane.name),isMain:lane.is_main===true,scheduleDomain:lane.domain,milestones:[]});
      if(!domain)continue;
      const group=domain==='SW'?(category==='IoT'?'SW IoT':category==='Phone'?'SW Phone':null):domain;
      const rows=nodes.filter(m=>m.timeline_id===lane.timeline_id).sort((a,b)=>Number(a.sort_order)-Number(b.sort_order));
      const seen=new Map<string,DatabaseRow>();
      for(const row of rows){
        if(row.excluded===true && !row.standard_field_id)continue;
        // Never bind a template's free text by name; only follow its explicit library links.
        const field:StandardField|undefined=row.standard_field_id?byId.get(String(row.standard_field_id))?.field:
          group && schedule.record_type==='project'?findStandard(catalog,group,String(row.name)):undefined;
        if(!field)continue;
        set(row,'standard_field_id',field.id);set(row,'name',field.name);
        const prior=seen.get(field.id);
        if(prior){
          const conflict=(what:string)=>{throw new StandardSyncConflict(`${label} / ${lane.name} / ${field.name}: conflicting ${what}; nothing saved.`);};
          for(const [key,title] of [['por_date','POR dates'],['cwv_date','CWV dates'],['note','notes']]){
            if(row[key] && prior[key] && row[key]!==prior[key])conflict(title);
            if(!prior[key] && row[key])set(prior,key,row[key]);
          }
          const style=object(prior.style_json);
          for(const [key,value] of Object.entries(object(row.style_json))){
            if(key==='standardOriginalVisible'){style[key]=style[key]===true||value===true;continue;}
            if(key in style && JSON.stringify(value)!==JSON.stringify(style[key]))conflict(key);
            style[key]=value;
          }
          set(prior,'style_json',JSON.stringify(style));
          if(row.excluded!==true)set(prior,'excluded',row.excluded);
          if(row.visible!==false)set(prior,'visible',row.visible);
          redirects.set(String(row.milestone_id),prior);removed.add(row);changed=true;
        }else seen.set(field.id,row);
      }
      for(const [id,row] of seen){
        const style=object(row.style_json);
        if(byId.get(id)?.field.retired || row.excluded===true){
          if(row.hidden!==true){style.standardOriginalVisible=row.visible!==false;set(row,'style_json',JSON.stringify(style));}
          set(row,'hidden',true);set(row,'visible',false);
        }else if(row.hidden===true){
          set(row,'visible',style.standardOriginalVisible!==false);delete style.standardOriginalVisible;
          set(row,'style_json',JSON.stringify(style));set(row,'hidden',false);
        }
      }
      if(group && catalog[group].map(f=>f.id).join('|')!==previous[group].map(f=>f.id).join('|')){
        const order=new Map(catalog[group].map((f,i)=>[f.id,i]));
        rows.filter(r=>!removed.has(r)).sort((a,b)=>(order.get(String(a.standard_field_id))??Infinity)-(order.get(String(b.standard_field_id))??Infinity))
          .forEach((r,i)=>set(r,'sort_order',i));
      }
    }
    if(redirects.size){
      data.milestones=data.milestones.filter(r=>!removed.has(r));
      const edges=new Map<string,DatabaseRow>();
      const movedPairs=new Set(data.dependencies.filter(e=>e.schedule_id===schedule.schedule_id && (redirects.has(String(e.source_id)) || redirects.has(String(e.target_id))))
        .map(e=>JSON.stringify([e.kind,redirects.get(String(e.source_id))?.milestone_id??e.source_id,redirects.get(String(e.target_id))?.milestone_id??e.target_id])));
      data.dependencies=data.dependencies.filter(edge=>{
        if(edge.schedule_id!==schedule.schedule_id)return true;
        const moved=['source','target'].some(end=>redirects.has(String(edge[end+'_id'])));
        for(const end of ['source','target']){
          const to=redirects.get(String(edge[end+'_id']));
          if(to){edge[end+'_id']=to.milestone_id;edge[end+'_type']=to.identity_type;}
        }
        if(moved && edge.source_id===edge.target_id){
          if(edge.kind!=='visual' && Number(edge.offset_days)!==0)throw new StandardSyncConflict(`${label}: merged field has a nonzero self-dependency; nothing saved.`);
          return false;
        }
        const key=JSON.stringify([edge.kind,edge.source_id,edge.target_id]),prior=edges.get(key);
        if(!movedPairs.has(key))return true;
        if(prior){
          if(prior.offset_days!==edge.offset_days||prior.style_json!==edge.style_json)throw new StandardSyncConflict(`${label}: conflicting links after merging standard fields; nothing saved.`);
          return false;
        }
        edges.set(key,edge);return true;
      });
      try{decodeSchedule(data,schedule);}catch{throw new StandardSyncConflict(`${label}: merging standard fields would make the schedule invalid; nothing saved.`);}
    }
    if(changed){schedule.revision=Number(schedule.revision)+1;schedule.updated_at=new Date().toISOString();}
  }
}
