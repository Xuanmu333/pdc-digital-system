import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {requireViewer} from '@/lib/auth-guard';
import {coverDirectory,coverExtension} from '@/lib/automation/covers';
import {pageId,json,failure,validOrigin,readBody} from '@/lib/automation/http';
export const runtime='nodejs';
export async function POST(request:Request){
 if(!validOrigin(request))return json({error:'Invalid request origin.'},403);
 const access=await requireViewer(pageId);if(!access.ok)return access.response;
 try{const directory=coverDirectory();const bytes=await readBody(request,4*1024*1024);const name=randomUUID()+'.'+coverExtension(bytes,request.headers.get('content-type'));await mkdir(directory,{recursive:true});await writeFile(join(directory,name),bytes);return json({url:'/api/automation/covers/'+name},201)}catch(e){return failure(e)}
}
