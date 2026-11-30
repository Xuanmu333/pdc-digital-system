import assert from "node:assert/strict";
import test from "node:test";
import {emptyDraft,joinRows,normalizeRow,projectCatalog,requirementDate,requirementMetrics,validDraft} from "../src/lib/new-requirement.ts";

test("fiscal months use request date; status and requester distributions include every requirement",()=>{
  const rows=[
    ["2025-04-01","SW","Pending"],["2026-03-31","","Ongoing"],["2026-04-01","PM","Pending"],
    ["2026-04-30","PM","Cancel"],["2026-05-01","CXD","Landing"],["2027-03-31","RD","Ongoing"],
    ["2027-04-01","SW","Pending"],["2026-04-31","GPM","Pending"]
  ].map(([date,from,status],i)=>({...emptyDraft,id:String(i),date,from,status,Tech:"Note",Cost:"Note",due:"2026-04-01"}));
  const a=requirementMetrics(rows,"2026-04-01"),b=requirementMetrics(rows,"2026-03-31");
  assert.deepEqual([a.start,a.end,a.fiscal,b.start,b.end,b.fiscal],["2026-04-01","2027-03-31",4,"2025-04-01","2026-03-31",2]);
  assert.deepEqual(a.months,[2,1,0,0,0,0,0,0,0,0,0,1]);
  assert.deepEqual(Object.fromEntries(a.byStatus),{Pending:4,Ongoing:2,Landing:1,Cancel:1});
  assert.deepEqual(a.byStatus,b.byStatus);
  assert.deepEqual(requirementMetrics([{...rows[0],date:"",status:""}],"2026-11-12").byStatus.at(-1),["Not recorded",1]);
  assert.deepEqual(Object.fromEntries(a.byRequester),{SW:2,PM:2,GPM:1,CXD:1,RD:1,"Not recorded":1});
  assert.equal(requirementMetrics([],"2027-01-01").fiscal,0);
});
test("Roadmap filter metadata uses the placed project's launch month rather than its name",()=>{
  const rows=[["project_id","project_name","design_team","product_family"],["p","Example_24","Inhouse","Moto G"],["q","Archive","",""]];
  const c=projectCatalog(rows,[["entry_id","project_id"],["e","p"]],[["launch_month"],["2027-03"]]);
  assert.deepEqual(c.metadata.get("p"),{designTeam:"Inhouse",productFamily:"Moto G",launchYear:"2027"});
  assert.equal(c.metadata.get("q").launchYear,"");
});

test("migration distinguishes partial dates, zero, explicit N/A and absent assessments",()=>{
  const {parent,impacts}=normalizeRow("a",["9/22","P","PM","Change","N/A","","0","","Later","Follow up","Cancel","TBD"]);
  assert.deepEqual(impacts,[["a","Tech","N/A"],["a","Cost","0"],["a","Resource","Later"]]);
  const [r]=joinRows([parent],impacts);
  assert.equal(r.date,"2026-09-22");assert.equal(r.due,"TBD");assert.equal(r.Schedule,"");assert.equal(r.status,"Cancel");
  assert.equal(joinRows([[...parent.slice(0,6),25569,1,""]],[])[0].date,"1970-01-01");
});
test("reject duplicate and orphaned assessment keys",()=>{
  const {parent,impacts}=normalizeRow("a",["10/23","P","","Test","N/A","","","","","","Pending",""]);
  assert.throws(()=>joinRows([],impacts));assert.throws(()=>joinRows([parent],[...impacts,...impacts]));
});
test("new requirements need a project ID, description, valid date and known status",()=>{
  const d={...emptyDraft,projectId:"id-p",from:"SW",description:"Review",date:"2028-02-29",due:"TBD"};
  assert.ok(validDraft(d));
  assert.ok(validDraft({...d,status:"Cancel"}));
  assert.equal(validDraft({...d,status:"Cancelled"}),false);
  assert.equal(joinRows([["id","p","SW","review","","Cancelled"]],[])[0].status,"Cancel");
  assert.deepEqual(Object.fromEntries(requirementMetrics(["Cancel","Cancelled"].map(status=>({...d,status})),d.date).byStatus),{Pending:0,Ongoing:0,Landing:0,Cancel:2});
  assert.ok(validDraft({...d,due:"2028-03-01"}));
  for(const key of ["projectId","from","description","status","date","due"])assert.equal(validDraft({...d,[key]:""}),false);
  assert.equal(validDraft({...d,date:"TBD"}),false);
  assert.throws(()=>normalizeRow("a",["TBD"]));
  for(const from of ["SW","PM","GPM","CXD","RD"])assert.ok(validDraft({...d,from}));
  for(const from of ["","Other","sw"])assert.equal(validDraft({...d,from}),false);
  assert.deepEqual(requirementDate("/"),["",""]);assert.deepEqual(requirementDate("10/23"),requirementDate("2026-10-23"));
  assert.throws(()=>requirementDate("2/29"));assert.deepEqual(requirementDate("TBD"),["","TBD"]);
  for(const patch of [{date:"2027-02-29"},{due:"11/25"},{status:"Unknown"},{program:"P",projectId:""},{description:""},{Tech:123}])assert.equal(validDraft({...d,...patch}),false);
});
test("options are keyed by ID, reflect renames, and exclude unplaced projects",()=>{
  const {options,names}=projectCatalog([["project_id","project_name"],["id1","Renamed"],["id2","Archive"]],[["entry_id","project_id"],["row","id1"],["row2","id1"]]);
  assert.deepEqual(options,[{value:"id1",label:"Renamed"}]);assert.equal(names.get("id2"),"Archive");
});
