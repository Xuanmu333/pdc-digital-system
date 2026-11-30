// Run against a local app. All API responses are fixtures; no user or project data is written.
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {pathToFileURL} from "node:url";
import CFB from "cfb";
import {JSDOM} from "jsdom";

const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:"playwright");
const browser=await chromium.launch({executablePath:process.env.CHROME_EXECUTABLE});
try {
  const page=await browser.newPage({viewport:{width:1470,height:980}});
  const projects=["Atlas_27","Luna_27"], [a,b]=projects, email="weekly@example.invalid";
  await page.route("**/api/**",r=>{
    const u=new URL(r.request().url()), route=u.pathname.split("/").pop();
    // A broken source must not block a project that no longer includes that module.
    if(route==="fty"&&u.searchParams.get("project")===b)return r.fulfill({status:503,json:{}});
    const fixtures={me:{email,canAccess:true},session:{user:{email}},projects:{projects,groups:{[a]:"IOT",[b]:"ODM"}},
      "weekly-report-draft":{owner:email,drafts:[]},"project-schedule":{plan:{timelines:[]}},"status-history":{versions:{}},
      fty:{rows:[]},titc:{rows:[]},edart:{stages:[],rates:{},weeks:{}},"alt-dvt":{tests:[],selected:[],suppliers:{},results:{}}};
    return r.fulfill({json:fixtures[route]??{}});
  });
  await page.goto((process.env.PREVIEW_URL??"http://127.0.0.1:3000")+"/weekly-report");
  const search=page.getByRole("combobox",{name:"Roadmap project"});
  const picker=name=>page.getByRole("combobox",{name:"Report modules for "+name});
  async function choose(project,...names){
    await picker(project).click();
    for(const name of ["None",...names]) await page.getByRole("option",{name,exact:true}).click();
    await picker(project).press("Escape");
  }
  for(const project of projects){
    await search.fill(project);await page.getByRole("option",{name:project}).click();
    if(project===a) await choose(a,"Summary","Schedule");
  }
  assert.match(await picker(b).innerText(),/10 selected/);
  await choose(b,"HW Heatmap");
  const preview=page.getByRole("region",{name:"Report preview"});
  await preview.getByRole("heading",{name:"HW Heatmap",exact:true}).waitFor();
  function sections(doc){
    return {summary:[...doc.querySelectorAll("h4")].map(h=>h.textContent),
      details:[...doc.querySelectorAll('section[aria-label$=" project details"]')].map(s=>[s.getAttribute("aria-label"),[...s.querySelectorAll("h3")].map(h=>h.textContent)])};
  }
  const expected={summary:[a],details:[[a+" project details",["Schedule"]],[b+" project details",["HW Heatmap"]]]};
  assert.deepEqual(sections(new JSDOM(await preview.innerHTML()).window.document),expected);
  if(process.env.QA_SCREENSHOT)await page.screenshot({path:process.env.QA_SCREENSHOT});
  const download=page.getByRole("button",{name:"New Outlook (.oft)"});
  const [file]=await Promise.all([page.waitForEvent("download"),download.click()]);
  const draft=CFB.read(await readFile(await file.path()),{type:"buffer"});
  const html=Buffer.from(CFB.find(draft,"/__substg1.0_10130102").content).toString();
  assert.deepEqual(sections(new JSDOM(html).window.document),expected);
  await choose(a,"Summary");
  assert.equal(await preview.getByLabel(a+" project details").count(),0);
  await choose(b);
  await preview.getByRole("heading",{name:a,exact:true}).waitFor();
  assert.equal(await preview.getByText(b,{exact:true}).count(),0);
  assert.ok(await download.isEnabled());
  await choose(a);
  assert.ok(await download.isDisabled());
  await page.getByRole("button",{name:"Remove "+b}).click();
  assert.equal(await picker(b).count(),0);
  console.log("Verified independent project modules, grouped Summary, empty selections and exported Outlook content.");
} finally {await browser.close();}
