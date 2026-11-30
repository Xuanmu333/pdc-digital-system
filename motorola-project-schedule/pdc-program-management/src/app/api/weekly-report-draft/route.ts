import { randomInt, randomUUID } from "node:crypto";
import { requireViewer } from "@/lib/auth-guard";
import { getFunctionSheets } from "@/lib/function-data-sheets";
import { formatRecipients, weeklyRecipients } from "@/lib/weekly-email";

const table = "weekly_report_email_drafts";
const columns = ["user_email", "to_recipients", "cc_recipients", "draft_id", "draft_name", "updated_at"];
function asDraft(row: string[]) {
  return { id:row[3]||"default", name:row[4]||"My draft", to:row[1]||"", cc:row[2]||"", updatedAt:row[5]||"" };
}
const json = (value: unknown, status = 200) => Response.json(value, { status, headers: { "Cache-Control": "private, no-store" } });

async function storage(create: boolean) {
  const spreadsheetId = process.env.ACCESS_REQUESTS_SPREADSHEET_ID;
  if (!spreadsheetId) throw new Error("Missing account storage");
  const api = getFunctionSheets().spreadsheets;
  const exists = async () => (await api.get({ spreadsheetId, fields: "sheets(properties(title))" })).data.sheets?.some(s => s.properties?.title === table);
  if (!await exists()) {
    if (!create) return null;
    const sheetId = randomInt(1, 0x7fffffff);
    try {
      await api.batchUpdate({ spreadsheetId, requestBody: { requests: [
        { addSheet: { properties: { sheetId, title: table } } },
        { updateCells: { start: { sheetId, rowIndex: 0, columnIndex: 0 }, fields: "userEnteredValue",
          rows: [{ values: columns.map(stringValue => ({ userEnteredValue: { stringValue } })) }] } },
      ] } });
    } catch (e) { if (!await exists()) throw e; } // Another first save may have created the table.
  }
  const rows = (await api.values.get({ spreadsheetId, range: table + "!A:F" })).data.values ?? [];
  if (rows[0]?.join("|") === columns.slice(0,3).join("|") && rows.every(row=>!row.slice(3).some(Boolean))) {
    if(create) await api.values.update({spreadsheetId,range:table+"!D1:F1",valueInputOption:"RAW",requestBody:{values:[columns.slice(3)]}});
  } else if (rows[0]?.join("|") !== columns.join("|")) throw new Error("Unexpected draft columns");
  return { rows, values: api.values, spreadsheetId };
}

export async function GET() {
  const guard = await requireViewer("schedule");
  if (!guard.ok) return guard.response;
  const owner = guard.session.email.trim().toLowerCase();
  try {
    const db = await storage(false);
    const mine=(db?.rows.slice(1)??[]).filter(r=>r[0]===owner).map(asDraft);
    const drafts=[...new Map(mine.map(d=>[d.id,d])).values()].sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
    return json({ owner, drafts, to:drafts[0]?.to??"", cc:drafts[0]?.cc??"" });
  } catch { return json({ error: "Could not load your saved draft." }, 503); }
}

export async function PUT(request: Request) {
  const guard = await requireViewer("schedule");
  if (!guard.ok) return guard.response;
  const owner = guard.session.email.trim().toLowerCase();
  if (!request.headers.get("content-type")?.startsWith("application/json")) return json({ error: "JSON required." }, 415);
  const body = await request.json().catch(() => null);
  if (!body || body.owner !== owner) return json({ error: "Account changed. Reload before saving." }, 409);
  const id=body.id===undefined?"default":body.id;
  const name=body.name===undefined?"My draft":typeof body.name==="string"?body.name.trim():"";
  if ((id!==null && id!=="default" && (typeof id!=="string" || !/^[0-9a-f-]{36}$/i.test(id))) || !name || name.length>80)
    return json({ error:"Enter a draft name (up to 80 characters)." },400);
  if (typeof body.to !== "string" || typeof body.cc !== "string" || body.to.length + body.cc.length > 30000)
    return json({ error: "Invalid recipient list." }, 400);
  const parsed = weeklyRecipients(body.to, body.cc);
  if (parsed.invalid.length) return json({ error: "Check the email addresses before saving." }, 400);
  try {
    const db = (await storage(true))!;
    const index = db.rows.findLastIndex(r => r[0] === owner && asDraft(r).id===id);
    if(index<0 && id!==null && id!=="default") return json({error:"Draft not found."},404);
    if(db.rows.some(r=>r[0]===owner && asDraft(r).id!==id && asDraft(r).name.toLowerCase()===name.toLowerCase()))
      return json({error:"You already have a draft with this name."},409);
    const row=[owner,formatRecipients(parsed.to),formatRecipients(parsed.cc),id??randomUUID(),name,new Date().toISOString()];
    const args = { spreadsheetId: db.spreadsheetId, valueInputOption: "RAW", requestBody: { values: [row] } };
    if (index < 0) await db.values.append({ ...args, range: table + "!A:F" });
    else await db.values.update({ ...args, range: table + "!A" + (index + 1) + ":F" + (index + 1) });
    return json({ ok: true, draft:asDraft(row) });
  } catch { return json({ error: "Could not save your draft. Please retry." }, 503); }
}
