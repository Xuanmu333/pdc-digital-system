import {test} from "node:test";
import assert from "node:assert/strict";
import {registerHooks} from "node:module";

const mock=code=>"data:text/javascript,"+encodeURIComponent(code);
const hook=registerHooks({resolve(name,ctx,next){
  if(name==="@/lib/access-approval")return next(mock('export const isAdministrationOwner=email=>email==="owner"'),ctx);
  if(name==="@/lib/auth-guard")return next(mock("export const requireViewer=id=>globalThis.tpmGuard(id)"),ctx);
  if(name==="@/lib/function-data-sheets")return next(mock("export const getFunctionSheets=()=>({spreadsheets:{values:globalThis.tpmValues,...globalThis.tpmMoves}})"),ctx);
  if(name==="@/lib/tpm-layout-store")return next(new URL("../src/lib/tpm-layout-store.ts",import.meta.url).href,ctx);
  if(name==="@/lib/tpm-workspace")return next(new URL("../src/lib/tpm-workspace.ts",import.meta.url).href,ctx);
  return next(name,ctx);
}});
const {GET,POST}=await import("../src/app/api/tpm-workspace/route.ts");
hook.deregister();
const post=body=>POST(new Request("http://localhost/api/tpm-workspace",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}));
test("TPM requires approval, scopes personal writes to the session, and reserves shared changes for the owner",async()=>{
  let role=null,reads=0;
  const saved=[],updates=[],icon="data:image/jpeg;base64,/9j/abcA";
  globalThis.tpmGuard=id=>{
    assert.equal(id,"function-tpm");
    return role?{ok:true,session:{email:role==="owner"?"owner":"alice",canEdit:role!=="view"}}:{ok:false,response:new Response(null,{status:403})};
  };
  globalThis.tpmValues={batchGet(){reads++;return {data:{valueRanges:[
    {values:[["entry_id","category","name","url","icon_thumbnail"],["one","daily","One","/one",icon]]},
    {values:[["user_email","entry_id","is_pinned"],["bob","one","TRUE"]]},
    {values:[["user_email","entry_id","sort_order","rope_position","work_x","work_y"],["bob","one","0","0.5",".25",".6"]]}
  ]}}},append:async args=>saved.push(...args.requestBody.values),update:async args=>updates.push(args)};
  const names=["tpm_entries","tpm_shortcuts","tpm_layout"];
  const tables=globalThis.tpmValues.batchGet().data.valueRanges.map(r=>r.values);
  reads=0;
  const lookups=[],batches=[];
  globalThis.tpmMoves={get:async({ranges})=>{
    lookups.push(ranges);
    return {data:{sheets:names.flatMap((title,sheetId)=>{
      const selected=ranges.filter(r=>r.startsWith(title+"!"));
      if(!selected.length)return [];
      return [{properties:{title,sheetId},data:selected.map(r=>{
        const [,first,endCol,last]=r.match(/!A(\d+):([A-H])(\d*)$/);
        return {startRow:+first-1,rowData:tables[sheetId].slice(+first-1,last?+last:undefined).map(row=>({
          values:row.slice(0,endCol.charCodeAt()-64).map(v=>({formattedValue:String(v)}))
        }))};
      })}];
    })}};
  },batchUpdate:async({requestBody:{requests}})=>{
    batches.push(requests);
    for(const {appendCells,updateCells} of requests){
      const cmd=appendCells||updateCells;
      const vals=cmd.rows[0].values.map(v=>Object.values(v.userEnteredValue)[0]);
      if(appendCells)tables[cmd.sheetId].push(vals);
      else tables[cmd.start.sheetId][cmd.start.rowIndex].splice(cmd.start.columnIndex,vals.length,...vals);
    }
    return {};
  }};
  try{
    assert.equal((await GET()).status,403);
    role="view";
    for(const action of ["save","delete"])assert.equal((await post({action})).status,403);
    assert.equal(reads,0);
    const view=await (await GET()).json();
    assert.deepEqual(view.workPositions,{});
    for(const action of ["layout","place","position","pin","order"])assert.equal((await post({action})).status,403);
    role="edit";
    for(const action of ["save","delete"])assert.equal((await post({action,email:"owner"})).status,403);
    assert.equal((await post({action:"place",email:"bob",id:"one",x:.7,y:.8})).status,200);
    assert.deepEqual(tables[2].at(-1),["alice","one","","",.7,.8]);
    assert.ok(!lookups.at(-1).some(r=>r.includes("shortcuts")||r.includes("!A:E")||r.includes("!A2:F")));
    assert.deepEqual([view.pins,view.order,view.positions],[[],[],{}]);
    assert.equal((await post({action:"order",email:"bob",ids:["one"]})).status,200);
    assert.deepEqual(saved.pop(),["alice","one",0,""]);
    assert.equal((await post({action:"pin",email:"bob",id:"one",pinned:true})).status,200);
    assert.deepEqual(tables[1].at(-1),["alice","one",true]);
    assert.equal((await post({action:"position",id:"one",slot:.5})).status,200);
    const count=batches.length;
    assert.equal((await post({action:"pin",id:"one",pinned:false,x:.25,y:.75})).status,200);
    assert.equal(batches.length,count+1);
    assert.equal(batches.at(-1).length,2);
    assert.deepEqual(tables[2].at(-1),["alice","one","",.5,.25,.75]);
    assert.equal((await post({action:"position",id:"one",slot:.3})).status,400);
    assert.equal((await post({action:"pin",id:"one",pinned:true,slot:.8})).status,200);
    assert.equal(batches.at(-1).length,2);
    assert.equal(tables[2].at(-1)[3],.8);
    assert.equal(tables[1].at(-1)[2],true);
    assert.deepEqual(tables[2][1],["bob","one","0","0.5",".25",".6"]);
    // A manual row insertion must never redirect Alice's write to another owner.
    tables[2].splice(2,0,["other","one"]);
    assert.equal((await post({action:"place",id:"one",x:.3,y:.4})).status,200);
    assert.deepEqual(tables[2][2],["other","one"]);
    assert.deepEqual(tables[2][3].slice(4),[.3,.4]);
    const writes=batches.length;
    assert.equal((await post({action:"pin",id:"one",pinned:true,slot:1.1})).status,400);
    assert.equal((await post({action:"place",id:"missing",x:0,y:0})).status,400);
    assert.equal(batches.length,writes);
    const changes=[{id:"one",pinned:false,x:.2,y:.6},{id:"suggested:requirements",pinned:true,slot:.75}];
    assert.equal((await post({action:"layout",changes:[...changes,{id:"missing",slot:1}]})).status,400);
    assert.equal((await post({action:"layout",changes:[{id:"one",x:2,y:.5}]})).status,400);
    assert.equal(batches.length,writes);
    const lookupsBefore=lookups.length;
    const saveLayout=()=>post({action:"layout",email:"bob",changes});
    assert.equal((await saveLayout()).status,200);
    assert.equal(batches.length,writes+1);
    assert.equal(lookups.length,lookupsBefore+1);
    assert.deepEqual(tables[2][1],["bob","one","0","0.5",".25",".6"]);
    assert.deepEqual(tables[2][3].slice(4),[.2,.6]);
    assert.deepEqual(tables[1].at(-1),["alice","suggested:requirements",true]);
    assert.equal((await saveLayout()).status,200);
    assert.equal(batches.length,writes+1,"retry must not duplicate entries");
    const drop={id:"one",drop:{x:.32,y:.88}};
    assert.equal((await post({action:"layout",changes:[drop]})).status,200);
    assert.deepEqual(tables[2][0].slice(6),["drop_x","drop_y"]);
    assert.deepEqual(tables[2][3].slice(4),[.2,.6,.32,.88]);
    assert.equal((await post({action:"layout",changes:[{id:"one",drop:null}]})).status,200);
    assert.deepEqual(tables[2][3].slice(4),[.2,.6,"",""]);
    role="owner";
    assert.equal((await post({action:"save",group:"daily",name:"Two",url:"/two"})).status,200);
    assert.equal(saved.pop()[2],"Two");
    const edit=await post({action:"save",id:"one",group:"daily",name:"Updated",url:"/updated"});
    assert.equal(edit.status,200);
    assert.equal(updates[0].range,"tpm_entries!A2");
    assert.deepEqual(updates[0].requestBody.values,[["one","daily","Updated","/updated"]]);
    assert.deepEqual((await edit.json()).workspace.links.find(l=>l.id==="one"),{id:"one",group:"daily",name:"Updated",url:"/updated",icon});
    assert.equal((await post({action:"save",id:"removed",group:"daily",name:"Old",url:"/old"})).status,409);
    assert.equal(saved.length,0);
    for(const id of ["suggested:weekly","suggested:requirements"]){
      const url="/custom-"+id.slice(10);
      const res=await post({action:"save",id,group:"daily",name:"Renamed",url});
      assert.equal(res.status,200);
      assert.deepEqual(saved.pop(),[id,"daily","Renamed",url]);
      const {workspace}=await res.json();
      assert.deepEqual(workspace.links.filter(l=>l.id===id),[{id,group:"daily",name:"Renamed",url}]);
    }
    assert.equal((await post({action:"save",id:"suggested:unknown",group:"daily",name:"Unknown",url:"/unknown"})).status,409);
  }finally{delete globalThis.tpmGuard;delete globalThis.tpmValues;delete globalThis.tpmMoves;}
});
