import { getEditSession, requireViewer } from "@/lib/auth-guard";
export const dynamic="force-dynamic";
export async function GET(){
 const guard=await requireViewer("schedule");if(!guard.ok)return guard.response;
 if(!guard.session.canEdit&&!(await getEditSession("schedule-hw"))?.canEdit)return Response.json({error:"HW edit permission required."},{status:403});
 const clientId=process.env.GOOGLE_CLIENT_ID;
 if(!clientId)return Response.json({error:"Google authorization is not configured."},{status:503});
 return Response.json({clientId,email:guard.session.email},{headers:{"Cache-Control":"no-store"}});
}
