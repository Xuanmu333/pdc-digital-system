import { initCatalog } from './catalog.js';
import './title-motion.js';
const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
const DAY = 86400000;
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dateMs = value => Date.parse(value + 'T00:00:00Z');
const iso = value => new Date(value).toISOString().slice(0, 10);
const addDays = (date, days) => iso(dateMs(date) + days * DAY);
const shortDate = date => date.slice(5).replace('-', '.');
const validDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && iso(Date.parse(value)) === value;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const iconPaths = {
 edit: '<path d="m14 5 5 5M4 20l4-1L20 7a2.1 2.1 0 0 0-3-3L5 16l-1 4Z"/>',
 pause: '<path d="M9 5v14M15 5v14"/>', play: '<path d="m8 5 11 7-11 7V5Z"/>',
 timeline: '<path d="M5 5h7M9 10h10M5 15h7M12 20h7M3 3v18"/>',
 replay: '<path d="M4 10a8 8 0 1 1 0 5M4 4v6h6"/><path d="m11 8 5 4-5 4V8Z"/>',
 refresh: '<path d="M4 10a8 8 0 0 1 14-4l2 2M20 3v5h-5M20 14a8 8 0 0 1-14 4l-2-2M4 21v-5h5"/>',
 external: '<path d="M14 4h6v6M20 4l-9 9M10 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-5"/>',
 close: '<path d="m6 6 12 12M18 6 6 18"/>', check: '<path d="m5 12 4 4L19 6"/>', plus: '<path d="M12 5v14M5 12h14"/>',
 calendar: '<rect x="4" y="5" width="16" height="16" rx="3"/><path d="M8 3v4M16 3v4M4 10h16M8 14h2M14 14h2M8 17h2"/>',
 sheet: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M5 9h14M5 14h14M5 18h14M10 9v12"/>',
 layers: '<path d="m12 3 10 5-10 5L2 8l10-5ZM2 12l10 5 10-5M2 16l10 5 10-5"/>',
 integration: '<ellipse cx="12" cy="5" rx="7" ry="3"/><path d="M5 5v14c0 1.7 3.1 3 7 3s7-1.3 7-3V5M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3"/>',
 document: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9l-6-6ZM14 3v6h6M8 13h8M8 17h5"/>',
 approval: '<path d="m12 3 8 3v6c0 4-5 8-8 9-3-1-8-5-8-9V6l8-3Z"/><path d="m8 12 3 3 5-6"/>',
 report: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 16v-4M12 16V8M16 16v-6"/>',
 alert: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/>',
 release: '<path d="m12 3 9 5v9l-9 5-9-5V8l9-5ZM3 8l9 5 9-5M12 13v9M8 5l9 5"/>',
 chevron: '<path d="m9 5 7 7-7 7"/>',
};
const icon = name => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${iconPaths[name] || iconPaths.layers}</svg>`;
$$('[data-icon]').forEach(el => el.innerHTML = icon(el.dataset.icon));
const definitions = [
 ['Data integration','integration','DATA INTEGRATION', 'IT / Data Platform', 'Connect project data with field mapping and scheduled synchronization.'],
 ['Document intelligence','document','DOCUMENT INTELLIGENCE', 'PMO / AI Team', 'Extract, classify and validate document data for structured storage.'],
 ['Approval automation','approval','APPROVAL FLOW', 'PMO / Business Owners', 'Connect business rules and approvals with automated reminders and audit trails.'],
 ['Project reporting','report','REPORT GENERATION', 'PMO / Program Management', 'Bring progress, milestones and risks into automated weekly reports.'],
 ['Risk & alerts','alert','ALERT & NOTIFICATION', 'Quality / Program Management', 'Detect delays and data anomalies, then trigger alerts and follow-up actions.'],
 ['Release & validation','release','RELEASE & VALIDATION', 'IT / Business Teams', 'Validate integrations, complete acceptance testing and launch with monitoring.'],
];
const phaseNames = [['Field mapping & APIs','Sync validation'],['Document classification','Extraction & validation'],['Approval rules','Cross-team validation'],['Report templates','Aggregation & delivery'],['Alert rules','Channel integration'],['Integration & acceptance','Launch & monitoring']];
const example = definitions.flatMap((d,i) => {
 const starts=[2,11,22,33,47,64], lengths=[23,26,27,24,23,18], progress=[100,78,55,30,0,0];
 const startDate=addDays('2026-10-05',starts[i]),endDate=addDays(startDate,lengths[i]);
 const task={id:`example-${i}`,parentId:'',name:d[0],startDate,endDate,progress:progress[i],owner:d[3],notes:d[4]};
 return [task,...phaseNames[i].map((name,j)=>({...task,id:`example-${i}-${j}`,parentId:task.id,name,startDate:addDays(startDate,Math.floor(lengths[i]/2)*j),endDate:j?endDate:addDays(startDate,Math.floor(lengths[i]/2)),progress:Math.max(0,Math.min(100,(progress[i]-j*50)*2))}))];
});
let records=[],revision=null,source=null,loadError=false,exampleMode=true,selectedId=null,canManage=false,monthly=innerWidth<480;
let expanded=new Set(['example-0']);
let timeline={start:dateMs('2026-10-05'),days:84};
let entranceAnimations=[];
let activeHover=null,hoverTimer=null,toastTimer=null;
let planFilterIds=null;
function allTasks(){return exampleMode?example:records}
function visibleTasks(){return allTasks().filter(t=>planFilterIds===null||planFilterIds.includes(t.parentId||t.id))}
function roots(){return visibleTasks().filter(t=>!t.parentId)}
function status(t){return t.progress===100?'Complete':t.progress>0?'In progress':'Planned'}
function stateClass(t){return t.progress===100?'done':t.progress>0?'running':'waiting'}
function rootIndex(t){return allTasks().filter(t=>!t.parentId).findIndex(r=>r.id===(t.parentId||t.id))}
function taskIcon(t){return definitions[Math.max(0,rootIndex(t))%6][1]}
function percent(date){return (dateMs(date)-timeline.start)/DAY/timeline.days*100}
function bar(t){
 const start=percent(t.startDate),width=(dateMs(t.endDate)-dateMs(t.startDate)+DAY)/DAY/timeline.days*100;
 return `<button class="bar ${stateClass(t)}" data-task="${escape(t.id)}" aria-label="${escape(t.name)}, ${status(t)}, ${t.progress}%" style="--start:${start}%;--width:${width}%;--progress:${t.progress}%;--delay:-${Math.max(0,rootIndex(t))*.8}s"><span>${status(t)}${t.parentId?'':` · ${t.progress}%`}</span></button>`;
}
function calculateTimeline(){
 const tasks=visibleTasks();
 if(!tasks.length)return;
 const min=Math.min(...tasks.map(t=>dateMs(t.startDate))),max=Math.max(...tasks.map(t=>dateMs(t.endDate)));
 const first=new Date(min); const weekday=(first.getUTCDay()+6)%7;
 const start=min-weekday*DAY;
 const days=Math.max(28,Math.ceil((max-start+DAY)/DAY/7)*7);
 timeline={start,days};
 const firstLabel=new Date(start).toLocaleDateString('en-US',{timeZone:'UTC',month:'short'}).toUpperCase();
 const lastDate=new Date(start+(days-1)*DAY);
 $('#periodLabel').textContent=`${firstLabel} — ${lastDate.toLocaleDateString('en-US',{timeZone:'UTC',month:'short'}).toUpperCase()} ${lastDate.getUTCFullYear()}`;
 const now=(dateMs(today)-start)/DAY/days;
 $('#today').hidden=now<0||now>1;
 $('#today').style.setProperty('--today',String(now)); $('#today span').textContent=shortDate(today);

}
function renderDates(){
 const header=$('#dates');
 const ticks=[];
 if(monthly){
  let date=new Date(timeline.start);date.setUTCDate(1);
  while(date.getTime()<timeline.start+timeline.days*DAY){
   const start=Math.max(timeline.start,date.getTime());
   const next=Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,1);
   const end=Math.min(next,timeline.start+timeline.days*DAY);
   ticks.push({label:date.toLocaleDateString('en-US',{timeZone:'UTC',month:'short'}).toUpperCase(),position:((start+end)/2-timeline.start)/DAY/timeline.days*100});
   date=new Date(next);
  }
 }else{
  const count=Math.min(innerWidth<480?6:12,Math.ceil(timeline.days/7));
  for(let i=0;i<count;i++){const day=Math.floor(i*timeline.days/count/7)*7; ticks.push({label:shortDate(iso(timeline.start+day*DAY)),position:(i+.5)/count*100})}
 }
 header.innerHTML=ticks.map(t=>`<span class="tick ${monthly?'month-tick':''}" style="left:${t.position}%">${t.label}</span>`).join('');
 if(!reducedMotion)header.animate([{opacity:.2,transform:'translateY(3px)'},{opacity:1,transform:'translateY(0)'}],{duration:400,easing:'ease-out'});
 $('#weeks').classList.toggle('chosen',!monthly);$('#months').classList.toggle('chosen',monthly);
 $('#weeks').setAttribute('aria-pressed',String(!monthly));$('#months').setAttribute('aria-pressed',String(monthly));
}
function renderPlan(){
 hideHover(); calculateTimeline(); renderDates();
 const tasks=visibleTasks(),parents=roots();
 $('#planCaption').textContent=`${parents.length} ${parents.length===1?'workstream':'workstreams'} · ${tasks.length-parents.length} ${tasks.length-parents.length===1?'subtask':'subtasks'}${exampleMode?' · Example plan':''}`;
 $('#rows').innerHTML=parents.map(t=>{
  const children=tasks.filter(c=>c.parentId===t.id),open=expanded.has(t.id);
  return `<div class="task-group" data-group="${escape(t.id)}"><div class="row ${selectedId===t.id?'highlight':''}"><div class="task"><button class="task-toggle" data-toggle="${escape(t.id)}" aria-expanded="${open}" aria-label="${open?'Collapse ':'Expand '}${escape(t.name)} subtasks" ${children.length?'':'disabled'}>${icon('chevron')}</button><span class="task-icon">${icon(taskIcon(t))}</span><button class="task-label" data-task="${escape(t.id)}">${escape(t.name)}</button><span class="percent">${t.progress}%</span></div><div class="track">${bar(t)}</div></div><div class="children ${open?'expanded':''}" data-children="${escape(t.id)}" ${open?'':'inert'}><div class="children-inner">${children.map((c,j)=>`<div class="row child-row" style="--child-delay:${j*.06}s"><div class="task"><button class="task-label" data-task="${escape(c.id)}">${escape(c.name)}</button><span class="percent">${c.progress}%</span></div><div class="track">${bar(c)}</div></div>`).join('')}</div></div></div>`;
 }).join('');
 $('#emptyPlan').hidden=parents.length>0;$('.gantt').hidden=!parents.length;
 $('#emptyPlan h3').textContent=planFilterIds!==null?'No linked workstreams yet.':'Every next chapter starts with a plan.';
 $('#emptyPlan p').textContent=planFilterIds!==null?'Create a workstream in Edit plan, then link it from the tool editor.':'Add your first workstream with Edit plan.';
 $$('[data-toggle]').forEach(b=>b.onclick=()=>{
  const id=b.dataset.toggle,open=!expanded.has(id);if(open)expanded.add(id);else expanded.delete(id);
  b.setAttribute('aria-expanded',String(open));const task=tasks.find(t=>t.id===id);b.setAttribute('aria-label',(open?'Collapse ':'Expand ')+task.name+' subtasks');
  const children=b.closest('.task-group').querySelector('.children');children.inert=!open;children.classList.toggle('expanded',open);if(open)animateBars(children,.05);
 });
 $$('[data-task]').forEach(b=>{
  b.onclick=()=>showDetail(b.dataset.task);
  b.onpointerenter=e=>{if(e.pointerType!=='touch')previewTask(b)};
  b.onpointerleave=scheduleHideHover;b.onfocus=()=>previewTask(b);b.onblur=scheduleHideHover;
 });
 $('#editSelected').hidden=exampleMode||!canManage;
 requestAnimationFrame(()=>window.ScrollTrigger?.refresh());
}
function animateBars(container,delay=0){
 const bars=[...container.querySelectorAll('.bar')];bars.forEach((b,j)=>{b.classList.remove('growing');b.style.setProperty('--entry-delay',delay+j*.045+'s')});void container.offsetWidth;bars.forEach(b=>b.classList.add('growing'));
}
function replay(){
 hideHover();entranceAnimations.forEach(a=>a.cancel());entranceAnimations=[];
 $$('.task-group').forEach((group,i)=>{
  if(!reducedMotion){const a=group.animate([{height:'0px',opacity:0},{height:group.scrollHeight+'px',opacity:1}],{duration:600,delay:i*110,easing:'cubic-bezier(.22,1,.36,1)',fill:'backwards'});entranceAnimations.push(a)}
  animateBars(group,i*.11+.12);
 });
}
function showDetail(id){
 hideHover();selectedId=id;const task=visibleTasks().find(t=>t.id===id),parentId=task?.parentId||id;
 $$('[data-node]').forEach(n=>n.classList.toggle('selected',n.dataset.node===parentId));
 $$('[data-route]').forEach(n=>n.classList.toggle('selected',n.dataset.route===parentId));
 $$('.task-group>.row').forEach(n=>n.classList.toggle('highlight',n.parentElement.dataset.group===parentId));
 $('#detailTitle').textContent=task?.name||'PDC Orchestrator';
 $('#detailText').textContent=task?.notes||'One connected engine for data, intelligent processing and coordinated delivery.';
 $('#detailMeta').innerHTML=task?`${escape(task.startDate)} — ${escape(task.endDate)}<br>${escape(task.owner||'Unassigned')} · ${status(task)} · ${task.progress}%`:`${roots().length} workstreams · ${exampleMode?'Example preview':'Google Sheets connected'}`;
 $('#editSelected').hidden=!task||exampleMode||!canManage;$('#detail').hidden=false;
}
function closeDetail(){ $('#detail').hidden=true;selectedId=null;$$('.selected,.highlight').forEach(n=>n.classList.remove('selected','highlight')); }
function hideHover(){clearTimeout(hoverTimer);$('#hoverCard').hidden=true;activeHover?.removeAttribute('aria-describedby');activeHover=null}
function scheduleHideHover(){hoverTimer=setTimeout(hideHover,140)}
function previewTask(b){
 if(!$('#detail').hidden||$('#editor').open)return;
 clearTimeout(hoverTimer);const t=visibleTasks().find(t=>t.id===b.dataset.task);if(!t)return;
 const card=$('#hoverCard');card.innerHTML=`<span class="hover-status">${status(t)}</span><h3>${escape(t.name)}</h3><div class="hover-meta"><span>${t.startDate} — ${t.endDate}</span><span>${t.progress}%</span></div><div class="hover-progress"><i style="width:${t.progress}%"></i></div><p>${escape(t.owner||'Unassigned')}${t.notes?'<br>'+escape(t.notes):''}</p>`;
 card.hidden=false;const rect=b.getBoundingClientRect(),height=card.offsetHeight;
 card.style.left=Math.max(10,Math.min(innerWidth-card.offsetWidth-10,rect.left+rect.width/2-card.offsetWidth/2))+'px';
 card.style.top=(rect.top-height-12>10?rect.top-height-12:Math.max(10,Math.min(innerHeight-height-10,rect.bottom+10)))+'px';
 activeHover?.removeAttribute('aria-describedby');activeHover=b;b.setAttribute('aria-describedby','hoverCard');
}
$('#hoverCard').onpointerenter=()=>clearTimeout(hoverTimer);$('#hoverCard').onpointerleave=scheduleHideHover;
$('#closeDetail').onclick=closeDetail;
$('#weeks').onclick=()=>{monthly=false;hideHover();renderDates()};$('#months').onclick=()=>{monthly=true;hideHover();renderDates()};$('#replay').onclick=replay;
function toast(message){clearTimeout(toastTimer);$('#toast').textContent=message;$('#toast').classList.add('show');toastTimer=setTimeout(()=>$('#toast').classList.remove('show'),4200)}
function connection(message,type='connected'){$('#planFeedback').hidden=type!=='error';const el=$('#connectionState');el.className='connection-state '+type;el.innerHTML=`<i></i><span>${escape(message)}</span>`}
async function request(method='GET',data){
 const response=await fetch('/api/plan',{method,headers:data?{'Content-Type':'application/json'}:undefined,body:data?JSON.stringify(data):undefined,signal:AbortSignal.timeout(40000)});
 const payload=await response.json();if(!response.ok)throw new Error(payload.error||'Unable to connect to Google Sheets.');return payload;
}
function acceptPlan(payload){
 records=payload.tasks;revision=payload.revision;source=payload.source;loadError=false;exampleMode=records.length===0;
 $('#editorSource').textContent=`${source.title} / ${source.tab}`;
 connection(records.length?`${source.title} / ${source.tab} · Synced`:`${source.title} / ${source.tab} · Empty sheet · example preview`);
 renderPlan();catalog.updatePlans(allTasks(),exampleMode);
}
async function loadPlan(manual=false){
 $('#refresh').disabled=true;
 try{acceptPlan(await request());if(manual){toast('Latest plan loaded from Google Sheets');replay()}}
 catch(e){loadError=true;connection(e.name==='TimeoutError'?'Connection timed out. Please refresh to retry.':e.message,'error');if(manual)toast('Refresh failed. Your current plan is preserved.')}
 finally{$('#refresh').disabled=false}
}
$('#refresh').onclick=()=>loadPlan(true);

// The editor keeps a separate draft. Only Save writes to the shared sheet.
let draft=[],draftId=null,draftRevision=null,dirty=false,saving=false;
const form=$('#taskForm'),editor=$('#editor');
function markDirty(){dirty=true;$('#draftStatus').textContent='Unsaved changes';$('#editorMessage').textContent=''}
function currentDraft(){return draft.find(t=>t.id===draftId)}
function updateList(){
 const ordered=draft.filter(t=>!t.parentId).flatMap(t=>[t,...draft.filter(c=>c.parentId===t.id)]);
 $('#draftList').innerHTML=ordered.map(t=>`<button class="draft-item ${t.parentId?'child':''} ${t.id===draftId?'active':''}" data-draft="${escape(t.id)}" aria-label="Edit ${escape(t.name||'Untitled task')}">${icon(t.parentId?'document':'layers')}<span>${escape(t.name||'Untitled task')}</span></button>`).join('');
 $$('[data-draft]').forEach(b=>b.onclick=()=>{draftId=b.dataset.draft;renderForm();updateList()});
 $('#draftEmpty').hidden=draft.length>0;
 form.hidden=!currentDraft();$('#savePlan').disabled=saving||revision===null;
}
function renderForm(){
 closeCalendar();const t=currentDraft();form.hidden=!t;if(!t)return;
 $('#formType').textContent=t.parentId?'SUBTASK':'WORKSTREAM';
 $('#taskName').value=t.name;$('#startDate').value=t.startDate;$('#endDate').value=t.endDate;
 $('#progressValue').value=t.progress;$('#progressRange').value=t.progress;$('#progressRange').style.setProperty('--value',t.progress+'%');
 $('#owner').value=t.owner;$('#notes').value=t.notes;$('#addChild').hidden=!!t.parentId;
}
let editorReturnFocus;
function openEditor(id){
 if(!canManage)return;
 editorReturnFocus=document.activeElement;
 hideHover();closeDetail();draft=structuredClone(records);draftRevision=revision;dirty=false;draftId=draft.some(t=>t.id===id)?id:draft[0]?.id||null;
 $('#draftStatus').textContent='Changes sync when saved';$('#editorMessage').textContent=revision===null?'Google Sheets is not connected. Close this window and refresh to retry.':'';
 $('#saveLabel').textContent='Save to Google Sheets';updateList();renderForm();editor.showModal();
}
function dismissEditor(){if(saving)return;closeCalendar();editor.close();editorReturnFocus?.focus({preventScroll:true})}
$('#editPlan').onclick=()=>openEditor();$('#editSelected').onclick=()=>openEditor(selectedId);
$('#closeEditor').onclick=dismissEditor;$('#cancelEditor').onclick=dismissEditor;
editor.addEventListener('cancel',e=>{e.preventDefault();if(!$('#calendar').hidden){closeCalendar();return}dismissEditor()});
function newTask(parentId=''){
 const parent=draft.find(t=>t.id===parentId);
 const t={id:crypto.randomUUID(),parentId,name:parent?'New subtask':'New workstream',startDate:parent?.startDate||today,endDate:parent?.endDate||addDays(today,14),progress:0,owner:parent?.owner||'',notes:''};
 draft.push(t);draftId=t.id;markDirty();updateList();renderForm();$('#taskName').focus();$('#taskName').select();
}
$('#addTask').onclick=()=>newTask();$('#addFirst').onclick=()=>newTask();$('#addChild').onclick=()=>newTask(draftId);
$('#useExample').onclick=()=>{draft=structuredClone(example);draftId=draft[0].id;markDirty();updateList();renderForm()};
$('#removeTask').onclick=()=>{const removed=draftId;draft=draft.filter(t=>t.id!==removed&&t.parentId!==removed);draftId=draft[0]?.id||null;markDirty();updateList();renderForm()};
const fields={taskName:'name',startDate:'startDate',endDate:'endDate',owner:'owner',notes:'notes'};
Object.entries(fields).forEach(([id,key])=>$('#'+id).addEventListener('input',()=>{const t=currentDraft();if(!t)return;t[key]=$('#'+id).value;markDirty();if(key==='name'){const b=$$('[data-draft]').find(b=>b.dataset.draft===draftId);b.querySelector('span').textContent=t.name||'Untitled task';b.setAttribute('aria-label','Edit '+(t.name||'Untitled task'))}}));
function updateProgress(input){const t=currentDraft();if(!t)return;const n=input.value===''?NaN:Number(input.value);t.progress=n;const other=input.id==='progressRange'?$('#progressValue'):$('#progressRange');other.value=Number.isFinite(n)?n:0;$('#progressRange').style.setProperty('--value',Math.max(0,Math.min(100,n||0))+'%');markDirty()}
$('#progressRange').oninput=e=>updateProgress(e.target);$('#progressValue').oninput=e=>updateProgress(e.target);
form.onsubmit=e=>e.preventDefault();
function validateDraft(){
 for(const t of draft){
  if(!t.name.trim())return 'Please name every task.';
  if(!validDate(t.startDate)||!validDate(t.endDate))return `Dates for ${t.name} must use YYYY-MM-DD.`;
  if(t.startDate>t.endDate)return `The end date for ${t.name} cannot precede its start date.`;
  if(!Number.isInteger(t.progress)||t.progress<0||t.progress>100)return 'Progress must be an integer from 0 to 100.';
  if(t.parentId){const p=draft.find(p=>p.id===t.parentId);if(t.startDate<p.startDate||t.endDate>p.endDate)return `Dates for ${t.name} must fall within ${p.name}.`}
 }
 return '';
}
$('#savePlan').onclick=async()=>{
 const error=validateDraft();if(error){$('#editorMessage').textContent=error;return}
 saving=true;$('#savePlan').disabled=true;$('#saveLabel').textContent='Saving and verifying…';$('#editorMessage').textContent='';
 // Lock draft controls while this exact snapshot is being persisted.
 const controls=[...editor.querySelectorAll('button,input,textarea')];const previousDisabled=controls.map(c=>c.disabled);controls.forEach(c=>c.disabled=true);
 try{
  const payload=await request('PUT',{tasks:draft,revision:draftRevision});
  acceptPlan(payload);dirty=false;editor.close();closeCalendar();editorReturnFocus?.focus({preventScroll:true});toast('Saved and verified in Google Sheets');replay();
 }catch(e){$('#editorMessage').textContent=e.name==='TimeoutError'?'Save timed out. Your changes may have reached the sheet. Keep your draft and refresh to check.':e.message}
 finally{saving=false;controls.forEach((c,i)=>c.disabled=previousDisabled[i]);$('#savePlan').disabled=revision===null;$('#saveLabel').textContent='Save to Google Sheets'}
};
// Date picker uses the same soft material as the editor and supports typing dates.
let calendarTarget=null,calendarMonth=null;
function closeCalendar(){const pop=$('#calendar');pop.hidden=true;calendarTarget=null}
function renderCalendar(){
 const selected=$('#'+calendarTarget).value,date=new Date(calendarMonth),year=date.getUTCFullYear(),month=date.getUTCMonth();
 const offset=(new Date(Date.UTC(year,month,1)).getUTCDay()+6)%7;
 const start=Date.UTC(year,month,1-offset);
 $('#calendar').innerHTML=`<div class="calendar-head"><button type="button" id="previousMonth" aria-label="Previous month">‹</button><span>${new Date(calendarMonth).toLocaleDateString('en-US',{month:'long',year:'numeric',timeZone:'UTC'})}</span><button type="button" id="nextMonth" aria-label="Next month">›</button></div><div class="calendar-week">${['M','T','W','T','F','S','S'].map(d=>`<span>${d}</span>`).join('')}</div><div class="calendar-grid">${Array.from({length:42},(_,i)=>{const value=iso(start+i*DAY),day=new Date(start+i*DAY);return `<button type="button" data-date="${value}" class="${day.getUTCMonth()!==month?'outside ':''}${value===selected?'selected':''}" aria-label="${value}" aria-pressed="${value===selected}">${day.getUTCDate()}</button>`}).join('')}</div><button type="button" class="calendar-today" id="pickToday">Today · ${today}</button>`;
 $('#previousMonth').onclick=()=>{calendarMonth=Date.UTC(year,month-1,1);renderCalendar()};$('#nextMonth').onclick=()=>{calendarMonth=Date.UTC(year,month+1,1);renderCalendar()};
 $$('[data-date]').forEach(b=>b.onclick=()=>chooseDate(b.dataset.date));$('#pickToday').onclick=()=>chooseDate(today);
}
function chooseDate(value){const input=$('#'+calendarTarget);input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}));closeCalendar();input.focus()}
$$('.calendar-trigger').forEach(b=>b.onclick=()=>{
 if(calendarTarget===b.dataset.for&&!$('#calendar').hidden){closeCalendar();return}
 calendarTarget=b.dataset.for;const value=$('#'+calendarTarget).value;const d=new Date(validDate(value)?value:today);calendarMonth=Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),1);renderCalendar();
 const pop=$('#calendar');pop.hidden=false;const rect=b.getBoundingClientRect(),editorRect=editor.getBoundingClientRect();
 // A fixed child of a dialog is viewport-positioned; clamp to the viewport and dialog.
 pop.style.left=Math.max(editorRect.left+8,Math.min(editorRect.right-pop.offsetWidth-8,rect.right-pop.offsetWidth))+'px';
 pop.style.top=(rect.bottom+pop.offsetHeight+12<editorRect.bottom?rect.bottom+8:Math.max(editorRect.top+8,rect.top-pop.offsetHeight-8))+'px';
});
editor.addEventListener('pointerdown',e=>{if(!e.target.closest('#calendar,.calendar-trigger'))closeCalendar()});
editor.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('#calendar').hidden){e.preventDefault();e.stopPropagation();closeCalendar()}});
addEventListener('scroll',()=>{hideHover();closeCalendar()},true);addEventListener('resize',()=>{hideHover();closeCalendar();renderDates()});
addEventListener('keydown',e=>{if(e.key==='Escape'&&!editor.open){hideHover();closeDetail()}});
addEventListener('beforeunload',e=>{if(editor.open&&dirty){e.preventDefault();e.returnValue=''}});
renderPlan();
const catalog=initCatalog({icon,onPermission(allowed){canManage=allowed;$('#editSelected').hidden=!allowed||exampleMode},onPlanFilter(ids,name){planFilterIds=ids;if(ids)ids.forEach(id=>expanded.add(id));$('#planToolTitle').textContent=name?name+' · Delivery plan':'Delivery roadmap';renderPlan()}});
catalog.updatePlans(allTasks(),exampleMode);
const observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){replay();observer.disconnect()}},{threshold:.15});observer.observe($('.plan'));
loadPlan();

// Native scrolling with a quiet transition from the collection into delivery.
if (window.gsap && window.ScrollTrigger) {
 gsap.registerPlugin(ScrollTrigger);
 gsap.matchMedia().add('(prefers-reduced-motion: no-preference)', () => {
  gsap.to('.showcase-atmosphere',{y:100,ease:'none',scrollTrigger:{trigger:'.catalog-section',start:'top top',end:'bottom top',scrub:1}});
  gsap.from('.chapter-heading',{y:45,autoAlpha:0,ease:'none',scrollTrigger:{trigger:'.delivery-section',start:'top 95%',end:'top 55%',scrub:0.6}});
  gsap.from('.plan',{y:55,autoAlpha:0.35,ease:'none',scrollTrigger:{trigger:'.delivery-section',start:'top 85%',end:'top 30%',scrub:0.65}});
 });
 document.fonts.ready.then(()=>ScrollTrigger.refresh());
}
document.querySelectorAll('[data-delivery-link]').forEach(a=>a.onclick=e=>{e.preventDefault();$('#delivery').scrollIntoView({behavior:reducedMotion?'instant':'smooth',block:'start'})});
