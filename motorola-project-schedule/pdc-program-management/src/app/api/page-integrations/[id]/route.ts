import { requireViewer } from "@/lib/auth-guard";
import { swiftIntegration } from "@/lib/page-integrations";
import { listIntegrations } from "@/lib/page-integration-store";

export const dynamic="force-dynamic";
export async function GET(_request:Request,{params}:{params:Promise<{id:string}>}) {
  const {id}=await params;
  if(id!==swiftIntegration.id) {
    const guard=await requireViewer("*");
    if(!guard.ok) return guard.response;
  }
  try {
    const page=(await listIntegrations()).find(entry=>entry.id===id);
    return page ? Response.json({page},{headers:{"Cache-Control":"private, no-store"}}) : Response.json({error:"Page not found."},{status:404});
  } catch { return Response.json({error:"Page settings are temporarily unavailable."},{status:503}); }
}
