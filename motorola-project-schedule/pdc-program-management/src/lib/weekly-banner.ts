import type { OutlookImage } from "./outlook-template";

export const bannerArt = (part: string) => `/tpm-workspace/weekly-report-header-${part}.png`;

// Only the artwork is embedded. The two title lines stay in the draft's HTML.
export async function embedWeeklyBanner(copy: HTMLElement): Promise<OutlookImage[]> {
  return Promise.all(["motorola","texture","lenovo"].map(async part=>{
    const el=copy.querySelector<HTMLElement>(`[data-weekly-art="${part}"]`);
    if(!el) throw Error("Missing banner artwork");
    const response=await fetch(bannerArt(part));
    if(!response.ok) throw Error("Banner artwork unavailable");
    const bytes=new Uint8Array(await response.arrayBuffer());
    if(bytes[0]!==0x89 || bytes[1]!==0x50) throw Error("Invalid banner artwork");
    const cid=`weekly-banner-${part}@pdc`, src="cid:"+cid;
    if(part==="texture"){
      el.setAttribute("background",src);
      el.style.backgroundImage=`url("${src}")`;
    } else el.setAttribute("src",src);
    return {cid,filename:`weekly-banner-${part}.png`,mime:"image/png",bytes};
  }));
}
