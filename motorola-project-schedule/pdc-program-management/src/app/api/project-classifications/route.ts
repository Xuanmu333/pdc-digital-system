import { requireViewer } from "@/lib/auth-guard";
import { readClassifications } from "@/lib/project-classification-store";

export async function GET() {
  const guard=await requireViewer("*");if(!guard.ok)return guard.response;
  try {
    const rows=await readClassifications();
    return Response.json({team:rows.filter(r=>r.kind==="team").map(r=>r.name),family:rows.filter(r=>r.kind==="family").map(r=>r.name)},{headers:{"Cache-Control":"no-store"}});
  }catch{return Response.json({error:"Filter order is unavailable."},{status:503});}
}
