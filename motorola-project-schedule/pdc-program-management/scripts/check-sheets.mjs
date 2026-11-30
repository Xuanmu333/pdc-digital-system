import './lib/pdc-maintenance-env.mjs';
// 联调验证脚本:检查两个 spreadsheet 可访问性并预览结构
// 用法: node scripts/check-sheets.mjs
import { google } from "googleapis";

const auth = new google.auth.GoogleAuth({
  scopes: ["https://www.googleapis.com/auth/spreadsheets"],
});
const sheets = google.sheets({ version: "v4", auth });

const roadmapId = process.env.ROADMAP_SPREADSHEET_ID;
const scheduleId = process.env.SCHEDULE_SPREADSHEET_ID;

async function dump(label, id) {
  console.log(`\n===== ${label} (${id}) =====`);
  try {
    const meta = await sheets.spreadsheets.get({ spreadsheetId: id });
    const list = meta.data.sheets ?? [];
    console.log("sheets:", list.map((s) => `${s.properties?.title} (id=${s.properties?.sheetId})`).join(", ") || "(空)");
    for (const s of list.slice(0, 3)) {
      const t = s.properties?.title;
      const res = await sheets.spreadsheets.values.get({
        spreadsheetId: id,
        range: `${t}!A1:H5`,
      });
      console.log(`  [${t}] 前几行:`);
      (res.data.values ?? []).forEach((r) => console.log(`    ${JSON.stringify(r)}`));
    }
    return true;
  } catch (e) {
    console.error("  访问失败:", e.message);
    return false;
  }
}

let ok = true;
if (roadmapId) ok = (await dump("Roadmap", roadmapId)) && ok;
if (scheduleId) ok = (await dump("Schedule", scheduleId)) && ok;
process.exit(ok ? 0 : 1);
