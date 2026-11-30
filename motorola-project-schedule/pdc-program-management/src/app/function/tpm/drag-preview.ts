// A captured pointer can leave either scroll area; its preview must not be clipped.
export function dragPreview(source:HTMLElement,offsetX:number,offsetY:number){
  const rect=source.getBoundingClientRect();
  const ghost=document.createElement("div");
  ghost.className="tpm-drag-preview";ghost.setAttribute("aria-hidden","true");ghost.inert=true;
  ghost.toggleAttribute("data-disc-only",!!source.closest(".tpm-gallery[data-fixed=false]"));
  for(const child of source.children)ghost.append(child.cloneNode(true));
  ghost.style.width=rect.width+"px";document.body.append(ghost);
  const move=(cx:number,cy:number)=>{ghost.style.transform=`translate3d(${cx-offsetX}px,${cy-offsetY}px,0)`;};
  return {move,remove:()=>ghost.remove()};
}
