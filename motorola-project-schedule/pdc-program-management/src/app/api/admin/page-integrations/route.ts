import { randomUUID } from "node:crypto";
import { requireAdministrationOwner } from "@/lib/auth-guard";
import { integrationUrl, swiftIntegration } from "@/lib/page-integrations";
import { listIntegrations, saveIntegration } from "@/lib/page-integration-store";

export const dynamic="force-dynamic";
export async function GET() {
  const guard=await requireAdministrationOwner();
  if(!guard.ok) return guard.response;
  try { return Response.json({pages:await listIntegrations()},{headers:{"Cache-Control":"private, no-store"}}); }
  catch { return Response.json({error:"Could not load page integrations."},{status:503}); }
}
async function write(request:Request,create:boolean) {
  const guard=await requireAdministrationOwner();
  if(!guard.ok) return guard.response;
  const origin=request.headers.get("origin");
  if(!origin || !URL.canParse(origin) || new URL(origin).host!==(request.headers.get("x-forwarded-host")??request.headers.get("host"))) return Response.json({error:"Invalid origin."},{status:403});
  const body=await request.json().catch(()=>null);
  const id=create ? randomUUID() : body?.id;
  const name=id===swiftIntegration.id ? swiftIntegration.name : typeof body?.name==="string" ? body.name.trim() : "";
  const url=integrationUrl(body?.url,origin);
  if(typeof id!=="string" || !id || !name || name.length>80 || !url)
    return Response.json({error:"Enter a page name and an external HTTPS URL without embedded credentials."},{status:400});
  const page={id,name,url};
  try {
    if(!await saveIntegration(page,create)) return Response.json({error:"Page not found."},{status:404});
    return Response.json({page},{status:create?201:200});
  } catch { return Response.json({error:"Could not save this integration. Please retry."},{status:503}); }
}
export const POST=(request:Request)=>write(request,true);
export const PATCH=(request:Request)=>write(request,false);
