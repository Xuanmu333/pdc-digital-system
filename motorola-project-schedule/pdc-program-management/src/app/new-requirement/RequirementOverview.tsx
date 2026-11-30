import {CalendarDots,ChartDonut,UsersThree} from "@phosphor-icons/react";
import type {CSSProperties} from "react";
import type {requirementMetrics} from "@/lib/new-requirement";
import "./overview.css";

const monthNames=["Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec","Jan","Feb","Mar"];
const statusInk:Record<string,string>={Pending:"#be9256",Ongoing:"#598bd0",Landing:"#559a84",Cancel:"#657389"};

export type OverviewData={metrics:ReturnType<typeof requirementMetrics>;today:string;total:number};
export default function RequirementOverview({metrics:m,today,total}:OverviewData) {
  const peak=Math.max(1,...m.months), currentMonth=(Number(today.slice(5,7))+8)%12;
  const sources=m.byRequester.toSorted(([a,x],[b,y])=>Number(a==="Not recorded")-Number(b==="Not recorded") || y-x);
  const arcs=[];let offset=0;
  for(const [label,n] of m.byStatus){
    const share=total?100*n/total:0;
    arcs.push(<circle key={label} cx="50" cy="50" r="44" pathLength="100" stroke={statusInk[label]??"#788391"}
      style={{"--nr-share":share,"--nr-offset":-offset} as CSSProperties}/>);
    offset+=share;
  }
  return <section className="nr-overview" aria-label="Requirement overview">
    <header className="nr-overview-heading"><h2>Overview</h2><span>{today}</span></header>
    <div className="nr-charts">
      <section className="nr-panel nr-fiscal" aria-label="Fiscal year assessments">
        <h3><CalendarDots aria-hidden="true" size={18}/>Fiscal year assessments</h3>
        <p className="nr-period">Apr 1, {m.start.slice(0,4)} – Mar 31, {m.end.slice(0,4)}</p>
        <p className="nr-total">{m.fiscal} <span>assessments</span></p>
        <div className="nr-months" aria-label="Monthly assessments">
          {m.months.map((count,i)=><div key={i} className="nr-month" data-current={i===currentMonth} aria-label={`${monthNames[i]}: ${count}`}>
            <div className="nr-month-track"><b>{count}</b><i style={{"--nr-height":(count/peak*45)+"px","--nr-order":i} as CSSProperties}/></div>
            <span>{monthNames[i]}</span></div>)}
        </div>
      </section>
      <section className="nr-panel" aria-label="Status"><h3><ChartDonut aria-hidden="true" size={18}/>Status</h3><p className="nr-period">All requirements · current status</p>
        <div className="nr-status-body">
          <div className="nr-ring"><svg aria-hidden="true" viewBox="0 0 100 100" fill="none" strokeWidth="12">
            <g transform="rotate(180 50 50)">{arcs}</g>
          </svg><div><strong>{total}</strong><span>Total</span></div></div>
          <dl className="nr-legend">{m.byStatus.map(([label,n])=><div key={label}><dt><i aria-hidden="true" style={{background:statusInk[label]??"#788391"}}/>{label}</dt><dd>{n}</dd></div>)}</dl>
        </div>
      </section>
      <section className="nr-panel" aria-label="Requested by"><h3><UsersThree aria-hidden="true" size={18}/>Requested by</h3><p className="nr-period">Share of all requirements</p>
        <dl className="nr-sources">{sources.map(([label,n],i)=><div key={label} data-missing={label==="Not recorded"}><dt>{label}</dt>
          <dd><span className="nr-rail" aria-hidden="true"><i style={{"--nr-ratio":total?n/total:0,"--nr-order":i} as CSSProperties}/></span><strong>{n}</strong></dd>
        </div>)}</dl>
      </section>
    </div>
  </section>;
}
