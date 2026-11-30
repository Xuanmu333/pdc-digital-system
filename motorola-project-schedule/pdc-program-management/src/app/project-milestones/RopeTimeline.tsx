import { useLayoutEffect, useRef } from "react";
import { FlagPennant, Stack, SlidersHorizontal } from "@phosphor-icons/react";
import { categories, type SavedMilestone } from "@/lib/project-milestones";
import { attachRope } from "./rope";
import { milestoneDate } from "./dates";
import { parseCalendarDate } from "@/lib/apple-calendar";

export default function RopeTimeline({rows,onEdit,editing}:{rows:SavedMilestone[];onEdit?:(row:SavedMilestone,trigger:HTMLButtonElement)=>void;editing:boolean}) {
  const root = useRef<HTMLDivElement>(null);
  const opened = useRef(false);
  useLayoutEffect(() => attachRope(root.current!, !opened.current, () => { opened.current = true; }), [rows]);
  const groups = new Map<string, SavedMilestone[]>();
  for (const row of rows) {
    const month = parseCalendarDate(row.date) !== null ? row.date.slice(0,7) : "";
    if (!groups.has(month)) groups.set(month, []);
    groups.get(month)!.push(row);
  }
  let index = 0;
  return <div className="ms-timeline" ref={root}>
    <svg className="ms-cord" aria-hidden="true">
      <defs><path id="ms-rope-shape"/></defs>
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        <use href="#ms-rope-shape" stroke="#5579a8" strokeWidth="4.6"/>
        <use href="#ms-rope-shape" stroke="#d3e5fc" strokeWidth="2.5"/>
        <use href="#ms-rope-shape" stroke="#749bc9" strokeWidth="2.8" strokeDasharray="1 4.8"/>
        <use className="ms-cord-grip" href="#ms-rope-shape" stroke="transparent" strokeWidth="32"/>
      </g>
    </svg>
    <i className="ms-cord-pin" aria-hidden="true"/>
    {Array.from(groups, ([month, events])=><section className="ms-month" key={month}>
      <h2>{month ? milestoneDate(events[0].date, true) : "Undated"}</h2>
      <ol className="ms-route">{events.map((row,i)=>{
        const Icon = row.category===categories[0] ? Stack : row.category===categories[1] ? SlidersHorizontal : FlagPennant;
        return <li key={row.id||i} className={index++%2===0?"ms-left":"ms-right"}>
          <article onPointerMove={e=>{
            if(e.pointerType!=="mouse") return;
            const card=e.currentTarget, box=card.getBoundingClientRect();
            card.style.setProperty("--light-x", (e.clientX-box.left)+"px");
            card.style.setProperty("--light-y", (e.clientY-box.top)+"px");
          }}>
            <header><time dateTime={month?row.date:undefined}>{milestoneDate(row.date)}</time>
              <span className="ms-category" data-category={row.category}><Icon size={14} aria-hidden="true"/><span>{row.category}</span></span></header>
            <h3>{row.project}</h3>
            <dl><div><dt>Issue</dt><dd>{row.issue||"—"}</dd></div>
              <div><dt>Optimization Opportunity</dt><dd>{row.solution||"—"}</dd></div></dl>
            <footer><span>TPM <b>{row.tpm||"—"}</b></span><span>Owner <b>{row.owner||"—"}</b></span>
              {onEdit && row.id && <button type="button" className="ms-card-edit" disabled={editing} aria-label={`Edit event: ${row.project}, ${milestoneDate(row.date)}`} onClick={e=>onEdit(row,e.currentTarget)}>Edit</button>}
            </footer>
          </article>
        </li>;
      })}</ol>
    </section>)}
  </div>;
}
