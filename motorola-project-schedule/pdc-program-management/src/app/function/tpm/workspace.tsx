"use client";
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import {flushSync} from "react-dom";
import type {TpmWorkspace as Workspace,WorkPoint} from "@/lib/tpm-workspace";
import EntryEditor from "./EntryEditor";
import "@/components/automation/workspace.css";
import GravityGallery, {cover} from "./GravityGallery";
import CursorRingField from "./CursorRingField";
import QuickAccessRope from "./QuickAccessRope";
import "./workspace.css";

export default function TpmWorkspace({account,canManage,catalogOwner}:{account:string;canManage:boolean;catalogOwner:boolean}) {
  const [data,setData]=useState<Workspace|null>(null), [error,setError]=useState(""), [busy,setBusy]=useState(false);
  const api="/api/tpm-workspace";
  const [draftPins,setDraftPins]=useState<string[]|null>(null),[dirty,setDirty]=useState(false),[notice,setNotice]=useState("");
  const saving=useRef(false),legacyOrder=useRef(false);
  const captureDropRef=useRef<(()=>Record<string,WorkPoint>|undefined)|null>(null),[dropping,setDropping]=useState(false);
  const [editingCatalog,setEditingCatalog]=useState(false);
  const managing=draftPins!==null, pins=draftPins??data?.pins??[];
  const unsaved=managing&&(dirty||dropping!==!!data?.dropPositions);
  const ropeSlots=useRef(new Map<string,number>());
  const homes=useRef(new Map<string,WorkPoint>()), landing=useRef<{id:string;point:WorkPoint;settled:(p:WorkPoint)=>void}|null>(null);
  const takeLanding=useCallback(()=>{const drop=landing.current;landing.current=null;return drop;},[]);
  const rank=useMemo(()=>[...new Set([...(data?.order??[]),...(data?.links??[]).map(l=>l.id)])].filter(id=>data?.links.some(l=>l.id===id)),[data?.order,data?.links]);
  useEffect(()=>{
    if(!unsaved)return;
    const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue="";};
    window.addEventListener("beforeunload",warn);return ()=>window.removeEventListener("beforeunload",warn);
  },[unsaved]);
  useEffect(()=>{
    const ac=new AbortController();
    fetch(api,{signal:ac.signal,cache:"no-store"}).then(async r=>{
      if(!r.ok)throw Error(); const result:Workspace=await r.json(); if(ac.signal.aborted)return;
      ropeSlots.current=new Map(Object.entries(result.positions??{}));
      homes.current=new Map(Object.entries(result.workPositions??{}));
      if(!result.order?.length){
        try{
          const old=JSON.parse(localStorage.getItem("tpm.work-entry-order:"+account)||"[]");
          if(Array.isArray(old))result.order=result.links.map(l=>l.id).filter(id=>old.includes(id)).sort((a,b)=>old.indexOf(a)-old.indexOf(b));
          legacyOrder.current=!!result.order?.length;
        }catch{if(!ac.signal.aborted)setError("Previous work entry order could not be imported.");}
      }
      if(!ac.signal.aborted)setData(result);
    }).catch(()=>{if(!ac.signal.aborted)setError("Could not load your workspace. Refresh to try again.");});
    return ()=>ac.abort();
  },[account]);
  function pin(id:string,pinned:boolean,slot?:number,point?:WorkPoint) {
    if(!managing||saving.current)return;
    setDirty(true);
    const show=()=>setDraftPins(d=>d&&[...d.filter(p=>p!==id),...(pinned?[id]:[])]);
    if(slot!==undefined)ropeSlots.current.set(id,slot);
    if(!pinned&&point){
      landing.current={id,point,settled:p=>homes.current.set(id,p)};
      flushSync(show);
      landing.current=null;
    }else show();
  }
  function cancel(){
    if(!data||saving.current)return;
    ropeSlots.current=new Map(Object.entries(data.positions??{}));homes.current=new Map(Object.entries(data.workPositions??{}));
    setDraftPins(null);setDirty(false);setDropping(false);setError("");
  }
  async function save(){
    if(!data||!draftPins||saving.current)return;
    const snapshot=captureDropRef.current?.();
    const dropPositions=snapshot&&Object.keys(snapshot).length?snapshot:undefined;
    const positions=Object.fromEntries(ropeSlots.current),workPositions=Object.fromEntries(homes.current);
    const changes=data.links.flatMap(({id})=>{
      const point=workPositions[id],old=data.workPositions?.[id],rank=data.order?.indexOf(id)??-1;
      const drop=dropPositions?.[id],previousDrop=data.dropPositions?.[id];
      const change={id,...(drop?.x!==previousDrop?.x||drop?.y!==previousDrop?.y?{drop:drop??null}:{}),...(data.pins.includes(id)!==draftPins.includes(id)?{pinned:draftPins.includes(id)}:{}),
        ...(positions[id]!==data.positions?.[id]?{slot:positions[id]}:{}),
        ...(point&&(point.x!==old?.x||point.y!==old?.y)?point:{}),...(legacyOrder.current&&rank>=0?{rank}:{})};
      return Object.keys(change).length>1?[change]:[];
    });
    saving.current=true;setBusy(true);setError("");
    try{
      if(changes.length){
        const r=await fetch(api,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"layout",changes})});
        if(!r.ok||(await r.json()).ok!==true)throw Error();
      }
      setData({...data,pins:draftPins,positions,workPositions,dropPositions});legacyOrder.current=false;
      setDraftPins(null);setDirty(false);setNotice(changes.length?"Layout saved.":"No layout changes.");
    }catch{setDirty(true);setError("Your layout could not be saved. Your changes are still here. Try Save again.");}
    finally{saving.current=false;setBusy(false);}
  }
  return <div className="automation-workspace tpm-workspace" data-managing={managing}><section className="catalog-section tpm-catalog" aria-label="TPM Workspace">
    <CursorRingField/>
    <div className="tpm-personal"><header className="tpm-layout-bar"><h2>Quick Access</h2>
      {data&&canManage&&<div><span role="status">{managing?(unsaved?"Unsaved changes":"Arrange your icons"):notice&&<span className="tpm-save-notice" onAnimationEnd={()=>setNotice("")}>{notice}</span>}</span>
        {managing?<><button className="button" disabled={busy} onClick={cancel}>Cancel</button><button className="button tpm-layout-save" disabled={busy} onClick={save}>{busy?"Saving…":"Save"}</button></>:
          <button className="button" disabled={editingCatalog} onClick={()=>{setDraftPins([...data.pins]);setDropping(!!data.dropPositions);setNotice("");setError("");}}>Manage</button>}</div>}</header>
      <QuickAccessRope managing={managing&&!busy} positions={ropeSlots} onUnpin={(id,point)=>pin(id,false,undefined,point)} onPosition={()=>setDirty(true)}>
        {data?.links.filter(l=>pins.includes(l.id)).map(l=><li key={l.id} data-entry-id={l.id}>
          <a href={l.url} target="_blank" rel="noopener noreferrer" draggable={false} onClick={e=>{if(managing)e.preventDefault();}} aria-keyshortcuts={managing?"Alt+ArrowDown":undefined}><span className="tpm-hanging-icon" style={{backgroundImage:`url(${l.icon || cover(l.id,l.url)})`}} aria-hidden="true"/><span>{l.name}</span></a></li>)}
      </QuickAccessRope>
      {!data?<p role="status">{error?"Workspace unavailable.":"Loading your entries…"}</p>:canManage&&!pins.length&&<p>{managing?"Drag a work entry onto the cord to clip it here.":"Choose Manage to pin a work entry here."}</p>}
      {error&&<p role="alert">{error}</p>}
    </div>
    {data&&<GravityGallery key={String(managing)} savedDrop={data.dropPositions} rank={rank} homes={homes} captureDropRef={captureDropRef} onDropping={setDropping} takeLanding={takeLanding} onPlace={()=>setDirty(true)}
      links={data.links.filter(l=>!pins.includes(l.id))} managing={managing} busy={busy} onPin={(id,slot)=>pin(id,true,slot)}/>}
    {catalogOwner&&data&&!managing&&<EntryEditor links={data.links} onEditing={setEditingCatalog} onSaved={result=>setData(d=>({...d,...result}))}/>}
  </section></div>;
}
