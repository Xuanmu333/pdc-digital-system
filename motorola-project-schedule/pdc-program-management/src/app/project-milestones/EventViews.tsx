import {useCallback,useEffect,useRef,useState} from "react";
import ApplePopover from "@/components/ApplePopover";
import TimeRuler from "./TimeRuler";
import {eventPageSize,type EventIndexRow,type SavedMilestone} from "@/lib/project-milestones";
import {milestoneDate} from "./dates";

function ReportLinks({value}:{value:string}){
  const links=(value.match(/https?:\/\/[^\s<>"\u3000]+/gi)??[]).filter(href=>URL.canParse(href));
  return links.length?<>{links.map((href,i)=><a className="ev-report-link" key={i} href={href} target="_blank" rel="noopener noreferrer">Link{links.length>1?` ${i+1}`:""}</a>)}</>:<>{value||"—"}</>;
}
type Props={onYear:(year:string)=>void;rows:SavedMilestone[];table:boolean;editing:boolean;onEdit?:(row:SavedMilestone,trigger:HTMLElement)=>void};
export default function EventViews({rows:index,revision,onRefresh,...props}:Omit<Props,"rows">&{rows:EventIndexRow[];revision:number;onRefresh:()=>void}){
  const [requested,setPage]=useState(1),pages=Math.ceil(index.length/eventPageSize),page=Math.min(requested,pages);
  const [startAtEnd,setStartAtEnd]=useState(false);
  const changePage=useCallback((dir:number)=>{setStartAtEnd(dir<0);setPage(1+((page-1+dir+pages)%pages));},[page,pages]);
  const slice=index.slice((page-1)*eventPageSize,page*eventPageSize),positions=slice.map(r=>r.row).join(",");
  const expected=JSON.stringify(slice.map(r=>[r.id,r.project,r.date,r.category])),key=revision+":"+positions+":"+expected;
  const [data,setData]=useState<{key:string;records:SavedMilestone[]|null}|null>(null);
  useEffect(()=>{
    const ac=new AbortController();
    fetch("/api/project-milestones?rows="+positions,{cache:"no-store",signal:ac.signal}).then(async res=>{
      if(!res.ok)throw new Error();const {records}=await res.json();
      if(!Array.isArray(records)||JSON.stringify(records.map(r=>r&&[r.id,r.project,r.date,r.category]))!==expected)throw new Error("Events changed");
      if(!ac.signal.aborted)setData({key,records});
    }).catch(()=>{if(!ac.signal.aborted)setData({key,records:null});});
    return ()=>ac.abort();
  },[expected,key,positions]);
  return <>
    {data?.key!==key?<p role="status">Loading events…</p>:data.records?<LoadedEvents {...props} rows={data.records} startAtEnd={startAtEnd} nextArchivePage={pages>1?changePage:undefined}/>:<p role="alert">Unable to load these events. <button onClick={onRefresh}>Retry</button></p>}
    {props.table&&pages>1&&<nav aria-label="Event pages" className="flex shrink-0 items-center justify-center gap-4 border-t border-slate-100 py-2 text-xs text-slate-600"><button disabled={page===1} onClick={()=>changePage(-1)}>Previous</button><span>{page} / {pages}</span><button disabled={page===pages} onClick={()=>changePage(1)}>Next</button></nav>}
  </>;
}
function LoadedEvents({rows,table,onEdit,editing,onYear,startAtEnd,nextArchivePage}:Props & {startAtEnd:boolean;nextArchivePage?:(dir:number)=>void}){
  const anchor=useRef<HTMLSpanElement>(null);
  const [menu,setMenu]=useState<{row:SavedMilestone;trigger:HTMLTableRowElement;x:number;y:number}|null>(null);
  const close=()=>{menu?.trigger.focus({preventScroll:true});setMenu(null)};
  if(!table)return <TimeRuler rows={rows} onYear={onYear} startAtEnd={startAtEnd} nextArchivePage={nextArchivePage}/>;
  return <><div className="ev-table-scroll" tabIndex={0} role="region" aria-label="Events table"><table aria-label="Key Project Events">
    <thead><tr>{["Date","Project","Category","Issue","Optimization Opportunity","TPM","Owner","Impact","Remarks","Report"].map(s=><th scope="col" key={s}>{s}</th>)}</tr></thead>
    <tbody>{rows.map((r,i)=>{const editable=!!(onEdit&&r.id&&!editing);return <tr key={r.id||i} tabIndex={editable?0:undefined} aria-haspopup={editable?"menu":undefined}
      onContextMenu={e=>{if(!editable)return;e.preventDefault();setMenu({row:r,trigger:e.currentTarget,x:e.clientX,y:e.clientY})}}
      onKeyDown={e=>{if(!editable||!(e.key==="ContextMenu"||(e.key==="F10"&&e.shiftKey)))return;e.preventDefault();const rect=e.currentTarget.getBoundingClientRect();setMenu({row:r,trigger:e.currentTarget,x:rect.left+24,y:rect.top+12})}}>
      <td>{milestoneDate(r.date)}</td><th scope="row">{r.project}</th><td><span className="ms-category" data-category={r.category}>{r.category||"—"}</span></td>
      {[r.issue,r.solution,r.tpm,r.owner,r.impact,r.remarks].map((v,j)=><td key={j}>{v||"—"}</td>)}<td><ReportLinks value={r.report}/></td></tr>})}</tbody>
  </table></div>
  {menu&&onEdit&&!editing&&<><span ref={anchor} style={{position:"fixed",left:menu.x,top:menu.y,pointerEvents:"none"}}/>
    <ApplePopover key={menu.row.id+":"+menu.x+":"+menu.y} open anchorRef={anchor} role="menu" ariaLabel="Event actions" onClose={close} width={124} estimatedHeight={48}>
      <button type="button" role="menuitem" className="apple-option" onClick={()=>{setMenu(null);onEdit(menu.row,menu.trigger)}}>Edit</button>
    </ApplePopover></>}
  </>;
}
