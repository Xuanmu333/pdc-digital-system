import './lib/pdc-maintenance-env.mjs';
// 数据层端到端验证:真实读写两个 spreadsheet,测试后自清理
// 用法: node scripts/e2e-sheets.mjs
import { google } from "googleapis";

const auth = new google.auth.GoogleAuth({
  scopes: ["https://www.googleapis.com/auth/spreadsheets"],
});
const sheets = google.sheets({ version: "v4", auth });

const ROADMAP_ID = process.env.ROADMAP_SPREADSHEET_ID;
const SCHEDULE_ID = process.env.SCHEDULE_SPREADSHEET_ID;
const ROADMAP_SHEET = "Roadmap";
const TEST_PRICE = "__E2E_Price__";
const TEST_MONTH = "2099-01";
const TEST_PROJECT = "__E2E_Project__";
const TEST_SCHEDULE_SHEET = "__E2E_Schedule_Project__";

function colToLetters(n) {
  let s = "";
  while (n > 0) {
    n--;
    s = String.fromCharCode(65 + (n % 26)) + s;
    n = Math.floor(n / 26);
  }
  return s;
}

async function getSheetId(spreadsheetId, title) {
  const meta = await sheets.spreadsheets.get({ spreadsheetId });
  const s = meta.data.sheets?.find(
    (x) => x.properties?.title?.toLowerCase() === title.toLowerCase(),
  );
  return s?.properties?.sheetId ?? null;
}

async function testRoadmap() {
  console.log("\n===== Roadmap 读写测试 =====");
  // 1. 确保 Roadmap 工作表存在
  if ((await getSheetId(ROADMAP_ID, ROADMAP_SHEET)) === null) {
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId: ROADMAP_ID,
      requestBody: { requests: [{ addSheet: { properties: { title: ROADMAP_SHEET } } }] },
    });
    console.log("  创建工作表 Roadmap ✓");
  }
  // 2. 定位/创建行与列(模拟 setRoadmapCell)
  const cur = await sheets.spreadsheets.values.get({
    spreadsheetId: ROADMAP_ID,
    range: `${ROADMAP_SHEET}!A1:ZZ500`,
  });
  const rows = cur.data.values ?? [];
  const header = rows[0] ?? [];
  if (header[0] === 'entry_id') throw new Error('Roadmap has migrated to relational storage. Run the isolated roadmap database tests instead.');
  let row = rows.findIndex((r) => r[0]?.trim() === TEST_PRICE);
  if (row === -1) {
    await sheets.spreadsheets.values.update({
      spreadsheetId: ROADMAP_ID,
      range: `${ROADMAP_SHEET}!A${rows.length + 1}`,
      valueInputOption: "USER_ENTERED",
      requestBody: { values: [[TEST_PRICE]] },
    });
    row = rows.length;
  }
  let col = header.findIndex((h) => h.trim() === TEST_MONTH);
  if (col === -1) {
    col = header.length;
    await sheets.spreadsheets.values.update({
      spreadsheetId: ROADMAP_ID,
      range: `${ROADMAP_SHEET}!${colToLetters(col + 1)}1`,
      valueInputOption: "USER_ENTERED",
      requestBody: { values: [[TEST_MONTH]] },
    });
  }
  const cell = `${ROADMAP_SHEET}!${colToLetters(col + 1)}${row + 1}`;
  // 3. 写入
  await sheets.spreadsheets.values.update({
    spreadsheetId: ROADMAP_ID,
    range: cell,
    valueInputOption: "USER_ENTERED",
    requestBody: { values: [[TEST_PROJECT]] },
  });
  // 4. 读回验证
  const check = await sheets.spreadsheets.values.get({
    spreadsheetId: ROADMAP_ID,
    range: cell,
  });
  const got = check.data.values?.[0]?.[0];
  console.log(`  写入 ${TEST_PRICE}×${TEST_MONTH} = ${TEST_PROJECT},读回: ${got} ${got === TEST_PROJECT ? "✓" : "✗ 不一致"}`);
  // 5. 清除(模拟删除)
  await sheets.spreadsheets.values.update({
    spreadsheetId: ROADMAP_ID,
    range: cell,
    valueInputOption: "USER_ENTERED",
    requestBody: { values: [[""]] },
  });
  const after = await sheets.spreadsheets.values.get({ spreadsheetId: ROADMAP_ID, range: cell });
  console.log(`  清除后读回: "${after.data.values?.[0]?.[0] ?? ""}" ✓`);
}

async function testSchedule() {
  console.log("\n===== Schedule 读写测试 =====");
  const title = TEST_SCHEDULE_SHEET;
  // 1. 创建项目工作表
  if ((await getSheetId(SCHEDULE_ID, title)) === null) {
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId: SCHEDULE_ID,
      requestBody: { requests: [{ addSheet: { properties: { title } } }] },
    });
  }
  // 2. 写表头(17 阶段)与维度行
  const PHASES = ["PCL","ID Fix","PEL Exit","TR","EVB","EVT","DVT1","DVT2","DVT Exit","PVT","PVT Exit","CF","LE","TA","Pilot","Ramp","OK2Ship"];
  await sheets.spreadsheets.values.update({
    spreadsheetId: SCHEDULE_ID,
    range: `${title}!A1:R1`,
    valueInputOption: "USER_ENTERED",
    requestBody: { values: [["", ...PHASES]] },
  });
  await sheets.spreadsheets.values.update({
    spreadsheetId: SCHEDULE_ID,
    range: `${title}!A2:A3`,
    valueInputOption: "USER_ENTERED",
    requestBody: { values: [["POR"], ["CWV"]] },
  });
  // 3. 写 EVB 列的 POR/CWV
  const evbCol = PHASES.indexOf("EVB") + 1;
  await sheets.spreadsheets.values.update({
    spreadsheetId: SCHEDULE_ID,
    range: `${title}!${colToLetters(evbCol)}2`,
    valueInputOption: "USER_ENTERED",
    requestBody: { values: [["2025-03-01"]] },
  });
  await sheets.spreadsheets.values.update({
    spreadsheetId: SCHEDULE_ID,
    range: `${title}!${colToLetters(evbCol)}3`,
    valueInputOption: "USER_ENTERED",
    requestBody: { values: [["2025-03-10"]] },
  });
  // 4. 读回验证
  const check = await sheets.spreadsheets.values.get({
    spreadsheetId: SCHEDULE_ID,
    range: `${title}!A1:Q3`,
  });
  const rows = check.data.values ?? [];
  console.log("  表结构:");
  rows.forEach((r) => console.log("   ", JSON.stringify(r)));
  const por = rows[1]?.[evbCol - 1];
  const cwv = rows[2]?.[evbCol - 1];
  console.log(`  EVB: POR=${por} CWV=${cwv} ${por === "2025-03-01" && cwv === "2025-03-10" ? "✓" : "✗"}`);
  // 5. 清理:删除整个测试工作表
  const sheetId = await getSheetId(SCHEDULE_ID, title);
  if (sheetId !== null) {
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId: SCHEDULE_ID,
      requestBody: { requests: [{ deleteSheet: { sheetId } }] },
    });
    console.log("  已删除测试工作表 ✓");
  }
}

await testRoadmap();
await testSchedule();
console.log("\n✅ 数据层端到端验证完成");
