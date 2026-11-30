"use client";
import {useState} from "react";
import {createPortal} from "react-dom";
import {Check,PencilSimple,Plus} from "@phosphor-icons/react";
import {Modal} from "@/components/automation/ui";
import {safeTpmUrl, type TpmLink, type TpmWorkspace} from "@/lib/tpm-workspace";
import {cover} from "./GravityGallery";
import IconCrop from "./IconCrop";

const pill="inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-full px-5 max-sm:px-3 text-[13.5px] font-semibold shadow-[0_12px_30px_-8px_rgba(15,23,42,0.25)] transition-transform motion-safe:hover:-translate-y-0.5 disabled:opacity-60";
export default function EntryEditor({links,onSaved,onEditing}:{links:TpmLink[];onSaved:(data:TpmWorkspace)=>void;onEditing:(editing:boolean)=>void}){
  const [editing,setEditing]=useState(false),[step,setStep]=useState<"list"|"form"|null>(null),[entry,setEntry]=useState<TpmLink|null>(null);
  const [drafts,setDrafts]=useState<TpmLink[]>([]),[saveError,setSaveError]=useState("");
  const [name,setName]=useState(""),[url,setUrl]=useState(""),[icon,setIcon]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState("");
  const [crop,setCrop]=useState<File|null>(null);
  const existing=[...new Map([...links,...drafts].map(l=>[l.id,l])).values()];
  async function save(){
    if(busy)return;setBusy(true);setSaveError("");
    try{
      for(const draft of drafts){
        const r=await fetch("/api/tpm-workspace",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...draft,action:"save",id:draft.id.startsWith("draft:")?undefined:draft.id})});
        const body=await r.json();if(!r.ok||!body.workspace)throw Error(body.error||"Could not confirm the save. Refresh to check your entries.");
        onSaved(body.workspace);setDrafts(rest=>rest.filter(l=>l.id!==draft.id));
      }
      setEditing(false);onEditing(false);
    }catch(err){setSaveError(err instanceof Error?err.message:"Could not save.");}finally{setBusy(false);}
  }
  function openForm(link:TpmLink|null){
    setEntry(link);setName(link?.name??"");setUrl(link?.url??"");setIcon("");setCrop(null);setError("");setStep("form");
  }
  const title=step==="list"?"Edit existing":entry?"Edit work entry":"Add work entry";
  const previewIcon=icon||entry?.icon||(entry?cover(entry.id,entry.url):"");
  return <>{createPortal(<div role="group" aria-label="Work entry actions" className="workspace-floating-actions flex max-w-[calc(100vw-36px)] flex-wrap items-center justify-end gap-2">
    {saveError&&<p role="alert" className="w-full rounded-xl bg-white p-2 text-sm">{saveError}</p>}
    {editing&&<>
      <button type="button" className={pill+" bg-white text-[#0B1220]"} disabled={busy} onClick={()=>openForm(null)}><Plus size={16}/>Add</button>
      <button type="button" className={pill+" bg-white text-[#0B1220]"} disabled={busy} onClick={()=>setStep("list")}><PencilSimple size={16}/>Edit existing</button>
      <button type="button" className={pill+" bg-white text-[#0B1220]"} disabled={busy} onClick={()=>{setEditing(false);onEditing(false);setDrafts([]);setSaveError("");}}>Cancel</button>
    </>}
    <button type="button" className={pill+(editing?" bg-[#0B1220] text-white":" bg-[#2563EB] text-white")} disabled={busy} onClick={()=>{if(editing)void save();else{setEditing(true);onEditing(true);}}}>{editing?<Check size={16}/>:<PencilSimple size={16}/>}{busy?"Saving…":editing?"Save":"Edit"}</button>
  </div>,document.body)}
  {step&&<Modal title={title} className="tool-editor-dialog tpm-entry-editor" onClose={()=>setStep(null)}>
    {step==="list"?<section className="grid gap-4 overflow-y-auto p-6">
      <div className="flex items-center justify-between"><h2 className="text-xl font-semibold">{title}</h2>
      <button type="button" className="button secondary" onClick={()=>setStep(null)}>Close</button></div>
        {existing.length===0&&<p>No saved work entries yet.</p>}
        {existing.map(l=><button type="button" key={l.id} className="flex items-center gap-3 rounded-xl bg-slate-50 p-3 text-left hover:bg-slate-100" onClick={()=>openForm(l)}>
          <span aria-hidden="true" className="size-9 shrink-0 rounded-full bg-cover bg-center" style={{backgroundImage:`url(${l.icon||cover(l.id,l.url)})`}}/>{l.name}</button>)}
    </section>:<form onSubmit={async e=>{
      e.preventDefault();if(busy||crop)return;
      if(!name.trim()||!safeTpmUrl(url)||(!entry&&!icon)){setError("Enter a name, a valid HTTPS link or site path, and choose an image.");return;}
      const draft:TpmLink={id:entry?.id??"draft:"+crypto.randomUUID(),name:name.trim(),url:safeTpmUrl(url),group:entry?.group??"daily",icon:icon||entry?.icon};
      setDrafts(prev=>[...prev.filter(l=>l.id!==draft.id),draft]);setStep(null);
    }}><fieldset className="grid gap-4 p-6" disabled={busy}>
      <h2 className="text-xl font-semibold">{title}</h2>
      <label>Entry name<input required maxLength={100} value={name} onChange={e=>setName(e.target.value)}/></label>
      <label>Destination link<input required maxLength={2048} placeholder="https://… or /schedule" value={url} onChange={e=>setUrl(e.target.value)}/></label>
      <label>{entry?"Replace icon image (optional)":"Icon image"}<input type="file" disabled={!!crop} accept="image/png,image/jpeg,image/webp" onChange={e=>{
        const file=e.target.files?.[0];e.target.value="";if(!file)return;setError("");
        if(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>4*1024*1024){setError("Choose a JPEG, PNG or WebP image up to 4 MB.");return;}
        setCrop(file);
      }}/></label>
      {crop?<IconCrop file={crop} onCancel={()=>setCrop(null)} onApply={value=>{setIcon(value);setCrop(null);}}/>:previewIcon&&<span aria-label="Circular icon preview" role="img" className="tpm-hanging-icon" style={{backgroundImage:`url(${previewIcon})`}}/>}
      {error&&<p role="alert">{error}</p>}
      <p className="text-xs text-slate-500">Apply your changes here, then select Save in the workspace.</p>
      <div className="flex justify-end gap-2"><button type="button" className="button secondary" onClick={()=>setStep(entry?"list":null)}>Cancel</button><button className="button primary" type="submit" disabled={(!entry&&!icon)||busy||!!crop}>Apply</button></div>
    </fieldset></form>}
  </Modal>}</>;
}
