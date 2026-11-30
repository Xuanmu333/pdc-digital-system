import {requireAdministrationOwner} from '@/lib/auth-guard';
import {saveCategoriesWithPlan} from '@/lib/automation/workspace-store.mjs';
import {invalidateWorkspaceRead} from '@/lib/automation/workspace-read';
import {json,failure,validOrigin,readJSON,serialize} from '@/lib/automation/http';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function PUT(request:Request){
 if(!validOrigin(request))return json({error:'Invalid request origin.'},403);
 const access=await requireAdministrationOwner();if(!access.ok)return access.response;
 try{const body=await readJSON(request,12000);return json(await serialize(()=>saveCategoriesWithPlan(body)))}catch(e){return failure(e)}finally{invalidateWorkspaceRead()}
}
