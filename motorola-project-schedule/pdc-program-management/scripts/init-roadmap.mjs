import './lib/pdc-maintenance-env.mjs';
// 初始化 Roadmap 工作表:默认 Price(33 个)+ 默认年月表头(2020-01 ~ 2027-12)
// 用法: node scripts/init-roadmap.mjs
// 注意:默认值与 src/lib/constants.ts 的 DEFAULT_PRICES / generateDefaultMonths 保持同步
import { google } from "googleapis";

const auth = new google.auth.GoogleAuth({
  scopes: ["https://www.googleapis.com/auth/spreadsheets"],
});
const sheets = google.sheets({ version: "v4", auth });

const SPREADSHEET_ID = process.env.ROADMAP_SPREADSHEET_ID;
if (!SPREADSHEET_ID) {
  console.error("缺少 ROADMAP_SPREADSHEET_ID");
  process.exit(1);
}
const SHEET = "Roadmap";
const currentHeader = await sheets.spreadsheets.values.get({ spreadsheetId: SPREADSHEET_ID, range: `${SHEET}!A1` });
if (currentHeader.data.values?.[0]?.[0] === 'entry_id') throw new Error('Roadmap has migrated to relational storage. Legacy initialization is disabled.');

const DEFAULT_PRICES = [
  "1899", "1599", "1499", "999", "899", "799", "699", "599", "565", "499",
  "449", "399", "349", "299", "280", "279", "249", "229", "199", "179",
  "176", "162", "159", "149", "129", "99", "89", "79", "69", "49",
  "39", "29", "21",
];

function generateDefaultMonths() {
  const months = [];
  for (let y = 2020; y <= 2027; y++) {
    for (let m = 1; m <= 12; m++) {
      months.push(`${y}-${String(m).padStart(2, "0")}`);
    }
  }
  return months;
}

function colToLetters(n) {
  let s = "";
  while (n > 0) {
    n--;
    s = String.fromCharCode(65 + (n % 26)) + s;
    n = Math.floor(n / 26);
  }
  return s;
}

const months = generateDefaultMonths();
console.log(`默认 Price: ${DEFAULT_PRICES.length} 个`);
console.log(`默认月份: ${months.length} 个 (${months[0]} ~ ${months.at(-1)})`);

// 构建矩阵:第 1 行 = [空, ...months];后续每行 = [price, ...96 个空]
const rows = [["", ...months]];
for (const price of DEFAULT_PRICES) {
  rows.push([price, ...Array(months.length).fill("")]);
}
const lastCol = colToLetters(months.length + 1); // 97 列 → CS
const range = `${SHEET}!A1:${lastCol}${rows.length}`;

// 先清空旧数据(含测试残留),再写入默认结构
await sheets.spreadsheets.values.clear({
  spreadsheetId: SPREADSHEET_ID,
  range: `${SHEET}!A1:${lastCol}500`,
});
await sheets.spreadsheets.values.update({
  spreadsheetId: SPREADSHEET_ID,
  range,
  valueInputOption: "USER_ENTERED",
  requestBody: { values: rows },
});

console.log(`已写入 ${rows.length} 行 × ${months.length + 1} 列 (${range})`);
console.log("✅ Roadmap 初始化完成");
