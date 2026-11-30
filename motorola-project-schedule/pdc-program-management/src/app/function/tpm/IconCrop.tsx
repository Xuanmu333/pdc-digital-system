"use client";
import {useEffect,useRef,useState} from "react";
import {validTpmIcon} from "@/lib/tpm-workspace";

export default function IconCrop({file,onApply,onCancel}:{file:File;onApply:(icon:string)=>void;onCancel:()=>void}){
  const canvas=useRef<HTMLCanvasElement>(null),preview=useRef<HTMLCanvasElement>(null),drag=useRef<{id:number;x:number;y:number}|null>(null);
  const [image,setImage]=useState<ImageBitmap|null>(null),[error,setError]=useState("");
  const [zoom,setZoom]=useState(1),[center,setCenter]=useState({x:.5,y:.5});
  useEffect(()=>{
    let disposed=false,bitmap:ImageBitmap|undefined;
    createImageBitmap(file).then(b=>{if(disposed)b.close();else{bitmap=b;setImage(b);}})
      .catch(()=>{if(!disposed)setError("This image could not be opened. Choose another image.");});
    return ()=>{disposed=true;bitmap?.close();};
  },[file]);
  const side=image?Math.min(image.width,image.height)/zoom:1;
  const clamp=(value:number,max:number)=>Math.max(0,Math.min(max,value));
  const sx=image?clamp(center.x*image.width-side/2,image.width-side):0;
  const sy=image?clamp(center.y*image.height-side/2,image.height-side):0;
  useEffect(()=>{
    const ctx=canvas.current?.getContext("2d");if(!ctx||!image)return;
    ctx.fillStyle="#fff";ctx.fillRect(0,0,192,192);
    ctx.drawImage(image,sx,sy,side,side,0,0,192,192);
    if(canvas.current)preview.current?.getContext("2d")?.drawImage(canvas.current,0,0,192,192);
  },[image,sx,sy,side]);
  function move(dx:number,dy:number){
    if(!image)return;
    setCenter({x:(clamp(sx-dx*side,image.width-side)+side/2)/image.width,
      y:(clamp(sy-dy*side,image.height-side)+side/2)/image.height});
  }
  return <section className="grid gap-3 rounded-xl bg-slate-50 p-4" aria-label="Crop icon">
    <p>Drag the image inside the circle, or use the arrow keys to position it.</p>
    <div className="flex flex-wrap items-center justify-center gap-4">
    <canvas ref={canvas} width={192} height={192} tabIndex={0} aria-label="Icon crop preview" className="tpm-crop-preview"
      onPointerDown={e=>{if(e.button!==0||!e.isPrimary)return;e.currentTarget.setPointerCapture(e.pointerId);drag.current={id:e.pointerId,x:e.clientX,y:e.clientY};}}
      onPointerMove={e=>{const d=drag.current;if(!d||d.id!==e.pointerId)return;const w=e.currentTarget.getBoundingClientRect().width;
        move((e.clientX-d.x)/w,(e.clientY-d.y)/w);d.x=e.clientX;d.y=e.clientY;}}
      onLostPointerCapture={()=>{drag.current=null;}}
      onKeyDown={e=>{if(["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(e.key)){e.preventDefault();move(e.key==="ArrowLeft"?-.025:e.key==="ArrowRight"?.025:0,e.key==="ArrowUp"?-.025:e.key==="ArrowDown"?.025:0);}}}/>
    <figure className="grid justify-items-center gap-2"><canvas ref={preview} width={192} height={192} className="tpm-hanging-icon" role="img" aria-label="Actual size icon preview"/><figcaption>Actual size</figcaption></figure>
    </div>
    <label>Zoom<input type="range" min="1" max="4" step=".05" value={zoom} onChange={e=>setZoom(Number(e.target.value))}/></label>
    {error&&<p role="alert">{error}</p>}
    <div className="flex justify-end gap-2"><button type="button" className="button secondary" onClick={onCancel}>Cancel crop</button>
      <button type="button" className="button primary" disabled={!image} onClick={()=>{
        const icon=canvas.current?.toDataURL("image/jpeg",.75);
        if(validTpmIcon(icon))onApply(icon);else setError("This crop could not be saved. Try another image.");
      }}>Use crop</button></div>
  </section>;
}
