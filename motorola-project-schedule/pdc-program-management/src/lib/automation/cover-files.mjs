import {access,readFile,writeFile,unlink,mkdir} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {PlanError} from './validation.mjs';
export const coverName=/^[a-f0-9-]{36}\.(png|jpg|webp)$/;
export function coverDirectory(){
 if(process.env.K_SERVICE&&!process.env.AUTOMATION_UPLOAD_DIR)throw new PlanError('Server image storage is not configured. Configure a persistent upload directory before uploading.',503);
 return resolve(process.env.AUTOMATION_UPLOAD_DIR||'.automation-uploads');
}
function fileName(url){
 const match=/^\/(?:api\/automation\/)?covers\/([^/]+)$/.exec(url||'');
 return match&&coverName.test(match[1])?match[1]:null;
}
const referenced=tools=>new Set(tools.map(tool=>fileName(tool.cover)).filter(Boolean));
export async function validateNewCovers(previous,next){
 const existing=referenced(previous);
 for(const name of referenced(next))if(!existing.has(name)){
  try{await access(join(coverDirectory(),name))}catch{throw new PlanError('The new cover image is unavailable. Upload it again before saving.',409)}
 }
}
// Called only after the collection write has been verified, inside the write queue.
export async function cleanupCovers(previous,next){
 const retained=referenced(next),removed=[...referenced(previous)].filter(name=>!retained.has(name));
 const warning='Changes saved, but some old cover images could not be deleted. Cleanup will retry on the next save.';
 try{
  // Avoid requiring cloud storage for collections that have never uploaded images.
  if(process.env.K_SERVICE&&!process.env.AUTOMATION_UPLOAD_DIR)return removed.length?warning:undefined;
  const directory=coverDirectory(),queuePath=join(directory,'.pending-deletions.json');
  let pending=[];
  try{pending=JSON.parse(await readFile(queuePath,'utf8'));if(!Array.isArray(pending)||pending.some(name=>typeof name!=='string'||!coverName.test(name)))return warning}catch(error){if(error.code!=='ENOENT')return warning}
  const candidates=[...new Set([...pending,...removed])].filter(name=>!retained.has(name));
  if(!candidates.length){if(pending.length)await unlink(queuePath);return}
  await mkdir(directory,{recursive:true});
  await writeFile(queuePath,JSON.stringify(candidates));
  const failed=[];
  for(const name of candidates){try{await unlink(join(directory,name))}catch(error){if(error.code!=='ENOENT')failed.push(name)}}
  if(failed.length){await writeFile(queuePath,JSON.stringify(failed));return warning}
  await unlink(queuePath);
 }catch{return warning}
}
