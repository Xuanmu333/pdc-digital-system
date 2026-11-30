import {getEditSession} from "@/lib/auth-guard";
import {appendThermalRun,InvalidThermalRun} from "@/lib/thermal-mdu30-store";
export async function POST(req:Request){
  const session=await getEditSession("function-bb");
  if(!session?.canAccess||!session.canEdit)return Response.json({error:"BB edit access required."},{status:session?403:401});
  let body;try{body=await req.json();}catch{return Response.json({error:"Invalid request."},{status:400});}
  try{return Response.json(await appendThermalRun(body));}
  catch(e){return Response.json({error:e instanceof InvalidThermalRun?e.message:"Save could not be confirmed. Retry with this draft or reload to check."},{status:e instanceof InvalidThermalRun?400:502});}
}
