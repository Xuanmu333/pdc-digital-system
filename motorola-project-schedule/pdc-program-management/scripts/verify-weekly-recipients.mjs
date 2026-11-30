// Run against the local weekly report; account and draft responses are test fixtures.
import assert from "node:assert/strict";
import {pathToFileURL} from "node:url";
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:"playwright");
const browser=await chromium.launch({executablePath:process.env.CHROME_EXECUTABLE});
try {
  const page=await browser.newPage({viewport:{width:1470,height:980}});
  const email="weekly@example.invalid";
  let firstDraftRead=true, finishRetry;
  const retryResponse=new Promise(resolve=>{finishRetry=resolve});
  await page.route("**/api/**",async r=>{
    const route=new URL(r.request().url()).pathname.split("/").pop();
    if(route==="weekly-report-draft"){
      if(firstDraftRead){firstDraftRead=false;return r.fulfill({status:503,json:{}})}
      await retryResponse;
      return r.fulfill({json:{owner:email,drafts:[{id:"existing",name:"Previous",to:"old@example.invalid",cc:""}]}});
    }
    const fixtures={me:{email,canAccess:true},session:{user:{email}},projects:{projects:[]}};
    return r.fulfill({json:fixtures[route]??{}});
  });
  await page.goto((process.env.PREVIEW_URL??"http://127.0.0.1:3000")+"/weekly-report");
  const retry=page.getByRole("button",{name:"Retry",exact:true}),to=page.getByRole("textbox",{name:"To",exact:true}),cc=page.getByRole("textbox",{name:"Cc",exact:true});
  await retry.waitFor();
  assert.ok(await to.isEnabled()&&await cc.isEnabled(),"Saved draft read failure must not lock recipients");
  await to.fill("team@example.invalid");await to.press("Enter");
  await cc.evaluate(el=>{const clipboardData=new DataTransfer();clipboardData.setData("text/plain",'"Review" <review@example.invalid>');el.dispatchEvent(new ClipboardEvent("paste",{clipboardData,bubbles:true,cancelable:true}))});
  await retry.click();await cc.fill("extra@example.invalid");
  finishRetry();await page.getByRole("combobox",{name:"My drafts"}).waitFor();
  assert.equal(await cc.inputValue(),"extra@example.invalid");
  await page.getByRole("button",{name:"Add to Cc"}).click();
  for(const [field,address] of [["To","team"],["Cc","review"],["Cc","extra"]])await page.getByRole("button",{name:"Remove "+address+"@example.invalid from "+field}).waitFor();
  if(process.env.QA_RECIPIENT_SCREENSHOT)await page.locator("fieldset").filter({has:to}).screenshot({path:process.env.QA_RECIPIENT_SCREENSHOT});
  console.log("Verified editing To/Cc during a draft read failure and retry without losing local changes.");
} finally {await browser.close();}
