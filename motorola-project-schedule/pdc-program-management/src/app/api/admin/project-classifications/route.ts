import { requireAdministrationOwner } from "@/lib/auth-guard";
import { ClassificationError } from "@/lib/project-classifications";
import { deleteClassification, moveClassification, readAdminClassifications, saveClassification } from "@/lib/project-classification-store";
import { assertClassificationUnused, syncRoadmapClassification } from "@/lib/sheets";
import { invalidateScheduleDashboard } from "@/lib/schedule-dashboard-revision";

export async function GET() {
  const guard=await requireAdministrationOwner();if(!guard.ok)return guard.response;
  try{return Response.json({options:await readAdminClassifications()},{headers:{"Cache-Control":"no-store"}});}
  catch{return Response.json({error:"Could not load classifications."},{status:503});}
}
export async function POST(req:Request) {
  const guard=await requireAdministrationOwner();if(!guard.ok)return guard.response;
  const origin=req.headers.get("origin");
  if(!origin||!URL.canParse(origin)||new URL(origin).host!==(req.headers.get("x-forwarded-host")??req.headers.get("host")))return Response.json({error:"Invalid origin."},{status:403});
  const input=await req.json().catch(()=>null);
  if(!input||typeof input!=="object")return Response.json({error:"Invalid option."},{status:400});
  try{
    if(process.env.ROADMAP_READ_ONLY==="1")return Response.json({error:"Roadmap is under maintenance."},{status:503});
    const {assertProjectWritesAvailable}=await import("@/lib/project-rename-store");
    await assertProjectWritesAvailable();
    if(input.action==="move"){await moveClassification(input);return Response.json({options:await readAdminClassifications()});}
    const {invalidateProjectScheduleContext}=await import("@/lib/project-schedule-service");
    if(input.action==="delete"){
      await deleteClassification(input,assertClassificationUnused);
      invalidateProjectScheduleContext();invalidateScheduleDashboard();
      return Response.json({ok:true});
    }
    const option=await saveClassification(input,syncRoadmapClassification);
    invalidateProjectScheduleContext();invalidateScheduleDashboard();
    return Response.json({option});
  }catch(e){return Response.json({error:e instanceof ClassificationError?e.message:"Save or historical sync did not finish. Retry the same change."},{status:e instanceof ClassificationError?409:503});}
}
