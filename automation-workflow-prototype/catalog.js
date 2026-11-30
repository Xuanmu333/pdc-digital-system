const $ = s => document.querySelector(s);
const esc = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let categories = ['Data & Integration','Documents','Approvals','Reporting','Quality','Engineering'];
const stages = ['Live','Pilot','In development','Planned'];
const symbols = ['integration','document','approval','report','alert','release'];
const exampleTools = [
 ['Data Bridge','Connect scattered project data into one reliable source.','Map fields, validate incoming records and keep project information synchronized across teams.','IT / Data Platform','data, sync, integration','Live'],
 ['Document Intelligence','Turn everyday documents into structured knowledge.','Extract key information, classify documents and review the results before they reach downstream systems.','PMO / AI Team','documents, extraction, AI','Pilot'],
 ['Approval Flow','Move decisions forward with less manual follow-up.','Coordinate review steps, route requests to the right owners and keep a clear record of every decision.','PMO / Business Owners','approval, review, process','In development'],
 ['Report Studio','From project updates to a report that is ready to share.','Bring progress, milestones and risks into consistent weekly reports that teams can review together.','PMO / Program Management','report, weekly, dashboard','Pilot'],
 ['Risk Radar','Bring emerging risks into focus, earlier.','Surface schedule changes and data anomalies, then route alerts to the people who can act on them.','Quality / Program Management','risk, alerts, quality','Planned'],
 ['Release Console','Bring every release checkpoint into one clear view.','Coordinate integration testing, acceptance and release readiness with a shared delivery plan.','IT / Engineering','release, validation, engineering','Planned'],
].map((d,i)=>({id:'demo-tool-'+i,name:d[0],summary:d[1],description:d[2],category:categories[i],status:d[5],owner:d[3],tags:d[4],url:'',cover:'',workstreamIds:['example-'+i]}));
export function initCatalog({icon,onPlanFilter,onPermission}) {
 let tools=[],revision=null,loading=true,error='',demo=true,query='',category='',stage='',selectedTool='',plans=[],examplePlan=true;
 let canEditCategories=false,categoryDraft=[],categorySaving=false,categoryRevision=null;
 let editing=null,pendingImage=null,previewURL='',saving=false,returnFocus=null;
 const list=()=>demo?exampleTools.map((tool,i)=>({...tool,category:categories[i%categories.length]})):tools;
 const art=t=>`<div class="tool-art art-${Math.max(0,categories.indexOf(t.category))}" aria-hidden="true"><div class="art-orbit"></div><div class="art-panel"><div class="art-panel-top"><i></i><i></i><i></i></div><div class="art-lines"><i></i><i></i><i></i></div><div class="art-chart"><i></i><i></i><i></i><i></i><i></i></div></div><div class="art-emblem">${icon(symbols[Math.max(0,categories.indexOf(t.category))%symbols.length])}</div><span class="art-label">${esc(t.category.toUpperCase())}</span><span class="art-satellite">${icon('check')}</span></div>`;
 const cover=t=>t.cover?`<div class="tool-cover">${art(t)}<img src="${esc(t.cover)}" alt="${esc(t.name)} cover" loading="lazy" referrerpolicy="no-referrer"></div>`:`<div class="tool-cover">${art(t)}</div>`;
 function images(root){root.querySelectorAll('.tool-cover img').forEach(img=>img.onerror=()=>img.remove())}
 function planFilter(){const tool=list().find(t=>t.id===selectedTool);onPlanFilter(tool?tool.workstreamIds:null,tool?.name||'');$('#planToolFilter').value=selectedTool;$('#clearPlanFilter').hidden=!selectedTool;$('#linkWorkstreams').hidden=!selectedTool||demo}
 function updatePlanSelect(){
  const select=$('#planToolFilter');select.innerHTML='<option value="">All tools</option>'+list().map(t=>`<option value="${esc(t.id)}">${esc(t.name)}</option>`).join('');
  if(!list().some(t=>t.id===selectedTool))selectedTool='';select.value=selectedTool;
 }
 function render(){
  const words=query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matches=list().filter(t=>(!category||t.category===category)&&(!stage||t.status===stage)&&words.every(word=>[t.name,t.summary,t.description,t.owner,t.tags].join(' ').toLowerCase().includes(word)));
  $('#toolGrid').innerHTML=matches.map(t=>`<article class="tool-card"><button class="tool-open" data-tool="${esc(t.id)}" aria-label="View ${esc(t.name)}">${cover(t)}<div class="tool-card-copy"><div class="card-overline"><span>${esc(t.category)}</span><span class="stage stage-${stages.indexOf(t.status)}"><i></i>${esc(t.status)}</span></div><h3>${esc(t.name)}<span>↗</span></h3><p>${esc(t.summary)}</p></div></button><div class="tool-card-footer"><span class="tool-owner" title="${esc(t.owner)}">${icon('layers')}${esc(t.owner||'Owner not assigned')}</span><button class="card-plan-link" data-plan="${esc(t.id)}" ${t.workstreamIds.length?'':'disabled'}>${t.workstreamIds.length?'View plan':'No plan yet'} ${icon('chevron')}</button></div></article>`).join('');
  $('#toolCount').textContent=`${matches.length} of ${list().length} tools`;
  $('#catalogEmpty').hidden=matches.length>0;
  $('#resetTools').hidden=!(query||category||stage);
  $('#catalogMode').textContent=demo?'Example collection':'Company collection';
  $('#catalogStatus').textContent=error||'';
  $('#catalogStatus').hidden=!error;
  $('#catalogStatus').classList.toggle('is-error',!!error);
  $('#toolTotal').textContent=String(list().length).padStart(2,'0');
  $('#toolLive').textContent=String(list().filter(t=>t.status==='Live').length).padStart(2,'0');
  $('#addTool').disabled=loading||revision===null;
  $('#refreshTools').disabled=loading;
  document.querySelectorAll('[data-category]').forEach(b=>{const active=b.dataset.category===category;b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active))});
  $('#toolGrid').querySelectorAll('[data-tool]').forEach(b=>b.onclick=()=>showTool(b.dataset.tool));
  $('#toolGrid').querySelectorAll('[data-plan]').forEach(b=>b.onclick=()=>viewPlan(b.dataset.plan));images($('#toolGrid'));
  requestAnimationFrame(()=>window.ScrollTrigger?.refresh());
 }
 async function request(method='GET',payload){
  const response=await fetch('/api/tools',{method,headers:payload?{'Content-Type':'application/json'}:{},body:payload?JSON.stringify(payload):undefined,signal:AbortSignal.timeout(45000)});
  const result=await response.json();if(!response.ok)throw new Error(result.error||'Unable to load tools.');return result;
 }
 async function load(){loading=true;render();try{const data=await request();tools=data.tools;revision=data.revision;categories=data.categories;canEditCategories=data.canEditCategories===true;renderCategories();demo=!tools.length;error='';updatePlanSelect();planFilter()}catch(e){canEditCategories=false;onPermission(false);$('#collectionEdit').hidden=true;error=e.name==='TimeoutError'?'Connection timed out. Refresh tools to retry.':e.message}finally{loading=false;render()}}
 function viewPlan(id){selectedTool=id;planFilter();$('#toolDetail').close();$('#planToolFilter').focus({preventScroll:true});$('#delivery').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'start'})}
 function showTool(id){
  const t=list().find(t=>t.id===id);if(!t)return;returnFocus=document.activeElement;
  const linked=plans.filter(p=>!p.parentId&&t.workstreamIds.includes(p.id));
  $('#toolDetailBody').innerHTML=`${cover(t)}<div class="tool-detail-copy"><div class="card-overline"><span>${esc(t.category)}</span><span class="stage stage-${stages.indexOf(t.status)}"><i></i>${esc(t.status)}</span></div><h2 id="toolDetailTitle">${esc(t.name)}</h2><p class="tool-lead">${esc(t.summary)}</p><div class="tool-description">${esc(t.description||'No additional description yet.')}</div><div class="tool-tags">${t.tags.split(',').map(s=>s.trim()).filter(Boolean).map(tag=>`<span>${esc(tag)}</span>`).join('')}</div><dl class="tool-facts"><div><dt>OWNER</dt><dd>${esc(t.owner||'Not assigned')}</dd></div><div><dt>LINKED WORKSTREAMS</dt><dd>${linked.length?linked.map(p=>esc(p.name)).join('<br>'):'No linked workstreams yet.'}</dd></div></dl>${demo?'<p class="example-note">Illustrative example — replace with your company’s tool information.</p>':''}<div class="tool-detail-actions">${t.url?`<a class="button primary" href="${esc(t.url)}" target="_blank" rel="noopener noreferrer">Open tool ${icon('external')}</a>`:''}<button class="button secondary" id="viewToolPlan" ${linked.length?'':'disabled'}>View delivery plan ${icon('timeline')}</button><button class="text-button" id="editTool">${demo?'Use as a draft':'Edit tool'}</button></div></div>`;
  images($('#toolDetailBody'));$('#viewToolPlan').onclick=()=>viewPlan(t.id);$('#editTool').onclick=()=>{ $('#toolDetail').close();openEditor(t)};$('#toolDetail').showModal();
 }
 function closeDetail(){ $('#toolDetail').close();returnFocus?.focus({preventScroll:true}) }
 function updatePreview(){const t=formValue();$('#toolCoverPreview').innerHTML=cover({...t,cover:previewURL||t.cover});images($('#toolCoverPreview'));$('#coverPreviewName').textContent=t.name||'Your next automation tool'}
 function formValue(){return {id:editing?.id||'',...Object.fromEntries(['name','summary','description','category','status','owner','tags','url','cover'].map(key=>[key,$('#tool-'+key).value.trim()])),workstreamIds:[...document.querySelectorAll('#toolWorkstreams input:checked')].map(el=>el.value)}}
 function openEditor(tool){
  if(loading||revision===null)return;
  returnFocus=document.activeElement;editing=tool?{...tool,id:demo?crypto.randomUUID():tool.id}: {id:crypto.randomUUID(),name:'',summary:'',description:'',category:categories[0],status:'Planned',owner:'',tags:'',url:'',cover:'',workstreamIds:[]};
  if(demo)editing.workstreamIds=[];
  pendingImage=null;if(previewURL)URL.revokeObjectURL(previewURL);previewURL='';$('#toolImageFile').value='';
  $('#toolEditorTitle').textContent=tools.some(t=>t.id===editing.id)?'Edit tool':'Add a tool';
  for(const key of ['name','summary','description','category','status','owner','tags','url','cover'])$('#tool-'+key).value=editing[key];
  const roots=examplePlan?[]:plans.filter(t=>!t.parentId),unknown=editing.workstreamIds.filter(id=>!roots.some(t=>t.id===id));
  $('#toolWorkstreams').innerHTML=roots.map(t=>`<label><input type="checkbox" value="${esc(t.id)}" ${editing.workstreamIds.includes(t.id)?'checked':''}><span>${esc(t.name)}</span></label>`).join('')+unknown.map(id=>`<label><input type="checkbox" value="${esc(id)}" checked><span>Unavailable workstream · ${esc(id)}</span></label>`).join('')+(!roots.length?'<p>Create a workstream in Edit plan first. You can link it here later.</p>':'');
  $('#toolEditorMessage').textContent='';$('#saveTool').disabled=false;$('#saveTool').textContent='Save tool';updatePreview();$('#toolEditor').showModal();
 }
 function dismiss(){if(saving)return;$('#toolEditor').close();if(previewURL)URL.revokeObjectURL(previewURL);previewURL='';pendingImage=null;returnFocus?.focus({preventScroll:true})}
 async function save(e){
  e.preventDefault();if(saving||!$('#toolForm').reportValidity())return;
  const tool=formValue();const controls=[...$('#toolEditor').querySelectorAll('input,select,textarea,button')];
  saving=true;controls.forEach(c=>c.disabled=true);$('#saveTool').textContent='Saving…';$('#toolEditorMessage').textContent='';
  try{
   if(pendingImage){const response=await fetch('/api/covers',{method:'POST',headers:{'Content-Type':pendingImage.type},body:pendingImage,signal:AbortSignal.timeout(30000)});const result=await response.json();if(!response.ok)throw new Error(result.error);tool.cover=result.url;$('#tool-cover').value=tool.cover;pendingImage=null}
   const next=tools.some(t=>t.id===tool.id)?tools.map(t=>t.id===tool.id?tool:t):[...tools,tool];
   const result=await request('PUT',{tools:next,revision});tools=result.tools;revision=result.revision;demo=!tools.length;error='';updatePlanSelect();planFilter();render();saving=false;dismiss();
  }catch(e){$('#toolEditorMessage').textContent=e.name==='TimeoutError'?'Save timed out. Keep your draft, then check the showcase before retrying.':e.message}
  finally{saving=false;controls.forEach(c=>c.disabled=false);$('#saveTool').textContent='Save tool'}
 }
 function closeEditMenu(){ $('#editMenu').hidden=true;$('#editMenuButton').setAttribute('aria-expanded','false') }
 $('#editMenuButton').onclick=()=>{const open=$('#editMenu').hidden;$('#editMenu').hidden=!open;$('#editMenuButton').setAttribute('aria-expanded',String(open))};
 $('#editMenu').addEventListener('click',closeEditMenu);
 document.addEventListener('click',e=>{if(!$('#collectionEdit').contains(e.target))closeEditMenu()});
 $('#collectionEdit').addEventListener('keydown',e=>{if(e.key==='Escape'){closeEditMenu();$('#editMenuButton').focus()}});
 function renderCategories(){
  if(!categories.includes(category))category='';
  $('#categoryFilters').innerHTML=['',...categories].map(c=>`<button data-category="${esc(c)}" aria-pressed="${!c}" class="${c?'':'active'}">${esc(c||'All tools')}</button>`).join('');
  $('#tool-category').innerHTML=categories.map(c=>`<option>${esc(c)}</option>`).join('');
  $('#collectionEdit').hidden=!canEditCategories;onPermission(canEditCategories);
  document.querySelectorAll('[data-category]').forEach(b=>b.onclick=()=>{category=b.dataset.category;render()});
 }
 function renderCategoryDraft(){
  $('#categoryRows').innerHTML=categoryDraft.map((entry,i)=>{
   const count=tools.filter(t=>t.category===entry.original).length;
   return `<div class="category-edit-row"><span class="category-number">${String(i+1).padStart(2,'0')}</span><label><span class="category-field-label">Category ${i+1}</span><input required maxlength="80" value="${esc(entry.name)}" data-category-index="${i}" aria-label="Category ${i+1}" autocomplete="off"></label><span class="category-usage">${count} tools</span><button type="button" class="icon-button" data-remove-category="${i}" aria-label="Remove category ${i+1}" ${count||categoryDraft.length===1?'disabled':''}>×</button></div>`;
  }).join('');
  $('#addCategory').disabled=categoryDraft.length>=30;
  $('#categoryRows').querySelectorAll('input').forEach(input=>input.oninput=()=>{categoryDraft[+input.dataset.categoryIndex].name=input.value;$('#categoryMessage').textContent=''});
  $('#categoryRows').querySelectorAll('[data-remove-category]').forEach(button=>button.onclick=()=>{const i=+button.dataset.removeCategory;categoryDraft.splice(i,1);renderCategoryDraft();$('#categoryRows').querySelectorAll('input')[Math.min(i,categoryDraft.length-1)].focus()});
 }
 function closeCategories(){if(categorySaving)return;$('#categoryEditor').close();$('#editMenuButton').focus()}
 $('#editCategories').onclick=()=>{
  if(!canEditCategories||loading)return;
  categoryDraft=categories.map(name=>({original:name,name}));categoryRevision=revision;
  $('#categoryMessage').textContent='';renderCategoryDraft();$('#categoryEditor').showModal();
 };
 $('#addCategory').onclick=()=>{categoryDraft.push({original:null,name:''});renderCategoryDraft();[...$('#categoryRows').querySelectorAll('input')].at(-1).focus()};
 $('#closeCategories').onclick=closeCategories;$('#cancelCategories').onclick=closeCategories;
 $('#categoryEditor').addEventListener('cancel',e=>{e.preventDefault();closeCategories()});
 $('#categoryForm').onsubmit=async e=>{
  e.preventDefault();if(categorySaving)return;categorySaving=true;
  const controls=[...$('#categoryEditor').querySelectorAll('button,input')];controls.forEach(c=>c.disabled=true);$('#saveCategories').textContent='Saving…';
  try{
   const response=await fetch('/api/categories',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({categories:categoryDraft,revision:categoryRevision}),signal:AbortSignal.timeout(45000)});
   const data=await response.json();
   if(response.status===403){canEditCategories=false;onPermission(false);$('#collectionEdit').hidden=true}
   if(!response.ok)throw new Error(data.error||'Unable to save categories.');
   categories=data.categories;tools=data.tools;revision=data.revision;category='';error='';renderCategories();updatePlanSelect();planFilter();render();categorySaving=false;closeCategories();
  }catch(e){$('#categoryMessage').textContent=e.name==='TimeoutError'?'Save timed out. Close and refresh to check your changes.':e.message}
  finally{categorySaving=false;controls.forEach(c=>c.disabled=false);$('#saveCategories').textContent='Save changes';if($('#categoryEditor').open)renderCategoryDraft()}
 };
 renderCategories();
 $('#tool-status').innerHTML=stages.map(c=>`<option>${esc(c)}</option>`).join('');
 $('#stageFilter').innerHTML='<option value="">All stages</option>'+stages.map(c=>`<option>${esc(c)}</option>`).join('');
 document.querySelectorAll('[data-category]').forEach(b=>b.onclick=()=>{category=b.dataset.category;render()});
 $('#toolSearch').oninput=e=>{query=e.target.value;render()};$('#stageFilter').onchange=e=>{stage=e.target.value;render()};
 function clear(){query=category=stage='';$('#toolSearch').value='';$('#stageFilter').value='';render()}
 $('#resetTools').onclick=clear;$('#clearToolSearch').onclick=clear;
 $('#planToolFilter').onchange=e=>{selectedTool=e.target.value;planFilter()};$('#clearPlanFilter').onclick=()=>{selectedTool='';planFilter()};$('#linkWorkstreams').onclick=()=>openEditor(tools.find(t=>t.id===selectedTool));
 $('#addTool').onclick=()=>openEditor();$('#refreshTools').onclick=load;$('#closeToolDetail').onclick=closeDetail;
 $('#toolDetail').addEventListener('cancel',e=>{e.preventDefault();closeDetail()});
 $('#closeToolEditor').onclick=dismiss;$('#cancelTool').onclick=dismiss;
 $('#toolEditor').addEventListener('cancel',e=>{e.preventDefault();dismiss()});$('#toolForm').onsubmit=save;$('#toolForm').addEventListener('input',()=>$('#toolEditorMessage').textContent='');
 for(const key of ['name','category','cover'])$('#tool-'+key).addEventListener('input',()=>{if(key==='cover'){pendingImage=null;if(previewURL)URL.revokeObjectURL(previewURL);previewURL='';$('#toolImageFile').value=''}updatePreview()});
 $('#toolImageFile').onchange=e=>{const file=e.target.files[0];if(!file)return;if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>4*1024*1024){$('#toolEditorMessage').textContent='Choose a PNG, JPEG or WebP image smaller than 4 MB.';e.target.value='';return}pendingImage=file;if(previewURL)URL.revokeObjectURL(previewURL);previewURL=URL.createObjectURL(file);$('#toolEditorMessage').textContent='';updatePreview()};
 $('#removeCover').onclick=()=>{pendingImage=null;if(previewURL)URL.revokeObjectURL(previewURL);previewURL='';$('#tool-cover').value='';$('#toolImageFile').value='';updatePreview()};
 updatePlanSelect();load();
 return {updatePlans(tasks,isExample){plans=tasks;examplePlan=isExample;$('#workstreamTotal').textContent=String(tasks.filter(t=>!t.parentId).length).padStart(2,'0')}};
}
