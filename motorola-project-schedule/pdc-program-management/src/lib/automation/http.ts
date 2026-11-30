import { PlanError } from './plan-store.mjs';
export const pageId = 'toolbox-automation';
export const json = (body: unknown, status = 200) => Response.json(body, {status,headers:{'Cache-Control':'no-store'}});
export function failure(error: unknown) {
 return error instanceof PlanError ? json({error:error.message},error.status) : json({error:'Unable to access workspace data. Please try again.'},502);
}
export function validOrigin(request: Request) {
 const origin=request.headers.get('origin');
 try {return !!origin && new URL(origin).host === (request.headers.get('x-forwarded-host') ?? request.headers.get('host'));} catch {return false;}
}
export async function readBody(request: Request, limit: number) {
 const reader=request.body?.getReader();if(!reader)throw new PlanError('A request body is required.');
 const chunks:Uint8Array[]=[];let length=0;
 while(true){const {done,value}=await reader.read();if(done)break;length+=value.byteLength;if(length>limit){await reader.cancel();throw new PlanError('The upload is too large.',413)}chunks.push(value)}
 return Buffer.concat(chunks);
}
export async function readJSON(request: Request, limit: number) {
 const bytes=await readBody(request,limit);
 try {return JSON.parse(bytes.toString());}catch {throw new PlanError('Invalid request format.')}
}
let writes:Promise<unknown>=Promise.resolve();
export function serialize<T>(operation:()=>Promise<T>):Promise<T>{const next=writes.then(operation);writes=next.catch(()=>{});return next}
