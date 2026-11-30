import { WeightTitle } from "@/components/automation/ui";
import { categories, type EventIndexRow } from "@/lib/project-milestones";
import { motion, useReducedMotion } from "framer-motion";

type Props = {
  year:string;
  view:"Timeline"|"Table"; changeView:(view:"Timeline"|"Table")=>void;
  records:EventIndexRow[]; ready:boolean;
};
export default function ArchiveHeader({year,records,ready,view,changeView}:Props) {
  const reduced=useReducedMotion();
  const names=[...new Set([...categories,...records.map(r=>r.category).filter(Boolean)])];
  const projects=new Set(records.map(r=>r.project.trim().toLowerCase()).filter(Boolean)).size;
  return <>
    <div className="ev-toolbar workspace-fixed-header">
      <motion.nav layoutScroll className="mi-tabs" aria-label="Archive view">{(["Timeline","Table"] as const).map(v=><button type="button" key={v} aria-current={view===v?"page":undefined} onClick={()=>changeView(v)}>{v}{view===v&&<motion.span aria-hidden="true" className="mi-tab-indicator" layoutId="event-view-active" initial={false} transition={reduced?{duration:0}:{type:"spring",stiffness:430,damping:42}}/>}</button>)}</motion.nav>
    </div>
    {view==="Timeline" && <header className="ev-header"><div className="showcase-heading ev-overview"><div className="tr-year">{records.length>0&&year&&<WeightTitle key={year} lines={[year]}/>}</div>
    <section className="ev-glass showcase-summary" aria-label="Archive statistics">
      <div className="ev-glass-title">Overview</div>
      <div className="collection-metrics">
      {([["Projects",projects],["Events",records.length]] as const).map(([label,count])=>
        <div key={label}><b>{ready?count:"—"}</b><span>{label}</span></div>)}
      </div><div className="ms-breakdown">{names.map(name=>{
        const n=records.filter(r=>r.category===name).length;
        return <div key={name} data-category={name}><span>{name}</span><b>{ready?n:"—"}</b><i aria-hidden="true"><i style={{width:(records.length?100*n/records.length:0)+"%"}}/></i></div>;
      })}</div>
    </section></div></header>}
  </>;
}
