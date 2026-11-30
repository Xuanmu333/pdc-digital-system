import {requireAdministrationOwner,requireViewer} from '@/lib/auth-guard';
import {isAdministrationOwner} from '@/lib/access-approval';
import {readWorkspace,invalidateWorkspaceRead} from '@/lib/automation/workspace-read';
import {saveWorkspace} from '@/lib/automation/workspace-store.mjs';
import {pageId,json,failure,validOrigin,readJSON,serialize} from '@/lib/automation/http';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET(request:Request){
 const access=await requireViewer(pageId);if(!access.ok)return access.response;
 try{const data=await readWorkspace(new URL(request.url).searchParams.get('refresh')==='1');return json({...data,collection:{...data.collection,canEdit:true,canManage:isAdministrationOwner(access.session.email)}})}catch(e){return failure(e)}
}
export async function PUT(request:Request){
 if(!validOrigin(request))return json({error:'Invalid request origin.'},403);
 const access=await requireAdministrationOwner();if(!access.ok)return access.response;
 try{const body=await readJSON(request,3000000);return json(await serialize(()=>saveWorkspace(body)))}catch(e){return failure(e)}finally{invalidateWorkspaceRead()}
}
