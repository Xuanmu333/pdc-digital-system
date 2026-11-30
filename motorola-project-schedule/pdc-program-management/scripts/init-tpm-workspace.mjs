// Add missing application tables only. Never replace existing sheets or user data.
import "./lib/pdc-maintenance-env.mjs";
import { google } from "googleapis";
const spreadsheetId = "1IMM3EZoh0RvVQvX6ZYhuCxJPDhJ4PNbnZGNpNeTTDYg";
const sheets = google.sheets({ version: "v4", auth: new google.auth.GoogleAuth({
  scopes: ["https://www.googleapis.com/auth/spreadsheets"],
}) }).spreadsheets;
const tables = {
  tpm_entries: [
    ["entry_id", "category", "name", "url", "icon_thumbnail"],
    ["product-status", "project", "Product Status", "/schedule"],
    ["project-milestones", "project", "Project Milestones", "/project-milestones"],
    ["tpm-tools", "daily", "TPM Tools", "/toolbox/automation"],
    ["checklist", "daily", "Checklist", "/toolbox/checklist"],
  ],
  tpm_shortcuts: [["user_email", "entry_id", "is_pinned"]],
  tpm_layout: [["user_email", "entry_id", "sort_order", "rope_position","work_x","work_y","drop_x","drop_y"]],
};
try {
  const { data } = await sheets.get({ spreadsheetId, fields: "sheets/properties(sheetId,title)" });
  const used = new Set(data.sheets.map(s => s.properties.sheetId));
  const requests = [];
  for (const [title, values] of Object.entries(tables)) {
    if (data.sheets.some(s => s.properties.title === title)) {
      const header = (await sheets.values.get({ spreadsheetId, range: title + "!1:1" })).data.values?.[0];
      const legacy = title === "tpm_entries" && JSON.stringify(header) === JSON.stringify(values[0].slice(0,4));
      if(title==="tpm_layout"&&[4,6].includes(header?.length)&&JSON.stringify(header)===JSON.stringify(values[0].slice(0,header.length))){
        if((await sheets.values.get({spreadsheetId,range:title+(header.length===4?"!E:H":"!G:H")})).data.values?.length)throw Error("Layout columns are occupied");
        requests.push({updateCells:{start:{sheetId:data.sheets.find(s=>s.properties.title===title).properties.sheetId,rowIndex:0,columnIndex:header.length},
          fields:"userEnteredValue",rows:[{values:values[0].slice(header.length).map(stringValue=>({userEnteredValue:{stringValue}}))}]}});
        continue;
      }
      if (!legacy && JSON.stringify(header) !== JSON.stringify(values[0])) throw Error("Unexpected columns in " + title);
      continue;
    }
    let sheetId = 1;
    while (used.has(sheetId)) sheetId++;
    used.add(sheetId);
    requests.push({ addSheet: { properties: { title, sheetId, gridProperties: { frozenRowCount: 1 } } } },
      { updateCells: { start: { sheetId, rowIndex: 0, columnIndex: 0 }, fields: "userEnteredValue",
        rows: values.map(row => ({ values: row.map(stringValue => ({ userEnteredValue: { stringValue } })) })) } });
  }
  if (requests.length) await sheets.batchUpdate({ spreadsheetId, requestBody: { requests } });
  console.log("TPM database tables ready.");
} catch (error) {
  console.error("TPM database initialization failed:", error.response?.status ?? error.code ?? "schema or access error");
  process.exitCode = 1;
}
