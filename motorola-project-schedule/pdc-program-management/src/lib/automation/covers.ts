import {PlanError} from './validation.mjs';
export {coverDirectory,coverName} from './cover-files.mjs';
export function coverExtension(bytes:Buffer,type:string|null){
 if(type==='image/png'&&bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return 'png';
 if(type==='image/jpeg'&&bytes.subarray(0,3).equals(Buffer.from([255,216,255])))return 'jpg';
 if(type==='image/webp'&&bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP')return 'webp';
 throw new PlanError('Choose a PNG, JPEG or WebP image.');
}
