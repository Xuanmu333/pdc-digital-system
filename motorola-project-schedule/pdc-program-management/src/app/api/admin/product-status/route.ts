import {requireAdministrationOwner} from "@/lib/auth-guard";
import {readClassifications} from "@/lib/project-classification-store";
import {readHeatmapTemplates,saveHeatmapTemplate} from "@/lib/heatmap-standard-store";
import {HEATMAP_FIELDS} from "@/lib/schedule-dashboard";
import {standardCards,validStandardCards} from "@/lib/heatmap-standards";
async function scopes(){return [{value:"phone",label:"Phone"},...(await readClassifications()).filter(r=>r.kind==="family"&&r.category==="IoT").map(r=>({value:"iot:"+r.key,label:"IoT · "+r.name}))];}
export async function GET(){
  const guard=await requireAdministrationOwner();if(!guard.ok)return guard.response;
  try{const [options,templates]=await Promise.all([scopes(),readHeatmapTemplates()]);return Response.json({options,templates});}
  catch{return Response.json({error:"Could not load Heatmap settings."},{status:503});}
}
export async function POST(req:Request){
  const guard=await requireAdministrationOwner();if(!guard.ok)return guard.response;
  const origin=req.headers.get("origin");if(!origin||!URL.canParse(origin)||new URL(origin).host!==(req.headers.get("x-forwarded-host")??req.headers.get("host")))return Response.json({error:"Invalid origin."},{status:403});
  try{
    const input=await req.json().catch(()=>null);
    if(!input||!(await scopes()).some(o=>o.value===input.scope)||!Object.hasOwn(HEATMAP_FIELDS,input.sheet)||!validStandardCards(input.fields,standardCards(input.scope,input.sheet)))
      return Response.json({error:"Check field names, groups and duplicate fields."},{status:400});
    if(![null,"horizontal","vertical"].includes(input.groupLayout)||![null,"horizontal","vertical"].includes(input.previousLayout))
      return Response.json({error:"Reload settings and choose a layout for this heatmap."},{status:400});
    const ok=await saveHeatmapTemplate(input,input.previous,input.previousLayout);
    return ok?Response.json({ok:true}):Response.json({error:"This template changed. Reload before saving."},{status:409});
  }catch{return Response.json({error:"Could not save Heatmap settings."},{status:503});}
}
