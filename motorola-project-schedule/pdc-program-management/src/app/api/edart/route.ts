import { requireViewer, getEditSession } from "@/lib/auth-guard";
import { DartError, readDart, saveDart } from "@/lib/edart-store";
export const dynamic="force-dynamic";
const validProject=(p:unknown):p is string=>typeof p==="string"&&!!p.trim()&&p.length<=200;
const failure=(e:unknown)=>Response.json({error:e instanceof DartError?e.message:"Unable to access eDart/iDart data."},{status:e instanceof DartError?e.status:503});
export async function GET(req:Request){
  const guard=await requireViewer("schedule");if(!guard.ok)return guard.response;
  const p=new URL(req.url).searchParams.get("project");
  if(!validProject(p))return failure(new DartError("Choose a project."));
  try{return Response.json(await readDart(p),{headers:{"Cache-Control":"no-store"}});}catch(e){return failure(e);}
}
export async function POST(req:Request){
  const guard=await requireViewer("schedule");if(!guard.ok)return guard.response;
  if(!guard.session.canEdit&&!(await getEditSession("schedule-hw"))?.canEdit)return failure(new DartError("HW edit permission required.",403));
  try{
    const origin=req.headers.get("origin");
    if(!origin||new URL(origin).host!==(req.headers.get("x-forwarded-host")??req.headers.get("host")))throw new DartError("Invalid origin.",403);
    const raw=await req.text();if(raw.length>1000000)throw new DartError("Request too large.",413);
    const b=JSON.parse(raw);if(!validProject(b?.project)||typeof b.version!=="string")throw new DartError("Invalid project.");
    return Response.json(await saveDart(b.project,b.version,b.weeks,b.edits));
  }catch(e){return failure(e instanceof SyntaxError?new DartError("Invalid request."):e);}
}
