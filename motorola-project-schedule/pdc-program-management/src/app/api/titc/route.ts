import { requireViewer, getEditSession } from "@/lib/auth-guard";
import { FtyError, readFty, saveFty } from "@/lib/fty-store";
export const dynamic="force-dynamic";
function failure(e:unknown){return Response.json({error:e instanceof FtyError?e.message:"Unable to access TITC data."},{status:e instanceof FtyError?e.status:503});}
export async function GET(req:Request){
 const guard=await requireViewer("schedule");if(!guard.ok)return guard.response;
 const project=new URL(req.url).searchParams.get("project");if(!project||project.length>200)return Response.json({error:"Choose a project."},{status:400});
 try{return Response.json(await readFty(project,"titc"),{headers:{"Cache-Control":"no-store"}});}catch(e){return failure(e);}
}
export async function POST(req:Request){
 const guard=await requireViewer("schedule");if(!guard.ok)return guard.response;
 if(!guard.session.canEdit&&!(await getEditSession("schedule-hw"))?.canEdit)return Response.json({error:"HW edit permission required."},{status:403});
 if(!req.headers.get("origin")||new URL(req.headers.get("origin")!).host!==(req.headers.get("x-forwarded-host")??req.headers.get("host")))return Response.json({error:"Invalid origin."},{status:403});
 try{const text=await req.text();if(text.length>200000)throw new FtyError("Request too large.",413);
 const b=JSON.parse(text);if(typeof b?.project!=="string"||!b.project||b.project.length>200||typeof b.version!=="string")throw new FtyError("Invalid project.",400);
 return Response.json(await saveFty(b.project,b.version,b.rows,"titc"));}catch(e){return failure(e instanceof SyntaxError?new FtyError("Invalid request.",400):e);}
}
