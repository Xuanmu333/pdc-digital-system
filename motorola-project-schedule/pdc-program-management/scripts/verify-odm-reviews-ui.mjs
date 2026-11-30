// Browser-only fixtures: no production score or supplier writes.
import "./lib/pdc-maintenance-env.mjs";
import assert from "node:assert/strict";
import {mkdir} from "node:fs/promises";
import {pathToFileURL} from "node:url";
import {google} from "googleapis";
import {ODM_BOOK,TABLES,emptyReview,calculateReview,periodLabel} from "../src/lib/odm-reviews.ts";
import {definitionKeys,installedInitialRules} from "./lib/odm-review-template.mjs";
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:"playwright");
const api=google.sheets({version:"v4",auth:new google.auth.GoogleAuth({scopes:["https://www.googleapis.com/auth/spreadsheets.readonly"]})});
const {data}=await api.spreadsheets.values.batchGet({spreadsheetId:ODM_BOOK,ranges:definitionKeys.map(k=>TABLES[k].name),valueRenderOption:"UNFORMATTED_VALUE"},{timeout:25000,retry:false});
const rules=installedInitialRules(Object.fromEntries(definitionKeys.map((k,i)=>[k,data.valueRanges[i].values])));
const projects=[{value:"project-a",label:"Project Alpha"},{value:"project-b",label:"Project Beta"}];
const suppliers=[{id:"supplier-a",name:"Demo supplier",active:true}];
function draft(type){const d=emptyReview(type,rules,"2026-11-18");return {...d,supplierId:"supplier-a",projectIds:["project-a"],sw:type==="QBR"?86:null,scores:d.scores.map(s=>({...s,pd:82,sw:type==="MTR"?88:null})),qbr:d.qbr.map(s=>({...s,score:90}))};}
const browser=await chromium.launch({headless:true,...(process.env.CHROME_EXECUTABLE?{executablePath:process.env.CHROME_EXECUTABLE}:{})});
try{
  const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[],writes=[];page.setDefaultTimeout(12000);
  page.on("pageerror",e=>errors.push(e.message));
  let entries=false,canEdit=true;
  await page.route("**/api/**",async route=>{
    const u=new URL(route.request().url());let body={};
    if(u.pathname==="/api/me")body={email:"qa@example.invalid",canAccess:true,canEdit,accessiblePages:["function-tpm","function-odm-reviews"],role:"viewer",grantedPermissions:{"function-odm-reviews":canEdit?"edit":"view"}};
    else if(u.pathname==="/api/auth/session")body={user:{email:"qa@example.invalid"}};
    else if(u.pathname==="/api/odm-reviews"){
      if(route.request().method()!=="GET"){writes.push(route.request().postDataJSON());body={ok:true,id:"mock-review",revision:"mock-revision"};}
      else{const type=u.searchParams.get("type")||"MTR",d=draft(type),result=calculateReview(d,rules);body=u.searchParams.has("id")?{review:{...d,id:"mock-review",revision:"mock-revision"},rules}:{rules,suppliers,projects,periods:entries?[d.period]:[],entries:entries?[{...d,id:"mock-review",...result,rank:1}]:[],count:entries?1:0,completed:entries?1:0,page:1,pages:1,canEdit};}
    }
    await route.fulfill({json:body});
  });
  await mkdir("design-qa-assets/odm-reviews",{recursive:true});
  await page.goto((process.env.PDC_QA_ORIGIN||"http://localhost:3000")+"/function/tpm/odm-reviews");
  await page.getByText("No MTR reviews yet").waitFor();
  await page.getByRole("button",{name:"Scoring settings",exact:true}).click();
  await page.getByRole("dialog").waitFor();
  await page.getByLabel("Supplier name",{exact:true}).fill("Added supplier");
  await page.getByRole("button",{name:"Add supplier",exact:true}).click();
  await page.getByText("Added supplier added to draft.").waitFor();
  assert.equal(writes.length,0);
  await page.getByRole("button",{name:"Cancel",exact:true}).click();
  assert.equal(writes.length,0);
  await page.getByRole("button",{name:"Scoring settings",exact:true}).click();
  await page.getByLabel("ODM1 PD",{exact:true}).fill("60");
  await page.getByLabel("ODM1 SW",{exact:true}).fill("40");
  for(const name of ["First supplier","Second supplier"]){
    await page.getByLabel("Supplier name",{exact:true}).fill(name);
    await page.getByRole("button",{name:"Add supplier",exact:true}).click();
    await page.getByText(name+" added to draft.").waitFor();
  }
  assert.equal(writes.length,0);assert.equal(await page.getByLabel("ODM1 PD",{exact:true}).inputValue(),"60");
  await page.screenshot({animations:"disabled",path:"design-qa-assets/odm-reviews/settings-supplier-draft.png"});
  await page.getByRole("button",{name:"Save changes"}).click();
  await page.getByRole("dialog").waitFor({state:"hidden"});
  assert.equal(writes.length,1);assert.deepEqual(writes[0].suppliers.map(s=>s.name),["First supplier","Second supplier"]);
  assert.equal(writes.at(-1).rules.modes.ODM1.pd,.6);
  await page.getByRole("button",{name:"Edit",exact:true}).click();
  await page.getByRole("combobox",{name:"Review supplier",exact:true}).click();
  await page.getByRole("option",{name:"Demo supplier"}).click();
  const project=page.getByRole("combobox",{name:"Roadmap project"});
  await project.fill("Alph");await page.getByRole("option",{name:"Project Alpha"}).click();
  await project.fill("Beta");await page.getByRole("option",{name:"Project Beta"}).click();
  await page.getByRole("combobox",{name:"ODM mode",exact:true}).click();await page.getByRole("option",{name:"Mix",exact:true}).click();
  await page.screenshot({animations:"disabled",path:"design-qa-assets/odm-reviews/mtr-editor.png"});
  await page.getByRole("button",{name:"Save",exact:true}).click();
  assert.deepEqual(writes.at(-1).draft.projectIds,["project-a","project-b"]);assert.equal(writes.at(-1).draft.mode,"Mix");
  await page.getByRole("tab",{name:/QBR/}).click();
  await page.getByText("No QBR reviews yet").waitFor();
  await page.getByRole("button",{name:"Edit",exact:true}).click();
  await page.getByRole("combobox",{name:"Fiscal quarter",exact:true}).click();await page.getByRole("option",{name:"Q4 · Jan–Mar",exact:true}).click();
  await page.getByRole("combobox",{name:"Fiscal year",exact:true}).click();await page.getByRole("option",{name:"FY 2026/27",exact:true}).click();
  await page.getByRole("combobox",{name:"Review supplier",exact:true}).click();await page.getByRole("option",{name:"Demo supplier"}).click();
  await project.fill("Alph");await page.getByRole("option",{name:"Project Alpha"}).click();
  const scoreName=rules.criteria[0].name;
  await page.getByRole("spinbutton",{name:`${scoreName} PD score`,exact:true}).fill("90");
  await page.getByRole("spinbutton",{name:"QBR SW score",exact:true}).fill("85");
  await page.screenshot({animations:"disabled",path:"design-qa-assets/odm-reviews/qbr-editor.png"});
  await page.getByRole("button",{name:"Save",exact:true}).click();
  assert.equal(writes.at(-1).draft.period,"2027-01-01");assert.equal(writes.at(-1).draft.sw,85);assert.equal(periodLabel("QBR",writes.at(-1).draft.period),"FY 2026/27 · Q4");
  entries=true;await page.reload();await page.getByRole("button",{name:"Demo supplier",exact:true}).waitFor();
  await page.screenshot({animations:"disabled",path:"design-qa-assets/odm-reviews/register.png"});
  await page.getByRole("tab",{name:/QBR/}).click();await page.getByRole("cell",{name:"FY 2026/27 · Q3",exact:true}).waitFor();
  await page.screenshot({animations:"disabled",path:"design-qa-assets/odm-reviews/qbr-register.png"});
  for(const width of [1920,2560,390]){await page.setViewportSize({width,height:1000});await page.waitForTimeout(200);await page.screenshot({animations:"disabled",path:`design-qa-assets/odm-reviews/register-${width}.png`});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"No outer horizontal overflow");}
  await page.setViewportSize({width:1440,height:1000});canEdit=false;await page.reload();await page.getByRole("button",{name:"Demo supplier",exact:true}).waitFor();assert.equal(await page.getByRole("button",{name:"Edit",exact:true}).count(),0);assert.equal(await page.getByRole("button",{name:"Scoring settings",exact:true}).count(),0);
  await page.getByRole("button",{name:"Demo supplier",exact:true}).click();await page.getByRole("dialog").waitFor();assert.equal(await page.getByRole("button",{name:"Save",exact:true}).count(),0);assert.equal(await page.getByRole("spinbutton").first().isDisabled(),true);
  await page.getByRole("button",{name:"Close",exact:true}).click();
  const sample={id:"history-fixture",supplierId:suppliers[0].id,period:"2026-07-01",productGroup:"IoT",mode:null,projectIds:[],pd:null,sw:null,total:78.69,rank:1,dimensions:rules.dimensions.map(d=>({...d,score:d.id==="technical"?68.33:80}))};
  await page.route("**/api/odm-reviews?**",route=>route.fulfill({json:{rules,suppliers,projects,entries:[sample],count:1,completed:1,page:1,pages:1,periods:[sample.period],canEdit:false,
    history:[{period:"2026-04-01",total:75.07,rank:1},{period:sample.period,total:78.69,rank:1}].map(p=>({...p,supplierId:sample.supplierId,group:"IoT",peers:4}))}}));
  await page.getByRole("tab",{name:/QBR/}).click();
  const card=page.getByLabel("Supplier performance scorecard");
  await card.getByText("Rank #1 of 4",{exact:true}).waitFor();await card.getByText("68.33",{exact:true}).waitFor();
  assert.equal(await card.locator("svg circle").count(),4);
  assert.deepEqual(errors,[]);console.log({browserChecks:"passed",mockWrites:writes.length,productionWrites:0,screenshots:"design-qa-assets/odm-reviews"});
}finally{await browser.close();}
