import test from "node:test";
import assert from "node:assert/strict";
import { safeTpmUrl, workspaceFromRows } from "../src/lib/tpm-workspace.ts";

const links = [["status", "project", "Product Status", "/schedule"], ["daily", "daily", "Checklist", "/toolbox/checklist"]];
test("suggested entries can be pinned and stay accessible when real entries are added", () => {
  const before=workspaceFromRows([],[],"me",true);
  assert.equal(before.links.length,7);
  const id=before.links.find(l=>l.url==="/project-milestones").id;
  const rows=[["me",id,"TRUE"]];
  const after=workspaceFromRows(links,rows,"me",true);
  assert.deepEqual(after.pins,[id]);
  assert.equal(after.links.filter(l=>l.id===id).length,1);
  assert.deepEqual(workspaceFromRows(links,rows,"other",true).links.map(l=>l.id),["status","daily","suggested:events","suggested:weekly","suggested:requirements","suggested:project-resource","suggested:odm-reviews"]);
});
test("New Requirement is always available and a catalog entry reuses its existing ID",()=>{
  const row=["existing","daily","New Requirement","/new-requirement"];
  const view=workspaceFromRows([...links,row],[["alice","existing","TRUE"]],"alice",true);
  assert.deepEqual(view.links.filter(l=>l.url==="/new-requirement").map(l=>l.id),["existing"]);
  assert.deepEqual(view.pins,["existing"]);
});
test("existing weekly report and events are not duplicated or unpinned",()=>{
  for(const url of ["/weekly-report","/project-milestones"]){
    const result=workspaceFromRows([["custom","daily","Entry",url]],[["me","custom","TRUE"]],"me",true);
    assert.deepEqual(result.links.filter(l=>l.url===url).map(l=>l.id),["custom"]);
    assert.deepEqual(result.pins,["custom"]);
  }
});
test("editing defaults retains their shortcuts and does not hide other default entries",()=>{
  const id="suggested:weekly";
  const result=workspaceFromRows([[id,"daily","My report","/report"]],[["me",id,"TRUE"]],"me",true);
  assert.deepEqual(result.pins,[id]);
  assert.equal(result.links.filter(l=>l.id===id).length,1);
  assert.equal(result.links.find(l=>l.id===id).name,"My report");
  assert.equal(result.links.length,7);
});
test("personal pins survive reopening without leaking between accounts or changing the catalog", () => {
  const rows = [["a@example.org", "status", "TRUE"], ["b@example.org", "daily", "TRUE"]];
  const read = email => workspaceFromRows(links, rows, email);
  assert.deepEqual(read(" A@example.org ").pins, ["status"]);
  assert.deepEqual(read("b@example.org").pins, ["daily"]);
  assert.deepEqual(read("new@example.org").pins, []);
  rows.push(["a@example.org", "status", "FALSE"]);
  assert.deepEqual(read("a@example.org").pins, []);
  assert.equal(read("a@example.org").links.length, 2);
  assert.deepEqual(read("b@example.org").pins, ["daily"]);
});
test("renamed entries keep pins; removed entries do not leave a broken shortcut", () => {
  const pins = [["a", "status", "TRUE"]];
  const view = workspaceFromRows([["status", "daily", "Renamed", "/new"]], pins, "a");
  assert.deepEqual(view.pins, ["status"]);
  assert.equal(view.links[0].url, "/new");
  assert.deepEqual(workspaceFromRows([["status", "", "", ""]], pins, "a"), { links: [], pins: [] });
});
test("destinations permit site paths and HTTPS but no active content or protocol-relative links", () => {
  for (const url of ["javascript:alert(1)", "data:text/html,test", "//outside.test", "/\\outside.test", "https://user:pass@example.org/"]) assert.equal(safeTpmUrl(url), "");
  assert.equal(safeTpmUrl("/schedule"), "/schedule");
  assert.equal(safeTpmUrl("https://example.org/work"), "https://example.org/work");
});
