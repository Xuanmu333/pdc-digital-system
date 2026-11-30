import {requireViewer,requireEditor} from '@/lib/auth-guard';
import {isAdministrationOwner} from '@/lib/access-approval';
import {invalidateWorkspaceRead} from '@/lib/automation/workspace-read';
import {readTools,saveTools} from '@/lib/automation/tool-store.mjs';
import {saveToolWithPlan} from '@/lib/automation/workspace-store.mjs';
import {pageId,json,failure,validOrigin,readJSON,serialize} from '@/lib/automation/http';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET(){
 const access=await requireViewer(pageId);if(!access.ok)return access.response;
 try{const data=await readTools();return json({tools:data.tools,revision:data.revision,categories:data.categories,canEdit:true,canManage:isAdministrationOwner(access.session.email)})}catch(e){return failure(e)}
}
export async function PUT(request:Request){
 if(!validOrigin(request))return json({error:'Invalid request origin.'},403);
 const access=await requireViewer(pageId);if(!access.ok)return access.response;
 try{const body=await readJSON(request,3000000);if(body.tool)return json(await serialize(()=>saveToolWithPlan(body)));const bulkAccess=await requireEditor(pageId);if(!bulkAccess.ok)return bulkAccess.response;const data=await serialize(()=>saveTools(body.tools,body.revision));return json({tools:data.tools,revision:data.revision,...(data.warning?{warning:data.warning}:{})})}catch(e){return failure(e)}finally{invalidateWorkspaceRead()}
}
