import {requireViewer,getEditSession} from "@/lib/auth-guard";
import {isAdministrationOwner} from "@/lib/access-approval";
import {AltError,readAlt,saveAlt} from "@/lib/alt-dvt-store";
export const dynamic="force-dynamic";
function failure(e:unknown){return Response.json({error:e instanceof AltError?e.message:"Unable to access ALT/DVT data."},{status:e instanceof AltError?e.status:503});}
export async function GET(req:Request){
 const guard=await requireViewer("schedule");if(!guard.ok)return guard.response;
 const project=new URL(req.url).searchParams.get("project");if(!project||project.length>200)return failure(new AltError("Choose a project."));
 try{return Response.json({...await readAlt(project),canEditLibrary:isAdministrationOwner(guard.session.email)},{headers:{"Cache-Control":"no-store"}});}catch(e){return failure(e);}
}
export async function POST(req:Request){
 const guard=await requireViewer("schedule");if(!guard.ok)return guard.response;
 if(!guard.session.canEdit&&!(await getEditSession("schedule-hw"))?.canEdit)return failure(new AltError("HW edit permission required.",403));
 try{
  if(!req.headers.get("origin")||new URL(req.headers.get("origin")!).host!==(req.headers.get("x-forwarded-host")??req.headers.get("host")))return failure(new AltError("Invalid origin.",403));
  const raw=await req.text();if(raw.length>1000000)throw new AltError("Request too large.",413);
  const b=JSON.parse(raw);if(typeof b?.project!=="string"||!b.project||b.project.length>200||typeof b?.draft?.version!=="string")throw new AltError("Invalid project matrix.");
  const canEditLibrary=isAdministrationOwner(guard.session.email);
  return Response.json({...await saveAlt(b.project,b.draft,canEditLibrary),canEditLibrary});
 }catch(e){return failure(e instanceof SyntaxError?new AltError("Invalid matrix."):e);}
}
