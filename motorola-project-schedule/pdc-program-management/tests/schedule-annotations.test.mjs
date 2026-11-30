import assert from 'node:assert/strict';
import {test} from 'node:test';
import {registerHooks} from 'node:module';
const hook=registerHooks({resolve(s,c,next){if(s.startsWith('.')&&!/\.[a-z]+$/i.test(s))return next(s+'.ts',c);return next(s,c);}});
const model=await import('../src/lib/schedule-generator-model.ts');
const {saveAnnotation,removeAnnotation,annotationLines,annotationLayout,saveShape,removeShape}=await import('../src/lib/schedule-annotations.ts');
const {copyTimeline,pasteTimeline,setTimelineVisibility}=await import('../src/lib/schedule-timeline-copy.ts');
hook.deregister();
function fixture(){return model.readPlan({timelines:[{id:'main',name:'Main',isMain:true,milestones:[{id:'pcl',name:'PCL',date:'2026-01-01'}]},{id:'other',name:'Other',milestones:[]}],holidays:[],settings:{}});}
const note={id:'note1',timelineId:'main',date:'2026-02-01',offsetY:20,text:'Reason for schedule change\n等待验证'};
test('annotations save, reload, move, edit and delete without touching milestone dates or dependencies',()=>{
 const before=fixture(), plan=saveAnnotation(before,note);
 assert.equal(before.generator.annotations,undefined);
 assert.deepEqual(model.readPlan(JSON.parse(model.serializePlan(plan))).generator.annotations,[note]);
 const moved=saveAnnotation(plan,{...note,timelineId:'other',date:'2026-03-01',offsetY:60,text:'Updated'});
 assert.deepEqual(moved.timelines,before.timelines);assert.deepEqual(moved.generator.connections,before.generator.connections);
 assert.equal(moved.generator.annotations.length,1);assert.equal(moved.generator.annotations[0].text,'Updated');
 assert.deepEqual(removeAnnotation(moved,'note1').generator.annotations,[]);
 assert.deepEqual(plan.generator.annotations,[note]);
});
test('timeline hiding preserves annotations, copies own independent annotations and deletion cleans them up',()=>{
 const plan=saveAnnotation(fixture(),note),hidden=setTimelineVisibility(plan,'main',false);
 assert.deepEqual(model.readPlan(JSON.parse(model.serializePlan(hidden))).generator.annotations,[note]);
 const result=pasteTimeline(plan,copyTimeline(plan,'main')),copied=result.plan.generator.annotations.find(a=>a.id!==note.id);
 assert.ok(copied);assert.equal(copied.timelineId,result.id);assert.equal(copied.text,note.text);
 const changed=saveAnnotation(result.plan,{...copied,text:'Independent note'});assert.equal(changed.generator.annotations[0].text,note.text);
 assert.deepEqual(model.removeTimeline(changed,result.id).generator.annotations,[note]);
});
test('invalid annotation payloads are rejected and SVG text wrapping preserves all content',()=>{
 for(const data of [{...note,text:'  '},{...note,text:'a'.repeat(1001)},{...note,date:'2026-02-30'},{...note,timelineId:'missing'},{...note,offsetY:NaN}])assert.throws(()=>saveAnnotation(fixture(),data));
 for(const data of [{...note,text:8},{...note,date:'bad'},{...note,timelineId:'missing'},{...note,offsetY:Infinity}])assert.throws(()=>model.readPlan({...fixture(),generator:{version:1,connections:[],annotations:[data]}}));
 const text='很长的中文注释'.repeat(20)+' <script> & "quoted"';assert.equal(annotationLines(text).join(''),text);
 assert.deepEqual(annotationLines('first\n\nlast'),['first','','last']);
});
test('text typography and border styles persist, wrapping follows font size, and unsafe style values are rejected',()=>{
 const styled={...note,style:{fontColor:'#3566a8',backgroundColor:'#fff2df',fontSize:24,fontWeight:700,italic:true,align:'center',borderColor:'#b45b55',borderWidth:3,borderLineType:'dashed'}};
 const saved=saveAnnotation(fixture(),styled);assert.deepEqual(model.readPlan(JSON.parse(model.serializePlan(saved))).generator.annotations[0],styled);
 assert.ok(annotationLayout({...styled,text:'中文长文本'.repeat(10)}).height>annotationLayout({...note,text:'中文长文本'.repeat(10)}).height);
 for(const style of [{fontColor:'url(bad)'},{backgroundColor:'url(bad)'},{backgroundColor:'red'},{borderColor:'red'},{fontSize:0},{fontSize:Infinity},{fontWeight:900},{italic:'yes'},{align:'bad'},{borderWidth:-1},{borderLineType:'bad'}])assert.throws(()=>saveAnnotation(fixture(),{...note,style}));
});
test('resized transparent text boxes retain size through reload and independent timeline copies',()=>{
 const annotation={...note,width:360,height:150,style:{borderLineType:'none'}},source=fixture(),saved=saveAnnotation(source,annotation);
 assert.deepEqual(model.readPlan(JSON.parse(model.serializePlan(saved))).generator.annotations,[annotation]);
 const copied=pasteTimeline(saved,copyTimeline(saved,'main')).plan.generator.annotations[1];
 assert.equal(copied.width,360);assert.equal(copied.height,150);assert.equal(copied.style.borderLineType,'none');
 assert.equal(annotationLayout(annotation).width,360);assert.equal(annotationLayout(annotation).height,150);
 assert.ok(annotationLayout({...annotation,width:80,height:40,text:'Long comment '.repeat(20)}).height>40);
 assert.ok(annotationLayout({...annotation,width:80}).lines.length>annotationLayout(annotation).lines.length);
 for(const size of [{width:0},{width:Infinity},{width:'300'},{height:39},{height:NaN},{height:2001}]){
  assert.throws(()=>saveAnnotation(source,{...note,...size}));
  assert.throws(()=>model.readPlan({...source,generator:{...source.generator,annotations:[{...note,...size}]}}));
 }
 assert.equal(source.generator.annotations,undefined);
});
test('rectangle frames persist, remain independent of milestones, copy only inside one timeline, and clean up on deletion',()=>{
 const source=fixture(),shape={id:'frame',from:{timelineId:'main',date:'2026-01-01',offsetY:15},to:{timelineId:'main',date:'2026-02-01',offsetY:150},style:{borderColor:'#b45b55',borderWidth:4,borderLineType:'dotted'}};
 const plan=saveShape(source,shape);assert.equal(source.generator.shapes,undefined);assert.deepEqual(plan.timelines,source.timelines);
 assert.deepEqual(model.readPlan(JSON.parse(model.serializePlan(plan))).generator.shapes,[shape]);
 const copied=pasteTimeline(plan,copyTimeline(plan,'main')),copy=copied.plan.generator.shapes.find(item=>item.id!=='frame');assert.ok(copy);assert.equal(copy.from.timelineId,copied.id);assert.deepEqual(copy.style,shape.style);
 assert.deepEqual(model.removeTimeline(copied.plan,copied.id).generator.shapes,[shape]);
 const cross=saveShape(plan,{...shape,id:'cross',to:{...shape.to,timelineId:'other'}});assert.equal(copyTimeline(cross,'main').shapes.length,1);assert.equal(model.removeTimeline(cross,'other').generator.shapes.length,1);
 assert.deepEqual(removeShape(plan,'frame').generator.shapes,[]);
 for(const invalid of [{...shape,from:{...shape.from,timelineId:'missing'}},{...shape,to:{...shape.to,date:'bad'}},{...shape,style:{borderWidth:Infinity}}])assert.throws(()=>saveShape(plan,invalid));
 assert.throws(()=>model.readPlan({...plan,generator:{...plan.generator,shapes:[shape,shape]}}));
});
test('frames retain anchors in the interval below a timeline without expanding text annotation limits',()=>{
 const source=fixture(),shape={id:'extended',from:{timelineId:'main',date:'2026-01-01',offsetY:20},to:{timelineId:'other',date:'2026-02-01',offsetY:320}};
 const saved=saveShape(source,shape),reloaded=model.readPlan(JSON.parse(model.serializePlan(saved)));
 assert.equal(reloaded.generator.shapes[0].to.offsetY,320);
 assert.equal(saveShape(source,{...shape,to:{...shape.to,offsetY:9999}}).generator.shapes[0].to.offsetY,340);
 assert.equal(saveAnnotation(source,{...note,offsetY:320}).generator.annotations[0].offsetY,160);
 assert.deepEqual(reloaded.timelines,source.timelines);
});
