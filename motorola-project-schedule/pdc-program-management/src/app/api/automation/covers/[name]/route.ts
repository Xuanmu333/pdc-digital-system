import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {requireViewer} from '@/lib/auth-guard';
import {coverDirectory,coverName} from '@/lib/automation/covers';
import {pageId,json} from '@/lib/automation/http';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET(_request:Request,{params}:{params:Promise<{name:string}>}){
 const access=await requireViewer(pageId);if(!access.ok)return access.response;
 const {name}=await params;if(!coverName.test(name))return json({error:'Image not found.'},404);
 try{const bytes=await readFile(join(coverDirectory(),name));return new Response(bytes,{headers:{'Content-Type':'image/'+(name.endsWith('.jpg')?'jpeg':name.split('.').pop()),'Cache-Control':'private, max-age=86400','X-Content-Type-Options':'nosniff'}})}catch{return json({error:'Image not found.'},404)}
}
