import { randomUUID } from "node:crypto";
import { isAdministrationOwner } from "@/lib/access-approval";
import { requireViewer } from "@/lib/auth-guard";
import { getFunctionSheets } from "@/lib/function-data-sheets";
import { defaultTpmEntry, isTechExchangeLink, personalLayout, safeTpmUrl, validTpmIcon, workspaceFromRows } from "@/lib/tpm-workspace";
import { indexTpmRows, saveTpmLayout, saveTpmMove } from "@/lib/tpm-layout-store";

const spreadsheetId = "1IMM3EZoh0RvVQvX6ZYhuCxJPDhJ4PNbnZGNpNeTTDYg";
const catalog = "tpm_entries", personal = "tpm_shortcuts";
const json = (value: unknown, status = 200) => Response.json(value, { status, headers: { "Cache-Control": "private, no-store" } });
async function readRows() {
  const { data } = await getFunctionSheets().spreadsheets.values.batchGet({ spreadsheetId,
    ranges: [catalog + "!A:E", personal + "!A:C", "tpm_layout!A:H"] });
  const [entries = [], pins = [], layout = []] = data.valueRanges?.map(r => r.values ?? []) ?? [];
  if(!["user_email|entry_id|sort_order|rope_position|work_x|work_y","user_email|entry_id|sort_order|rope_position|work_x|work_y|drop_x|drop_y"].includes(layout[0]?.join("|")))throw Error("Invalid layout schema");
  if (entries[0]?.slice(0,4).join("|") !== "entry_id|category|name|url" || pins[0]?.join("|") !== "user_email|entry_id|is_pinned") throw Error("Invalid TPM schema");
  return {entries:entries.slice(1) as string[][], pins:pins.slice(1) as string[][], layout:layout.slice(1) as string[][], iconHeader:entries[0][4] as string|undefined};
}
export async function GET() {
  const access = await requireViewer("function-tpm");
  if (!access.ok) return access.response;
  try {
    const {entries, pins, layout} = await readRows();
    indexTpmRows(access.session.email.trim().toLowerCase(),entries,pins,layout);
    const workspace=workspaceFromRows(entries,pins,access.session.email,true);
    return json({...workspace,...personalLayout(layout,access.session.email,workspace.links)});
  } catch { return json({ error: "Cannot read the TPM workbook. Check sharing and try again." }, 503); }
}
export async function POST(request: Request) {
  const access = await requireViewer("function-tpm");
  if (!access.ok) return access.response;
  if (!request.headers.get("content-type")?.startsWith("application/json")) return json({ error: "JSON required" }, 415);
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return json({ error: "Invalid request" }, 400);
  if (["save","delete"].includes(body.action)) {
    if (!isAdministrationOwner(access.session.email)) return json({error:"Only the workspace owner can edit entries."},403);
  } else if (!access.session.canEdit) return json({error:"Edit permission required to manage your layout."},403);
  const email = access.session.email.trim().toLowerCase();
  try {
    if(body.action==="layout"){
      return await saveTpmLayout(getFunctionSheets().spreadsheets,spreadsheetId,email,body.changes)
        ?json({ok:true}):json({error:"Invalid personal layout."},400);
    }
    if(["place","position","pin"].includes(body.action)){
      const saved=await saveTpmMove(getFunctionSheets().spreadsheets,spreadsheetId,email,body);
      return saved?json({ok:true}):json({error:"Invalid workspace move."},400);
    }
    const {entries, pins, layout, iconHeader} = await readRows();
    if(body.action==="order"){
      const ids:unknown[]=body.ids;
      const allowed=new Set(workspaceFromRows(entries,pins,email,true).links.map(l=>l.id));
      if(!Array.isArray(ids)||!ids.length||ids.length>allowed.size||new Set(ids).size!==ids.length||ids.some(id=>typeof id!=="string"||!allowed.has(id))
        )return json({error:"Invalid layout."},400);
      const updates=[], additions=[];
      for(const [rank,id] of (ids as string[]).entries()){
        const row=layout.findLastIndex(([owner,entry])=>owner?.trim().toLowerCase()===email&&entry===id);
        if(row<0)additions.push([email,id,rank,""]);
        else updates.push({range:"tpm_layout!C"+(row+2),values:[[rank]]});
      }
      const values=getFunctionSheets().spreadsheets.values;
      if(updates.length)await values.batchUpdate({spreadsheetId,requestBody:{valueInputOption:"RAW",data:updates}});
      if(additions.length)await values.append({spreadsheetId,range:"tpm_layout!A:D",valueInputOption:"RAW",requestBody:{values:additions}});
      return json({ok:true});
    }
    const preset=body.action==="save"&&defaultTpmEntry(body.id);
    let index = entries.findIndex(([id]) => id && id === body.id);
    // A previously pinned default may be displayed under its original ID while backed by a catalog row.
    if(index<0&&preset)index=entries.findIndex(([,group,,url])=>(group==="project"||group==="daily")&&url===preset.url);
    const table = catalog, row = index;
    let cells: (string | boolean)[];
    if (body.action === "delete" && index >= 0) {
      cells = [body.id, "", "", ""];
    } else if (body.action === "save") {
      const url = typeof body.url === "string" ? safeTpmUrl(body.url) : "";
      const name = typeof body.name === "string" ? body.name.trim() : "";
      if (isTechExchangeLink(url)) return json({ error: "Tech Exchange is available in Database, below Component." }, 400);
      if (!url || !name || name.length > 100 || !["project", "daily"].includes(body.group)) return json({ error: "Enter a name and a valid HTTPS URL or site path." }, 400);
      if (body.id && (index < 0 ? !preset : !entries[index][1])) return json({ error: "Entry no longer available." }, 409);
      cells = [entries[index]?.[0] || body.id || randomUUID(), body.group, name, url];
      if (body.icon !== undefined) {
        if (!validTpmIcon(body.icon)) return json({error:"Choose a valid icon image."},400);
        if (iconHeader !== "icon_thumbnail") {
          if (iconHeader || entries.some(row=>row[4])) return json({error:"The icon column is already in use."},409);
          await getFunctionSheets().spreadsheets.values.update({spreadsheetId,range:catalog+"!E1",valueInputOption:"RAW",requestBody:{values:[["icon_thumbnail"]]}});
        }
        cells.push(body.icon);
      }
    } else return json({ error: "Invalid operation" }, 400);
    const values = getFunctionSheets().spreadsheets.values;
    const args = { spreadsheetId, valueInputOption: "RAW", requestBody: { values: [cells] } };
    if (row < 0) await values.append({ ...args, range: table + "!A:" + (table === catalog ? "E" : "C") });
    else await values.update({ ...args, range: table + "!A" + (row + 2) });
    if(body.action==="save"){
      const saved=cells.map(String);
      if(row<0)entries.push(saved);
      else entries[row]=[...saved,...entries[row].slice(saved.length)];
      return json({ok:true,workspace:workspaceFromRows(entries,pins,email,true)});
    }
    return json({ ok: true });
  } catch { return json({ error: "Could not save to the TPM workbook. Reload to check the result." }, 503); }
}
