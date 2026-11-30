import { stageLabel, weekKey, type FtyWeek, type MetricKind } from "@/lib/fty";

const series = [
  { key: "target", label: "Target", color: "#4269A5", dashed: true },
  { key: "cwv", label: "CWV", color: "#204A85", dashed: false },
  { key: "tcTarget", label: "TC Target", color: "#39958A", dashed: true },
  { key: "tcCwv", label: "TC CWV", color: "#126F65", dashed: false },
] as const;

export default function StageWeekTrend({ kind, rows }: { kind: MetricKind; rows: FtyWeek[] }) {
  if (!rows.length) return null;
  const lines = kind === "titc" ? series : series.slice(0, 2);
  const width = Math.max(580, rows.length * 84), height = 180;
  const x = (i: number) => (i + 0.5) * width / rows.length;
  const y = (value: number) => 12 + (1 - value) * 128;
  return <figure aria-label="Stage and week trend" className="m-4 rounded-2xl border border-slate-200/80 px-4 py-3">
    <div className="mb-2 flex flex-wrap items-center justify-between gap-3"><figcaption className="text-sm font-semibold">Stage / week trend</figcaption><div className="flex flex-wrap gap-4">{lines.map(s => <span key={s.key} className="inline-flex items-center gap-1.5 text-xs text-slate-600"><i aria-hidden className="w-5 border-t-2" style={{borderColor:s.color,borderTopStyle:s.dashed?"dashed":"solid"}}/>{kind === "titc" && !s.key.startsWith("tc") ? "TI " : ""}{s.label}</span>)}</div></div>
    <div className="flex text-[10px] text-slate-500"><div aria-hidden className="relative w-9 shrink-0">{[1,.75,.5,.25,0].map(v=><span key={v} className="absolute right-1 -translate-y-1/2" style={{top:y(v)}}>{100*v}%</span>)}</div>
      <div className="min-w-0 flex-1 overflow-x-auto"><svg role="img" aria-label="Percentage by stage and week; exact values are in the table below" className="block w-full" height={height} style={{minWidth:width}}>
        <svg width="100%" height="152" viewBox={`0 0 ${width} 152`} preserveAspectRatio="none">
          {[1,.75,.5,.25,0].map(v=><line key={v} x1="0" x2={width} y1={y(v)} y2={y(v)} stroke="#E8EDF3"/>)}
          {lines.map(s=>{let path="",connected=false;const dots=rows.map((r,i)=>{
            const v=r[s.key];if(v==null||!Number.isFinite(v)||v<0||v>1){connected=false;return null;}
            path+=(connected?"L":"M")+x(i)+" "+y(v)+" ";connected=true;
            return <circle key={weekKey(r)} cx={x(i)} cy={y(v)} r={s.dashed?3.4:2.1} fill={s.dashed?"white":s.color} stroke={s.color}/>;
          });return <g key={s.key} data-series={s.key}><path d={path} fill="none" stroke={s.color} strokeWidth="2" strokeDasharray={s.dashed?"5 4":undefined} vectorEffect="non-scaling-stroke"/>{dots}</g>;})}
        </svg>
        {rows.map((r,i)=><text key={weekKey(r)} x={`${(i+.5)*100/rows.length}%`} y="163" textAnchor="middle" fill="currentColor">{stageLabel(r.stage)}{r.week ? "+"+r.week+"W" : ""}</text>)}
      </svg></div>
    </div>
  </figure>;
}
