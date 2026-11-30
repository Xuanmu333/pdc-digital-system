import type { OutlookImage } from "./outlook-template";

export const emailWidth = 1230;

// Classic Outlook uses the conditional table; newer clients can shrink the same body to fit.
export function weeklyEmailHtml(copy: HTMLElement, preview?: HTMLElement) {
  // Outlook doesn't load the HW Status stylesheet. Keep the shared renderer’s actual colors and typography.
  const selector = "[data-weekly-summary] .issue-rich-text, [data-weekly-summary] .issue-rich-text *";
  const originals = preview?.querySelectorAll<HTMLElement>(selector);
  copy.querySelectorAll<HTMLElement>(selector).forEach((el, i) => {
    if (!originals?.[i]) return;
    const css = originals[i].ownerDocument.defaultView?.getComputedStyle(originals[i]);
    if (!css) return;
    for (const prop of ["color", "font-size", "font-weight", "line-height", "list-style-type", "padding-left", "margin-top", "margin-bottom"])
      el.style.setProperty(prop, css.getPropertyValue(prop));
    el.style.whiteSpace = "normal";
  });
  // Mail clients can discard pre-wrap. Encode the author's line breaks and spacing in the draft itself.
  for (const block of copy.querySelectorAll<HTMLElement>("[data-weekly-summary]")) {
    const walker = copy.ownerDocument.createTreeWalker(block, 4 /* SHOW_TEXT */);
    const runs: Text[] = [];
    while (walker.nextNode()) runs.push(walker.currentNode as Text);
    block.style.whiteSpace = "normal";
    for (const run of runs) {
      const fragment = copy.ownerDocument.createDocumentFragment();
      for (const [index, line] of run.data.split(/\r\n|[\r\n]/).entries()) {
        if (index) fragment.append(copy.ownerDocument.createElement("br"));
        const expanded = line.replace(/\t/g, "        ");
        fragment.append(expanded.replace(/^ +| {2,}/g, (spaces, offset: number) =>
          offset === 0 ? "\u00a0".repeat(spaces.length) : "\u00a0".repeat(spaces.length - 1) + " "));
      }
      run.replaceWith(fragment);
    }
  }
  for (const img of copy.querySelectorAll<HTMLImageElement>("img:not([data-weekly-art])")) {
    img.width = emailWidth;
    img.style.cssText = `display:block;width:100%;max-width:${emailWidth}px;height:auto;border:0`;
  }
  for (const table of copy.querySelectorAll("table")) {
    table.setAttribute("width", "100%");
    table.style.tableLayout = "fixed";
    if (table.hasAttribute("data-weekly-heatmap")) {
      // Outlook can extend the last colored cell when trailing grid cells are implicit.
      const columns = table.querySelectorAll("colgroup > col").length;
      if (!columns) continue;
      for (const row of table.rows) {
        while (row.cells.length < columns) {
          const blank = row.insertCell();
          blank.textContent = "\u00a0";
          blank.setAttribute("aria-hidden", "true");
          blank.setAttribute("bgcolor", "#ffffff");
          blank.style.backgroundColor = "#ffffff";
        }
        for (const cell of row.cells) cell.style.width = cell.width = (100 / columns).toFixed(4) + "%";
      }
    }
  }
  for (const cell of copy.querySelectorAll<HTMLElement>("th,td")) cell.style.wordWrap = "break-word";
  return `<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0;background-color:#edf1f3">
<!--[if mso]><table role="presentation" align="center" width="${emailWidth}" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
<table role="presentation" align="center" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="width:100%;max-width:${emailWidth}px;table-layout:fixed;margin:0 auto;background-color:#ffffff"><tr><td style="font-family:Segoe UI,Arial,sans-serif;word-wrap:break-word;overflow-wrap:anywhere">${copy.innerHTML}</td></tr></table>
<!--[if mso]></td></tr></table><![endif]--></body></html>`;
}

// Outlook doesn't render inline SVG reliably. Embed the full chart, not just its scroll viewport.
export async function embedWeeklyCharts(preview:HTMLElement, copy:HTMLElement):Promise<OutlookImage[]> {
  const targets=copy.querySelectorAll<HTMLElement>("[data-weekly-chart]");
  return Promise.all(Array.from(preview.querySelectorAll<HTMLElement>("[data-weekly-chart]"),async (source,i)=>{
    const name=source.dataset.weeklyChart!;
    const live=source.querySelector<SVGSVGElement>("svg[role=img]");
    if(!live)throw Error("Missing chart: "+name);
    const svg=live.cloneNode(true) as SVGSVGElement;
    const width=Math.ceil(live.getBoundingClientRect().width),height=Math.ceil(live.height.baseVal.value);
    if(width<1||height<1)throw Error("Invalid chart size");
    const ns="http://www.w3.org/2000/svg", root=document.createElementNS(ns,"svg"), pad=36;
    root.setAttribute("width",String(width+pad));root.setAttribute("height",String(height));root.setAttribute("font-family","Arial, sans-serif");
    svg.removeAttribute("class");svg.removeAttribute("style");svg.setAttribute("width",String(width));svg.setAttribute("height",String(height));svg.setAttribute("x",String(pad));root.append(svg);
    const style=document.createElementNS(ns,"style");
    style.textContent=`text{font-size:${getComputedStyle(live).fontSize};font-family:Arial,sans-serif}`;
    root.prepend(style);
    function label(value:string,x:number,y:number){const t=document.createElementNS(ns,"text");t.textContent=value;t.setAttribute("x",String(x));t.setAttribute("y",String(y));t.setAttribute("fill","#364459");root.append(t);}
    [100,75,50,25,0].forEach((p,j)=>label(p+"%",2,15+j*32));
    const url=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(root)],{type:"image/svg+xml;charset=utf-8"}));
    try{
      const image=new Image();image.src=url;await image.decode();
      const scale=Math.min(2,8192/(width+pad),8192/height,Math.sqrt(12000000/((width+pad)*height)));
      const c=document.createElement("canvas");c.width=Math.max(1,Math.round((width+pad)*scale));c.height=Math.max(1,Math.round(height*scale));
      const ctx=c.getContext("2d");if(!ctx)throw Error("Chart export unavailable");
      ctx.fillStyle="#fff";ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(image,0,0,c.width,c.height);
      const blob=await new Promise<Blob>((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(Error("Chart export failed")),"image/png"));
      const cid="weekly-"+name+"-"+i+"@pdc",img=document.createElement("img");
      img.alt=source.getAttribute("aria-label")??name;img.src="cid:"+cid;
      targets[i].replaceChildren(img);targets[i].removeAttribute("style");
      const legend=document.createElement("p");legend.style.cssText="font:8pt/1.4 Segoe UI,Arial,sans-serif;color:#526574;margin:4px 0 12px";legend.textContent=(name==="titc"?"TI: blue · TC: green. ":"")+"Target: dashed line · CWV: solid line";targets[i].append(legend);
      return {cid,filename:"weekly-"+name+"-"+i+".png",mime:"image/png",bytes:new Uint8Array(await blob.arrayBuffer())};
    }finally{URL.revokeObjectURL(url);}
  }));
}
