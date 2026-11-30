import {useState} from "react";
import {periodLabel,scoreText,type ReviewType} from "@/lib/odm-reviews";
import type {Entry,TrendPoint} from "./page";
import s from "./reviews.module.css";

export default function PerformanceCard({row,name,type,history}:{row:Entry;name:string;type:ReviewType;history:TrendPoint[]}){
  const points=history.filter(p=>p.supplierId===row.supplierId&&p.group===row.productGroup&&p.period<=row.period).sort((a,b)=>a.period.localeCompare(b.period));
  const [hovered,setHovered]=useState("");
  const active=points.find(p=>p.period===hovered)??points.at(-1);
  const peers=points.at(-1)?.peers;
  const first=points[0],last=points.at(-1);
  const low=Math.max(0,Math.floor(Math.min(...points.map(p=>p.total))/10)*10-5),high=Math.min(100,Math.ceil(Math.max(...points.map(p=>p.total))/10)*10+5);
  const xy=points.map(p=>({x:points.length===1?160:12+296*(Date.parse(p.period)-Date.parse(first.period))/(Date.parse(last!.period)-Date.parse(first.period)),y:66-(p.total-low)/(high-low)*52}));
  return <section className={s.scorecard} aria-label="Supplier performance scorecard">
    <div className={s.scoreHero}><small>{row.productGroup?"Published":"Project"} {type} scorecard</small><h2>{name}</h2><p>{[row.productGroup,periodLabel(type,row.period)].filter(Boolean).join(" · ")}</p>
      <div className={s.scoreValue}>{scoreText(row.total)}<span>/ 100</span></div><p>{row.rank!==null?`Rank #${row.rank}${peers?" of "+peers:""}`:"Not ranked"}</p></div>
    <div className={s.trend}><h3>Score &amp; rank trend</h3>{points.length>0?<>
      <svg viewBox="0 0 320 80" role="img" aria-label={points.map(p=>periodLabel(type,p.period)+": "+scoreText(p.total)+", rank "+p.rank).join("; ")}>
      {[16,40,64].map(y=><path key={y} d={`M12 ${y}H308`} stroke="#e3eaf2" strokeDasharray="3 4"/>)}<polyline fill="none" stroke="#4679b6" strokeWidth="2.2" points={xy.map(p=>p.x+","+p.y).join(" ")}/>
      {xy.map(({x,y},i)=><g key={points[i].period} tabIndex={0} aria-label={periodLabel(type,points[i].period)+", score "+points[i].total+", rank "+points[i].rank} onMouseEnter={()=>setHovered(points[i].period)} onMouseLeave={()=>setHovered("")} onFocus={()=>setHovered(points[i].period)} onBlur={()=>setHovered("")}><circle cx={x} cy={y} r={9} fill="transparent"/><circle cx={x} cy={y} r={active===points[i]?4.6:3.2} fill="#426da3"/></g>)}</svg>
      {active&&<p>{periodLabel(type,active.period)} · {scoreText(active.total)} · #{active.rank} of {active.peers}</p>}
      <div className={s.chartLabels}><span>{periodLabel(type,first.period)} · {scoreText(first.total)}</span>{points.length>1&&last&&<span>{periodLabel(type,last.period)} · {scoreText(last.total)}</span>}</div></>:<p>No published trend for this project review.</p>}</div>
    <div className={s.breakdown}><h3>{type==="QBR"?"Score by dimension":"Assessment detail"}</h3>
      {type==="QBR"&&row.dimensions.length>0?<div className={s.dimensions}>{row.dimensions.map(d=><div key={d.id}><span>{d.name} <small>{Math.round(d.weight*100)}%</small></span><b>{scoreText(d.score)}</b></div>)}</div>:!row.productGroup?<p>PD {scoreText(row.pd)} · SW {scoreText(row.sw)}</p>:<p>Only the published total is available for this period.</p>}</div>
  </section>;
}
