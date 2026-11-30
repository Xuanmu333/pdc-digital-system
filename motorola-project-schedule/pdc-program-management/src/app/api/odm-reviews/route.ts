import {requireEditor,requireViewer} from "@/lib/auth-guard";
import {ODM_PAGE,calculateReview} from "@/lib/odm-reviews";
import {loadReviews,loadReviewProjects,saveReview,saveSettings,ReviewError} from "@/lib/odm-review-store";
const json=(v:unknown,status=200)=>Response.json(v,{status,headers:{"Cache-Control":"private, no-store"}});
export async function GET(req:Request){
  const access=await requireViewer(ODM_PAGE);if(!access.ok)return access.response;
  try{
    const [data,projects]=await Promise.all([loadReviews(),loadReviewProjects()]);
    const params=new URL(req.url).searchParams,id=params.get("id");
    if(id){const review=data.reviews.find(r=>r.id===id);return review?json({review,rules:data.allRules[review.ruleSetId]}):json({error:"Review not found."},404);}
    const type=params.get("type")==="QBR"?"QBR":"MTR",period=params.get("period"),supplier=params.get("supplier"),project=params.get("project"),q=(params.get("q")??"").trim().toLowerCase();
    const ofType=data.reviews.filter(r=>r.type===type),names=new Map(data.suppliers.map(s=>[s.id,s.name])),projectNames=new Map(projects.map(p=>[p.value,p.label]));
    const detailed=ofType.map(r=>{const result=calculateReview(r,data.allRules[r.ruleSetId]);return {id:r.id,type:r.type,supplierId:r.supplierId,period:r.period,mode:r.mode,projectIds:r.projectIds,productGroup:null,pd:result.pd,sw:result.sw,technical:result.technical,total:result.total,dimensions:result.dimensions};});
    const historical=data.historical.filter(h=>h.type===type).map(h=>({...h,mode:null,projectIds:[] as string[],pd:null,sw:null,technical:h.dimensions.find(d=>d.id==="technical")?.score??null}));
    const all=[...detailed,...historical].sort((a,b)=>b.period.localeCompare(a.period)||(b.total??-1)-(a.total??-1)||a.id.localeCompare(b.id));
    const groups=new Map<string,{total:number;rank:number;count:number}>();
    const ranked=all.map(r=>{
      if(r.total===null)return {...r,rank:null};
      const group=JSON.stringify([r.period,r.productGroup]),previous=groups.get(group),count=(previous?.count??0)+1;
      const rank=previous?.total===r.total?previous.rank:count;
      groups.set(group,{total:r.total,rank,count});return {...r,rank};
    });
    const group=params.get("group");
    const rows=ranked.filter(r=>(!group||r.productGroup===group)&&(!period||r.period===period)&&(!supplier||r.supplierId===supplier)&&(!project||r.projectIds.includes(project))&&(!q||[names.get(r.supplierId),r.productGroup,...r.projectIds.map(id=>projectNames.get(id))].join(" ").toLowerCase().includes(q)));
    const pages=Math.max(1,Math.ceil(rows.length/50)),page=Math.min(pages,Math.max(1,Math.trunc(Number(params.get("page")))||1));
    const entries=rows.slice((page-1)*50,page*50);
    const visible=new Set(entries.filter(r=>r.productGroup).map(r=>JSON.stringify([r.supplierId,r.productGroup])));
    const history=ranked.filter(r=>r.productGroup&&visible.has(JSON.stringify([r.supplierId,r.productGroup]))).map(r=>({supplierId:r.supplierId,group:r.productGroup,period:r.period,total:r.total,rank:r.rank,peers:groups.get(JSON.stringify([r.period,r.productGroup]))?.count}));
    return json({rules:data.rules,suppliers:data.suppliers,projects,periods:[...new Set(all.map(r=>r.period))],entries,history,count:rows.length,pages,page,
      completed:rows.filter(r=>r.total!==null).length,canEdit:access.session.canEdit});
  }catch{return json({error:"Unable to load MTR & QBR. Check workbook access and try again."},502);}
}
export async function POST(req:Request){
  const access=await requireEditor(ODM_PAGE);if(!access.ok)return access.response;
  const input=await req.json().catch(()=>null);if(!input||!input.draft)return json({error:"Invalid review."},400);
  try{return json(await saveReview(input,access.session.email));}
  catch(e){return e instanceof ReviewError?json({error:e.message},e.status):json({error:"Save could not be confirmed. Refresh the register before retrying."},502);}
}
export async function PATCH(req:Request){
  const access=await requireEditor(ODM_PAGE);if(!access.ok)return access.response;
  try{await saveSettings(await req.json().catch(()=>null),access.session.email);return json({ok:true});}
  catch(e){return e instanceof ReviewError?json({error:e.message},e.status):json({error:"Settings could not be saved. Refresh before retrying."},502);}
}
