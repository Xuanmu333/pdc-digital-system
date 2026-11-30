import type { ReactNode } from "react";
import "./ScheduleGenerator.css";
import StageWeekTrend from "./StageWeekTrend";
import GapBadge from "./GapBadge";
import { ALT_VERDICTS, altCaseRows, altRowLabel, altStageColumns, columnPassRate, resultKey, type AltData } from "@/lib/alt-dvt";
import { gap, stageLabel, type FtyWeek, type MetricKind } from "@/lib/fty";
import { FUNCTIONS, dartCwvTone, rateKey, type DartData } from "@/lib/edart";

export type ReportQuality = {alt:AltData; fty:{rows:FtyWeek[]}; titc:{rows:FtyWeek[]}; dart:DartData};
export const weeklyHeading = {fontSize:"14pt", lineHeight:1.25, letterSpacing:"-0.45px", fontWeight:700, margin:"18px 0 10px",color:"#152b40"};
const muted = {fontSize:"8.75pt",color:"#596980"};
const cell = {padding:"7px 8px",borderBottom:"1px solid #e1e7ec",verticalAlign:"top",textAlign:"left",fontVariantNumeric:"tabular-nums"} as const;
const pct = (v:number|null|undefined) => v==null?"—":Number((v*100).toFixed(8))+"%";
function Table({headers,rows,firstColumnWidth}:{headers:string[];rows:ReactNode[][];firstColumnWidth?:string}) {
  return <table style={{width:"100%",borderCollapse:"collapse",fontSize:"8pt",marginBottom:12}}><thead><tr>{headers.map((h,i)=><th key={i} style={{...cell,width:i===0?firstColumnWidth:undefined,backgroundColor:"#eaf0f4",color:"#29445a"}}>{h}</th>)}</tr></thead>
    <tbody>{rows.map((row,i)=><tr key={i} style={{backgroundColor:i%2?"#f7f9fa":"#ffffff"}}>{row.map((v,j)=><td key={j} style={cell}>{v}</td>)}</tr>)}</tbody></table>;
}
function MetricSection({kind,rows}:{kind:MetricKind;rows:FtyWeek[]}) {
  const titc=kind==="titc",title=titc?"TITC":"FTY/FPY";
  const values=(target:number|null,cwv:number|null)=>{const g=gap({target,cwv});return [pct(target),pct(cwv),<GapBadge key="gap" tone={g===null||g===0?null:g<0?"green":"red"}>{g!==null&&g>0?"+":""}{pct(g)}</GapBadge>];};
  return <section><h3 style={weeklyHeading}>{title}</h3>{rows.length?<>
    <div className="[&_figcaption]:text-[9.5pt] [&_.text-xs]:text-[8pt] [&_figure>div.flex]:text-[6.5pt]" data-weekly-chart={kind} aria-label={title+" stage / week trend"}><StageWeekTrend kind={kind} rows={rows}/></div>
    <Table headers={["Stage / week",...(titc?["TI Target","TI CWV","TI Gap","TC Target","TC CWV","TC Gap"]:["Target","CWV","Gap"])]}
      rows={rows.map(r=>[stageLabel(r.stage)+(r.week?"+"+r.week+"W":""),...values(r.target,r.cwv),...(titc?values(r.tcTarget??null,r.tcCwv??null):[])])}/>
    </>:<p style={muted}>No stage weeks for this project.</p>}</section>;
}

function DartTable({dart}:{dart:DartData}) {
  const stages=dart.stages.filter(s=>dart.weeks[s]>0);
  const weeks=stages.flatMap(stage=>Array.from({length:dart.weeks[stage]},(_,i)=>({stage,week:i+1})));
  if(!weeks.length)return <p style={muted}>No stage weeks for this project.</p>;
  const dartCell={...cell,padding:"5px 3px",textAlign:"center" as const};
  const mergedHeader={...cell,verticalAlign:"middle",backgroundColor:"#eff3f8"} as const;
  return <div style={{maxWidth:"100%",overflowX:"auto"}}>
    <table aria-label="eDart/iDart by stage and week" style={{width:"100%",borderCollapse:"collapse",fontSize:"8pt"}}>
      <thead style={{backgroundColor:"#eff3f8"}}><tr>
        {["Function","Rate"].map(label=><th key={label} scope="col" rowSpan={2} style={mergedHeader}>{label}</th>)}
        {stages.map(s=><th key={s} scope="colgroup" colSpan={dart.weeks[s]} style={{...dartCell,borderLeft:"1px solid #d7dfe8"}}>{s}</th>)}
      </tr><tr>{weeks.map(({stage,week})=><th key={stage+":"+week} scope="col" style={dartCell}>WK{week}</th>)}</tr></thead>
      <tbody>{FUNCTIONS.flatMap(f=>(["target","cwv"] as const).map(k=><tr key={f+k}>
        {k==="target"&&<th scope="rowgroup" rowSpan={2} style={cell}>{f}</th>}
        <th scope="row" style={cell}>{k==="target"?"Target":"CWV"}</th>
        {weeks.map(({stage,week})=>{
          const r=dart.rates[rateKey(stage,week,f)];
          const tone=k==="cwv"?dartCwvTone(r):null;
          return <td key={stage+":"+week} style={dartCell}>{tone?<GapBadge tone={tone}>{pct(r.cwv)}</GapBadge>:pct(r?.[k])}</td>;
        })}
      </tr>))}</tbody>
    </table>
  </div>;
}

export function WeeklyQuality({quality:q}:{quality:Partial<ReportQuality>}) {
  const {alt,dart}=q;
  const items=alt?altCaseRows(alt).filter(t=>alt.selected.includes(t.id)):[];
  const cols=alt?altStageColumns(alt):[];
  return <>{alt&&<section><h3 style={weeklyHeading}>ALT/DVT Summary</h3>
    {!items.length?<p style={muted}>No tests selected for this project.</p>:
      <Table firstColumnWidth={cols.length>2?"32%":undefined} headers={["Testing item",...cols.map(c=>c.label)]} rows={[
        ...(cols.length?[["Pass rate",...cols.map(c=>{const {passed,total}=columnPassRate(items,alt.results,c.stage,c.rank);return total?(Number((100*passed/total).toFixed(1))+"% ("+passed+"/"+total+")"):"—";})]]:[]),
        ...items.map(t=>[altRowLabel(t),...cols.map(c=>{
          const value=alt.results[resultKey(t.id,c.stage,c.rank)]??"—";
          const verdict=String(value).trim().toLowerCase();
          if (!ALT_VERDICTS.some(v=>v.toLowerCase()===verdict)) return value;
          return <strong key={c.label} style={{fontWeight:700,color:verdict==="pass"?"#186542":verdict==="fail"?"#a22c35":undefined}}>{value}</strong>;
        })])]}/>}</section>}
    {q.fty&&<MetricSection kind="fty" rows={q.fty.rows}/>}{q.titc&&<MetricSection kind="titc" rows={q.titc.rows}/>}
    {dart&&<section><h3 style={weeklyHeading}>eDart/iDart</h3><DartTable dart={dart}/></section>}</>;
}
