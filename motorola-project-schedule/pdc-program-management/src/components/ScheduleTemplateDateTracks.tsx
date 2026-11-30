import { dateOffset, milestoneGap, signedGap, sameId, type Id, type Milestone, type Plan, type Timeline } from "@/lib/schedule-generator-model";

export const TEMPLATE_TRACKS = [
  { name: "POR", field: "date", offset: 54 },
  { name: "CWV", field: "cwvDate", offset: 158 },
] as const;

export default function ScheduleTemplateDateTracks({ lane, main, top, labelX, x, selected, inspect, links, holidays, showOffsetDays, beginPor, editKey, readOnlyHints }: {
  lane: Timeline; main: boolean; top: number; labelX: number; x: (date: string) => number; selected: Id | null;
  inspect: (id: Id, anchor: SVGElement, choices: Id[]) => void; links: Plan["generator"]["timelineLinks"];
  holidays: Plan["holidays"]; showOffsetDays: boolean;
  beginPor?: (event: React.PointerEvent<SVGGElement>, id: Id, linkOnly?: boolean) => void;
  editKey?: (event: React.KeyboardEvent<SVGGElement>, id: Id, por: string | null, choices: Id[]) => void;
  readOnlyHints?: {activeKey?:string; id:string; show:(anchor:SVGElement,key:string,ids:Id[])=>void; leave:()=>void; close:()=>void};
}) {
  return TEMPLATE_TRACKS.map(({ name, field, offset }) => {
    const groups = new Map<string, Milestone[]>();
    for (const point of lane.milestones) {
      const date = point[field];
      if (!date || point.visible === false) continue;
      if (!groups.has(date)) groups.set(date, []);
      groups.get(date)!.push(point);
    }
    const dates = [...groups.keys()].sort(), y = top + offset;
    const labelEnds = [-Infinity, -Infinity, -Infinity];
    return <g key={name} data-date-track={name} aria-label={`${lane.name} · ${name}`}>
      <text x={labelX} y={y} dominantBaseline="central" textAnchor="end" fontSize={10} fontWeight={600} fill="#64748b">{name}</text>
      {dates.slice(1).map((date, index) => {
        const previous = dates[index], prior = groups.get(previous)!, points = groups.get(date)!;
        const link = links?.find(link => prior.some(p => sameId(p.id, link.source)) && points.some(p => sameId(p.id, link.target))
          || prior.some(p => sameId(p.id, link.target)) && points.some(p => sameId(p.id, link.source)));
        if (link?.hidden) return null;
        const x1 = x(previous), x2 = x(date);
        return <g key={date} pointerEvents="none">
          <line data-track-link="" x1={x1} x2={x2} y1={y} y2={y} stroke={link?.color || "#c5cbd3"} strokeDasharray={link?.lineType === "dashed" ? "7 4" : link?.lineType === "dotted" ? "1 4" : undefined} />
          {showOffsetDays && x2 - x1 >= 32 && <text x={(x1 + x2) / 2} y={y - 7} textAnchor="middle" fontSize={10} fill="#7b808c">{dateOffset(previous,date,holidays)}d</text>}
        </g>;
      })}
      {dates.map(date => {
        const points = groups.get(date)!, ids = points.map(p => p.id), active = points.find(p => selected !== null && sameId(p.id, selected));
        const point = active ?? points[0], px = x(date);
        const hintKey = `point:${name}:${point.id}`;
        const names = points.map(p => p.name).join("/"), label = names.length > 28 ? names.slice(0, 26) + "…" : names;
        const half = Math.max(24, label.length * 3), level = labelEnds.findIndex(end => end + 6 < px - half);
        const row = level < 0 ? labelEnds.indexOf(Math.min(...labelEnds)) : level;
        labelEnds[row] = px + half;
        const gaps = points.map(milestoneGap);
        const gap = name === "CWV" && gaps.every(value => value === gaps[0]) ? gaps[0] : null;
        const color = name === "CWV" && gaps.every(value => value !== null && value <= 0) ? "#238636"
          : gap !== null && gap > 0 ? "#b34d51" : point.color || (name === "POR" ? "#68707e" : "#537da3");
        return <g key={date}>
          <g data-point-id={point.id} data-track-date={date} className="sg-node" role={readOnlyHints ? "img" : "button"} tabIndex={0}
            aria-label={`${lane.name}, ${name}: ${names}, ${date}`}
            aria-describedby={readOnlyHints?.activeKey===hintKey ? readOnlyHints.id : undefined}
            onPointerEnter={event=>{if(event.pointerType!=="touch")readOnlyHints?.show(event.currentTarget,hintKey,ids);}} onPointerLeave={readOnlyHints?.leave}
            onFocus={event=>readOnlyHints?.show(event.currentTarget,hintKey,ids)} onBlur={readOnlyHints?.close}
            onPointerDown={name === "POR" && beginPor ? event => beginPor(event, point.id) : undefined}
            onClick={event => { event.stopPropagation(); if(!readOnlyHints)inspect(point.id, event.currentTarget, ids); }}
            onKeyDown={event => { if(readOnlyHints){if(event.key==="Escape")readOnlyHints.close();return;} if (editKey) { editKey(event,point.id,name==="POR"?date:null,ids); return; } if (event.key === "Enter" || event.key === " ") { event.preventDefault(); inspect(point.id, event.currentTarget, ids); } }}>
            <circle cx={px} cy={y} r={12} fill="transparent" />
            {active && <circle cx={px} cy={y} r={10} fill="none" stroke="#4285cb" />}
            {main ? <path d={`M${px},${y - 6} l6,6 -6,6 -6,-6 Z`} fill={color} /> : <circle cx={px} cy={y} r={5} fill={color} />}
            <text x={px} y={y - 14 - row * 14} className="sg-point-name" fill="#24252b" textAnchor="middle">{label}</text>
            <text x={px} y={y + 17 + row * 12} className="sg-date" textAnchor="middle">{Number(date.slice(5, 7))}/{Number(date.slice(8, 10))}{!!gap && <tspan fill={color}> ({signedGap(gap)})</tspan>}</text>
            {active && beginPor && name === "POR" && <g className="sg-connect-handle" aria-label={`Connect from ${point.name}`} onPointerDown={event => beginPor(event, point.id, true)}>
              <circle cx={px + 19} cy={y} r={7} fill="white" stroke="#a2a6b0" /><path d={`M${px + 16},${y} h6 M${px + 19},${y - 3} v6`} stroke="#6b7280" />
            </g>}
          </g>
        </g>;
      })}
    </g>;
  });
}
