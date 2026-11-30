import {requireViewer,requireAdministrationOwner} from '@/lib/auth-guard';
import {readPlan,savePlan} from '@/lib/automation/plan-store.mjs';
import {invalidateWorkspaceRead} from '@/lib/automation/workspace-read';
import {pageId,json,failure,validOrigin,readJSON,serialize} from '@/lib/automation/http';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const result=(data:Awaited<ReturnType<typeof readPlan>>)=>({tasks:data.tasks,revision:data.revision});
export async function GET(){const access=await requireViewer(pageId);if(!access.ok)return access.response;try{return json(result(await readPlan()))}catch(e){return failure(e)}}
export async function PUT(request:Request){
 if(!validOrigin(request))return json({error:'Invalid request origin.'},403);
 const access=await requireAdministrationOwner();if(!access.ok)return access.response;
 try{const body=await readJSON(request,120000);return json(result(await serialize(()=>savePlan(body.tasks,body.revision))))}catch(e){return failure(e)}finally{invalidateWorkspaceRead()}
}
