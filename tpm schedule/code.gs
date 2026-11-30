// ========================================
// 项目数据库配置
// ========================================
const PROJECT_DB_ID = "1WyE3DP53yaTreoUC2l2PJjYP8QQsqD1y8-liesX3zVM";
const PROJECT_DB_SHEET = "project";
const PLAN_MS_SHEET = "plan-ms";

// ========================================
// doGet - 入口函数
// ========================================
function doGet(e) {
  return HtmlService.createHtmlOutputFromFile('index.html')
    .setTitle('Project Status')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

// ========================================
// 1. 获取所有项目列表
// ========================================
function api_getProjectList() {
  try {
    const ss = SpreadsheetApp.openById(PROJECT_DB_ID);
    const sheet = ss.getSheetByName(PROJECT_DB_SHEET);
    if (!sheet) {
      return { ok: false, msg: "找不到项目数据库工作表" };
    }

    const allRows = sheet.getDataRange().getValues();
    if (allRows.length < 2) {
      return { ok: false, msg: "项目数据库为空" };
    }

    const projects = [];
    for (let i = 1; i < allRows.length; i++) {
      const row = allRows[i];
      const projectName = String(row[0] || "").trim();
      const workbookUrl = String(row[1] || "").trim();
      
      if (projectName && workbookUrl) {
        projects.push({
          name: projectName,
          workbookUrl: workbookUrl
        });
      }
    }

    return { ok: true, projects: projects };
  } catch (err) {
    return { ok: false, msg: "获取项目列表失败: " + err.message };
  }
}

// ========================================
// 2. 从项目超链接读取 Schedule 数据（支持单元格注释）
// ========================================
function api_loadScheduleData(workbookUrl) {
  try {
    if (!workbookUrl) {
      return { ok: false, msg: "未提供项目文件链接" };
    }

    const fileId = extractFileIdFromUrl(workbookUrl);
    if (!fileId) {
      return { ok: false, msg: "无法解析文件链接" };
    }

    const ss = SpreadsheetApp.openById(fileId);
    if (!ss) {
      return { ok: false, msg: "无法打开项目文件" };
    }

    const sheet = ss.getSheetByName(PLAN_MS_SHEET);
    if (!sheet) {
      return { ok: false, msg: `找不到工作表: ${PLAN_MS_SHEET}` };
    }

    // 获取所有数据（包括值）
    const allRows = sheet.getDataRange().getValues();
    // 获取所有单元格的注释（Note）
    const allNotes = sheet.getDataRange().getNotes();
    
    if (allRows.length < 2) {
      return { ok: false, msg: `${PLAN_MS_SHEET} 工作表为空` };
    }

    const data = allRows.slice(1);
    const notesData = allNotes.slice(1);
    const trackDict = {};
    let skipLog = [];
    const DEFAULT_FONT = { family: "Arial", size: 13, color: "#111111" };
    const DEFAULT_DOT = "#2176bd";

    for (let i = 0; i < data.length; i++) {
      const row = data[i];
      const noteRow = notesData[i] || [];
      const rowNum = i + 2;
      const name = String(row[0] || "").trim();
      let rawDate = row[1];
      const trackNum = Number(row[2]);
      const rawCwvDate = row[3];
      
      // 读取注释（优先从 CWV Date 列读取，如果没有则从 Name 列读取）
      let notes = "";
      if (noteRow && noteRow[3]) {
        notes = String(noteRow[3] || "").trim();
      }
      if (!notes && noteRow && noteRow[0]) {
        notes = String(noteRow[0] || "").trim();
      }

      if (!name) {
        skipLog.push(`第${rowNum}行：名称为空`);
        continue;
      }
      if (!rawDate) {
        skipLog.push(`第${rowNum}行：日期为空`);
        continue;
      }
      if (isNaN(trackNum)) {
        skipLog.push(`第${rowNum}行：Line编号不是数字`);
        continue;
      }

      const ts = parseAnyDate(rawDate);
      if (ts === null) {
        const dateStr = String(rawDate).trim();
        skipLog.push(`第${rowNum}行：日期无法解析【${dateStr}】`);
        continue;
      }

      const cwvTs = parseAnyDate(rawCwvDate);

      if (!trackDict[trackNum]) trackDict[trackNum] = [];
      trackDict[trackNum].push({
        name: name,
        ts: ts,
        cwvTs: cwvTs,
        dx: 0,
        dy: 0,
        nameDx: 0,
        nameDy: 0,
        dateDx: 0,
        dateDy: 0,
        dotColor: DEFAULT_DOT,
        nameFont: { ...DEFAULT_FONT },
        notes: notes  // 从单元格注释读取
      });
    }

    const trackList = Object.keys(trackDict).map(Number).sort((a, b) => a - b);
    
    if (trackList.length === 0) {
      let errorMsg = "表格无有效里程碑。";
      if (skipLog.length > 0) {
        errorMsg += "\n" + skipLog.join("\n");
      }
      return { ok: false, msg: errorMsg };
    }

    let allPoints = [];
    trackList.forEach(n => allPoints = allPoints.concat(trackDict[n]));
    const minTs = Math.min(...allPoints.map(p => p.ts)) - 86400000;
    const maxTs = Math.max(...allPoints.map(p => p.ts)) + 86400000;
    const trackOffset = {};
    trackList.forEach(id => { trackOffset[id] = 0; });

    return {
      ok: true,
      payload: {
        groups: trackDict,
        lineKeys: trackList,
        minTs: minTs,
        maxTs: maxTs,
        timeSpan: maxTs - minTs,
        trackOffset: trackOffset
      }
    };
  } catch (err) {
    return { ok: false, msg: "加载项目数据失败: " + err.message };
  }
}

// ========================================
// 辅助函数：从URL提取文件ID
// ========================================
function extractFileIdFromUrl(url) {
  if (!url) return null;
  
  const patterns = [
    /\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/,
    /\/d\/([a-zA-Z0-9-_]+)/
  ];
  
  for (let pattern of patterns) {
    const match = url.match(pattern);
    if (match) {
      return match[1];
    }
  }
  
  if (/^[a-zA-Z0-9-_]{30,}$/.test(url)) {
    return url;
  }
  
  return null;
}

// ========================================
// 通用日期解析函数
// ========================================
function parseAnyDate(cellValue) {
  if (cellValue === null || cellValue === undefined || cellValue === '') {
    return null;
  }
  if (typeof cellValue === 'object' && cellValue instanceof Date) {
    return cellValue.getTime();
  }
  if (typeof cellValue === 'number' && !isNaN(cellValue)) {
    const base = new Date(1899, 11, 30);
    const dt = new Date(base.getTime() + cellValue * 86400000);
    if (!isNaN(dt.getTime())) {
      return dt.getTime();
    }
  }
  if (typeof cellValue === 'string') {
    let s = cellValue.trim();
    s = s.replace(/年/g, "-").replace(/月/g, "-").replace(/日/g, "");
    s = s.replace(/\//g, "-").replace(/\./g, "-");
    const d = new Date(s);
    if (!isNaN(d.getTime())) {
      return d.getTime();
    }
    const regYmd = s.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (regYmd) {
      const dt = new Date(Number(regYmd[1]), Number(regYmd[2]) - 1, Number(regYmd[3]));
      if (!isNaN(dt.getTime())) return dt.getTime();
    }
  }
  return null;
}

// ========================================
// Planning 项目持久化（projectDB → ganttData 工作表）
// 表结构（16 列）：
//   1 user_id | 2 project_id | 3 project_name | 4 project_version | 5 updated_at
//   | 6 ~ 15 gantt_json 分片 1 ~ 10 | 16 user_permission
//   - project_version（第 4 列）：项目版本号，同时充当多用户并发保存的“乐观锁”。
//     首次创建项目 = 1，之后每次保存 / 重命名 +1（2、3、4…）；
//     前端打开项目时记下这个版本，保存时作为 base_version 传回 saveGanttProject：
//       · 与表里一致 → 正常保存（版本 +1）；
//       · 不一致     → 说明别人已经保存过 → **不写入**，返回 {conflict:true, project_version:表里版本}，
//                      前端弹窗询问“是否覆盖”；用户确认后再带 force = true 保存一次，
//                      版本号 = 表里版本 + 1（保持单调递增，其它客户端下次保存仍能发现更新）；
//       · 记录已被删除（base_version > 0 但表里没有）→ 返回 {conflict:true, deleted:true}，不悄悄重建；
//   - updated_at（第 5 列）：最后一次保存时间（ISO 字符串）；
//   - gantt_json（第 6 ~ 15 列）：前端 Planning 模块 getPlanningVectorData() 导出的完整工程 JSON，
//     按 45000 字符一片顺序存放（Sheets 单元格上限 50000 字符，留余量）：
//       第 1 片：字符 1 ~ 45000      → 第 6 列
//       第 2 片：字符 45001 ~ 90000  → 第 7 列
//       第 3 片：字符 90001 ~ 135000 → 第 8 列
//       … 依次类推，最多第 10 片（字符 450000）→ 第 15 列
//     不足一片的尾部留空；读取时按列顺序直接拼回（不 trim），保证 JSON 与保存时完全一致；
//     超过 450000 字符 → 保存报错（不会写半截数据）；
//   - user_permission（第 16 列）：该行项目的“用户权限表”，写法：`xxx@motorola.com read yyy@motorola.com edit`
//       · 邮箱 + 权限成对出现（空白分隔，也兼容逗号 / 分号 / 换行）；
//       · read  = 只读：前端不能 保存 / 重命名 / 删除（对应按钮置灰），但可以“另存为”、
//                 在画布 / 配置区自由编辑（仅本地、不落库）、导出矢量文件、抓图等；
//       · edit  = 可编辑：除“删除”外全部操作（保存 / 重命名 / 另存为 / 编辑画布…）；
//       · 该行 user_id 对应的用户 = 项目所有者（owner）：全部操作 + 唯一可以删除该项目的人；
//       · everyone（不区分大小写）= 特殊主体“所有人”：`everyone read` 所有人只读、`everyone edit` 所有人可编辑；
//         若同时写了 everyone 和具体邮箱，**以具体人的权限为优先**
//         （例：`everyone edit xxx@motorola.com read` → xxx 只读，其他人可编辑）；
//       · 未在权限表里列出、且没有 everyone 的用户 → 看不到、也读不到该项目。
//   - 保存策略：同一用户 + 同一项目“只保留一条记录”（一个用户 / 一个项目名 只有一行）：
//               命中已有记录 → 原地更新；未命中 → 新增一行；
//               命中多条历史重复行 → 只保留一条，其余删除。
//               共享项目：具备 edit 权限的用户保存时“原地更新所有者那一行”，
//               不会给自己新建副本行，user_id / user_permission 保持原样。
//   - 命中规则：project_id 相同，或 project_name 相同（同名视为同一个项目）。
//   - 读取策略：列表 / 读取项目时按 project_id（同名再按名称）取“最新一条”记录。
// ========================================
const GANTT_SHEET = "ganttData";
// 列号（1-based）：与上面的表结构一一对应
const GANTT_VERSION_COL = 4;        // project_version
const GANTT_UPDATED_COL = 5;        // updated_at
const GANTT_JSON_FIRST_COL = 6;     // gantt_json 第 1 片
const GANTT_JSON_CHUNK_COLS = 10;   // 第 6 ~ 15 列，共 10 片
const GANTT_JSON_CHUNK_SIZE = 45000;                          // 每片最多 45000 字符
const GANTT_MAX_JSON_LENGTH = GANTT_JSON_CHUNK_SIZE * GANTT_JSON_CHUNK_COLS;   // 450000
const GANTT_PERMISSION_COL = 16;    // user_permission
const GANTT_PERMISSION_HEADER = "user_permission";
const GANTT_HEADERS = [
  "user_id", "project_id", "project_name", "project_version", "updated_at",
  "gantt_json_1", "gantt_json_2", "gantt_json_3", "gantt_json_4", "gantt_json_5",
  "gantt_json_6", "gantt_json_7", "gantt_json_8", "gantt_json_9", "gantt_json_10",
  "user_permission"
];

// 取（必要时创建）ganttData 工作表
function getGanttSheet_() {
  const ss = SpreadsheetApp.openById(PROJECT_DB_ID);
  let sheet = ss.getSheetByName(GANTT_SHEET);
  if (!sheet) {
    sheet = ss.insertSheet(GANTT_SHEET);
    sheet.getRange(1, 1, 1, GANTT_HEADERS.length).setValues([GANTT_HEADERS]);
    sheet.setFrozenRows(1);
    return sheet;
  }
  ensureGanttLayout_(sheet);
  return sheet;
}

// 确保 ganttData 是当前 16 列布局：
//   · 空表 → 写表头；
//   · 老 6 列布局（第 4 列 = gantt_json）→ 自动迁移到新布局（见 migrateGanttLayoutV2_）；
//   · 表头单元格为空 → 按 GANTT_HEADERS 补全（用户自定义过内容的表头保持不动）。
function ensureGanttLayout_(sheet) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 1) {
    sheet.getRange(1, 1, 1, GANTT_HEADERS.length).setValues([GANTT_HEADERS]);
    return;
  }
  if (ganttSheetIsLegacy_(sheet)) {
    migrateGanttLayoutV2_(sheet);
    return;
  }
  const header = sheet.getRange(1, 1, 1, GANTT_HEADERS.length).getValues()[0];
  const patch = [];
  let dirty = false;
  for (let i = 0; i < GANTT_HEADERS.length; i++) {
    const v = String(header[i] === null || header[i] === undefined ? "" : header[i]).trim();
    patch.push(v || GANTT_HEADERS[i]);
    if (!v) dirty = true;
  }
  if (dirty) sheet.getRange(1, 1, 1, GANTT_HEADERS.length).setValues([patch]);
}

// 老布局判定：第 4 列表头 = gantt_json（新布局第 4 列 = project_version）。
// 表头被清空 / 自定义时退化为“看数据”：老表第 4 列是 JSON 文本（以 { 开头），新表是数字版本号。
function ganttSheetIsLegacy_(sheet) {
  const header = sheet.getRange(1, 1, 1, GANTT_HEADERS.length).getValues()[0];
  const c4 = String(header[3] === null || header[3] === undefined ? "" : header[3]).trim().toLowerCase();
  if (c4 === "gantt_json") return true;
  if (c4 === "project_version") return false;
  // 老表第 6 列 = user_permission（新表第 6 列 = gantt_json_1）→ 即使 JSON 全为空也能认出老布局
  const c6 = String(header[5] === null || header[5] === undefined ? "" : header[5]).trim().toLowerCase();
  if (c6 === "user_permission") return true;
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return false;
  const sample = sheet.getRange(2, GANTT_VERSION_COL, Math.min(lastRow - 1, 30), 1).getValues();
  for (let i = 0; i < sample.length; i++) {
    const v = sample[i][0];
    if (v === null || v === undefined || v === "") continue;
    return (typeof v === "string") && v.trim().charAt(0) === "{";
  }
  return false;
}

// 老 6 列 → 新 16 列迁移（幂等：迁移后第 4 列表头变成 project_version，不会再命中老布局判定）：
//   user_id | project_id | project_name | gantt_json | updated_at | user_permission
//   → user_id | project_id | project_name | 1 | updated_at | 分片 1~10 | user_permission
//   老数据没有版本概念 → 版本号统一从 1 开始（下次保存变成 2）。
function migrateGanttLayoutV2_(sheet) {
  const lastRow = sheet.getLastRow();
  const width = Math.max(sheet.getLastColumn(), GANTT_HEADERS.length);
  const values = (lastRow >= 2) ? sheet.getRange(2, 1, lastRow - 1, width).getValues() : [];
  const blank = function(){ return GANTT_HEADERS.map(function(){ return ""; }); };
  const out = values.map(function(r, i) {
    const uid = String(r[0] === null || r[0] === undefined ? "" : r[0]).trim();
    const pid = String(r[1] === null || r[1] === undefined ? "" : r[1]).trim();
    if (!uid && !pid) return blank();          // 跳过空行
    const rawJson = r[3];
    const jsonStr = (rawJson === null || rawJson === undefined) ? "" : String(rawJson);
    let chunks;
    try {
      chunks = splitGanttJson_(jsonStr);
    } catch (err) {
      throw new Error("ganttData 迁移失败（第 " + (i + 2) + " 行，project_id=" + pid + "）：" + err.message);
    }
    return [uid, pid, String(r[2] === null || r[2] === undefined ? "" : r[2]), 1, r[4]]
      .concat(chunks)
      .concat([String(r[5] === null || r[5] === undefined ? "" : r[5])]);
  });
  sheet.getRange(1, 1, 1, GANTT_HEADERS.length).setValues([GANTT_HEADERS]);
  if (out.length) {
    sheet.getRange(2, 1, out.length, GANTT_HEADERS.length).setValues(out);
    // 分片列设为“纯文本”，避免 Sheets 把某个分片当成数字 / 日期 / 公式
    sheet.getRange(2, GANTT_JSON_FIRST_COL, out.length, GANTT_JSON_CHUNK_COLS).setNumberFormat("@");
  }
}

// 把 gantt_json 字符串按 45000 字符切片（固定返回 GANTT_JSON_CHUNK_COLS 个元素，不足补 ""）
//   第 1 片 → 第 6 列，第 2 片 → 第 7 列 …（见文件顶部的表结构说明）
//   注意：绝不在“代理对”（emoji 等 4 字节字符）中间切断 —— 否则两个单元格各留半个字符，
//         写进表格后可能变成乱码；遇到这种情况当前片少切 1 个字符，多出的字符归下一片。
function splitGanttJson_(jsonStr) {
  const s = (jsonStr === null || jsonStr === undefined) ? "" : String(jsonStr);
  if (s.length > GANTT_MAX_JSON_LENGTH) {
    throw new Error("甘特图数据过长：" + s.length + " 字符，超过上限 " + GANTT_MAX_JSON_LENGTH
      + " 字符（" + GANTT_JSON_CHUNK_COLS + " 列 × " + GANTT_JSON_CHUNK_SIZE + " 字符）");
  }
  const chunks = [];
  let pos = 0;
  for (let i = 0; i < GANTT_JSON_CHUNK_COLS; i++) {
    let end = Math.min(pos + GANTT_JSON_CHUNK_SIZE, s.length);
    if (end < s.length) {
      const code = s.charCodeAt(end - 1);
      if (code >= 0xD800 && code <= 0xDBFF) end -= 1;     // 高代理项：不要切开代理对
    }
    chunks.push(s.slice(pos, end));
    pos = end;
  }
  return chunks;
}

// 把第 6 ~ 15 列的分片按列顺序拼回完整 JSON（不 trim / 不改换行，保证与原字符串一致）
//   chunkValues：正好是「第 6 ~ 15 列」这 10 个单元格的数组（索引 0 对应第 6 列）
function joinGanttJsonChunks_(chunkValues) {
  let s = "";
  if (!chunkValues) return s;
  for (let i = 0; i < GANTT_JSON_CHUNK_COLS; i++) {
    const v = chunkValues[i];
    if (v === null || v === undefined) continue;
    s += String(v);
  }
  return s;
}

// 版本号推进：新建项目 = 1；已有项目每保存一次 +1（老数据 / 空值按 1 处理 → 下次保存变 2）
function nextGanttVersion_(current) {
  const v = Number(current);
  if (!isFinite(v) || v < 1) return 1;
  return Math.floor(v) + 1;
}

// 一批（可能重复的）记录里最大的 project_version：
// 版本号只增不减，重复行必须取最大值，否则覆盖保存会把版本号写回去、让其它客户端漏掉冲突
function maxGanttVersion_(rows) {
  let max = 0;
  (rows || []).forEach(function(r){
    const v = Number(r && r.project_version);
    if (isFinite(v) && v > max) max = Math.floor(v);
  });
  return max;
}

// 多用户并发保存的“版本冲突”返回体（**不写任何数据**）：
//   前端据此弹窗“数据库里有新版本，是否覆盖”，用户确认后带 force = true 再调一次 saveGanttProject。
function ganttVersionConflict_(project_id, dbVersion, baseVersion, row) {
  const uid = String((row && row.user_id) || "").trim();
  return {
    ok: false,
    conflict: true,
    code: "VERSION_CONFLICT",
    msg: "数据库中的项目已更新（数据库 v" + dbVersion + "，你打开的是 v" + baseVersion
       + "），可能有其他用户已经保存",
    project_id: project_id,
    project_version: dbVersion,      // 数据库当前版本
    base_version: baseVersion,       // 前端打开 / 上次保存时的版本
    updated_at: toIsoString_(row && row.updated_at),
    owner_id: uid,
    user_id: uid
  };
}

// 读取全部记录（含所在行号），返回
// [{rowIndex, user_id, project_id, project_name, project_version, updated_at, gantt_json, user_permission}]
//   withJson === false 时不读取 / 不拼接 gantt_json 分片（列表、重命名、删除等场景够用且更快）
function readGanttRows_(sheet, withJson) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];
  const n = lastRow - 1;
  const wantJson = (withJson !== false);
  const base = sheet.getRange(2, 1, n, GANTT_UPDATED_COL).getValues();               // 第 1 ~ 5 列
  const perms = sheet.getRange(2, GANTT_PERMISSION_COL, n, 1).getValues();           // 第 16 列
  const chunks = wantJson
    ? sheet.getRange(2, GANTT_JSON_FIRST_COL, n, GANTT_JSON_CHUNK_COLS).getValues()  // 第 6 ~ 15 列
    : null;
  const rows = [];
  for (let i = 0; i < n; i++) {
    const r = base[i];
    const uid = String(r[0] === null || r[0] === undefined ? "" : r[0]).trim();
    const pid = String(r[1] === null || r[1] === undefined ? "" : r[1]).trim();
    if (!uid && !pid) continue;   // 跳过空行
    const version = Number(r[GANTT_VERSION_COL - 1]);
    rows.push({
      rowIndex: i + 2,
      user_id: uid,
      project_id: pid,
      project_name: String(r[2] === null || r[2] === undefined ? "" : r[2]),
      project_version: isFinite(version) ? version : 0,
      updated_at: r[GANTT_UPDATED_COL - 1],
      gantt_json: chunks ? joinGanttJsonChunks_(chunks[i]) : "",
      user_permission: String(perms[i][0] === null || perms[i][0] === undefined ? "" : perms[i][0]).trim()
    });
  }
  return rows;
}

// ========================================
// 用户权限（ganttData 第 16 列 user_permission）解析 / 判定
//   单元格写法（主体 + 角色，成对出现；空白分隔，也兼容逗号 / 分号 / 换行）：
//     `xxx@motorola.com read yyy@motorola.com edit`   指定用户的权限
//     `everyone read`                                 所有人只读
//     `everyone edit`                                 所有人可编辑
//     `everyone edit xxx@motorola.com read`           所有人可编辑，但 xxx@motorola.com 只读
//   优先级：项目所有者（该行 user_id）> 具体人（邮箱）> everyone（所有人）
//     —— 即“以具体人的权限为优先”：everyone = edit 而某邮箱写 read → 该邮箱是 read、其他人是 edit
//        （反之 everyone = read 而某人写 edit → 该人是 edit）。
//   未在权限表里列出、且没有 everyone 的用户 → 看不到、也读不到该项目。
// ========================================
const PERM_EVERYONE = "everyone";   // 特殊主体：所有人（不区分大小写）

// 单个角色词 → 统一角色（read / edit）；无法识别 → ""（视为未授权）
// 兼容写法：readonly / ro / view / viewer → read；write / editor / rw / modify → edit
function normalizePermRole_(word){
  const t = String(word === null || word === undefined ? "" : word).toLowerCase().replace(/[^a-z]/g, "");
  if (!t) return "";
  if (["edit", "editable", "editor", "write", "writable", "rw", "modify", "update"].indexOf(t) >= 0) return "edit";
  if (["read", "readonly", "ro", "view", "viewer", "viewonly", "r"].indexOf(t) >= 0) return "read";
  return "";
}

// 是否是一个“权限主体”token：邮箱（含 @），或 everyone（所有人）
function isPermissionSubject_(token){
  const t = String(token === null || token === undefined ? "" : token).trim();
  if (!t) return false;
  if (t.toLowerCase() === PERM_EVERYONE) return true;
  return t.indexOf("@") >= 0;
}

// 权限主体 token → 规范 key（邮箱小写；everyone 统一成 everyone）
function permissionSubjectKey_(token){
  const t = String(token === null || token === undefined ? "" : token).trim().toLowerCase();
  return (t === PERM_EVERYONE) ? PERM_EVERYONE : t;
}

// 权限字符串 → { 主体: "read" | "edit" }（主体 = 邮箱小写，或 everyone）
//   - 角色词跟在对应主体之后；读到下一个主体（邮箱 / everyone）为止，取其中第一个可识别的角色词；
//   - 缺角色词的主体视为未授权；同一主体出现多次 → 取更高权限（edit > read）。
function parseUserPermission_(raw){
  const out = {};
  if (raw === null || raw === undefined) return out;
  const tokens = String(raw)
    .replace(/[\r\n,;，；、]+/g, " ")
    .split(/\s+/)
    .filter(function(t){ return !!t; });
  for (let i = 0; i < tokens.length; i++){
    if (!isPermissionSubject_(tokens[i])) continue;                // 既不是邮箱也不是 everyone → 跳过
    const subject = permissionSubjectKey_(tokens[i]);
    let role = "";
    for (let j = i + 1; j < tokens.length && !isPermissionSubject_(tokens[j]); j++){
      const r = normalizePermRole_(tokens[j]);
      if (r){ role = r; break; }                                   // 主体后第一个可识别角色词
    }
    if (!role) continue;
    if (out[subject] === "edit") continue;                         // 已有更高权限
    out[subject] = role;
  }
  return out;
}

// { 主体: 角色 } → 规范化字符串（everyone 排最前，其余按邮箱排序，便于人工核对）
function formatPermissionMap_(map){
  const keys = Object.keys(map || {});
  keys.sort(function(a, b){
    if (a === PERM_EVERYONE) return -1;
    if (b === PERM_EVERYONE) return 1;
    return a < b ? -1 : (a > b ? 1 : 0);
  });
  return keys.map(function(subject){
    return subject + " " + map[subject];
  }).join(" ");
}

// 多条重复行的权限合并（并集；同一主体取更高权限）→ 规范化字符串
function mergePermissionStrings_(list){
  const merged = {};
  (list || []).forEach(function(raw){
    const map = parseUserPermission_(raw);
    Object.keys(map).forEach(function(subject){
      if (merged[subject] !== "edit") merged[subject] = map[subject];
    });
  });
  return formatPermissionMap_(merged);
}

// 邮箱比较（大小写不敏感）
function sameEmail_(a, b){
  return String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();
}

// 当前用户对“某一行项目”的权限：owner（所有者）/ edit / read / ""（无权限）
//   优先级：项目所有者 > 具体人（邮箱）> everyone（所有人）
function getPermissionFor_(row, email){
  return getPermissionInfo_(row, email).permission;
}

// 同上，并给出权限来源（便于前端 / 排错时说明“为什么有这个权限”）：
//   owner（本人就是项目所有者）| explicit（权限表里明确写了本人邮箱）| everyone（everyone 授权）| ""（无权限）
function getPermissionInfo_(row, email){
  if (!row) return { permission: "", source: "" };
  const me = String(email || "").trim().toLowerCase();
  if (!me) return { permission: "", source: "" };
  if (sameEmail_(row.user_id, me)) return { permission: "owner", source: "owner" };  // 该行 user_id = 项目所有者
  const map = parseUserPermission_(row.user_permission);
  if (map[me]) return { permission: map[me], source: "explicit" };                   // 具体人优先于 everyone
  if (map[PERM_EVERYONE]) return { permission: map[PERM_EVERYONE], source: "everyone" };
  return { permission: "", source: "" };
}

// updated_at 统一成 ISO 字符串（兼容单元格被 Sheets 解析成 Date 的情况）
function toIsoString_(v) {
  if (v instanceof Date) return v.toISOString();
  return String(v || "");
}
function toTime_(v) {
  if (v instanceof Date) return v.getTime();
  const t = new Date(String(v)).getTime();
  return isNaN(t) ? 0 : t;
}

// 获取当前登录用户邮箱（前端不用传，后端直接拿）
function getLoginUserEmail(){
  const user = Session.getActiveUser();
  if(!user || !user.getEmail()){
    throw new Error("请先登录Google账号");
  }
  return user.getEmail();
}

// 【后端函数：当前登录用户邮箱（供页面顶部条显示账号）】
//   与 getLoginUserEmail 的区别：取不到账号时不抛异常，直接返回空串 →
//   前端据此隐藏账号显示，不会弹出错误提示。
function api_getLoginUserEmail(){
  try{
    const user = Session.getActiveUser();
    return (user && user.getEmail()) ? String(user.getEmail()) : "";
  }catch(e){
    return "";
  }
}

// 【后端函数：列出当前用户可见的项目】
//   · 自己所有（owner）的项目；
//   · 别人所有、但把当前用户列入 user_permission（read / edit）的共享项目。
// 同一用户/项目只有一条记录，这里再兜底去重一次：
//   1) 同一所有者 + 同一 project_id 只保留最新一条；
//   2) 同一所有者 + 同一 project_name 视为同一个项目，只保留最新一条。
// 结果按 updated_at 倒序；每项带 owner_id 与当前用户对该项目的 permission。
function getProjectList(){
  const me = getLoginUserEmail();
  // 列表只需要项目元数据（不含 gantt_json 分片）→ withJson = false，避免读取 / 拼接几十万字符
  const rows = readGanttRows_(getGanttSheet_(), false).filter(function(r){ return !!r.project_id; });

  // 1) 只保留“当前用户可访问”的行（owner / edit / read），并记下各自的权限
  const visible = [];
  rows.forEach(function(r){
    const info = getPermissionInfo_(r, me);
    if (!info.permission) return;                       // 未授权（且没有 everyone）→ 不可见
    visible.push({ row: r, perm: info.permission, permSource: info.source, ownerKey: String(r.user_id || "").trim().toLowerCase() });
  });

  // 2) 同一所有者 + 同一 project_id 只保留最新一条
  const latestById = {};
  visible.forEach(function(v){
    const key = v.ownerKey + "|" + v.row.project_id;
    const prev = latestById[key];
    if (!prev || toTime_(v.row.updated_at) >= toTime_(prev.row.updated_at)) latestById[key] = v;
  });

  // 3) 同一所有者 + 同名视为同一个项目，只保留最新一条
  const latestByKey = {};
  Object.keys(latestById).forEach(function(k){
    const v = latestById[k];
    const name = String(v.row.project_name || "");
    const key = v.ownerKey + "|" + (name ? ("name:" + name) : ("id:" + v.row.project_id));
    const prev = latestByKey[key];
    if (!prev || toTime_(v.row.updated_at) >= toTime_(prev.row.updated_at)) latestByKey[key] = v;
  });

  return Object.keys(latestByKey)
    .map(function(k){
      const v = latestByKey[k];
      return {
        project_id: v.row.project_id,
        project_name: v.row.project_name,
        project_version: Number(v.row.project_version) || 0,   // 第 4 列：项目版本号
        updated_at: toIsoString_(v.row.updated_at),
        owner_id: String(v.row.user_id || "").trim(),   // 项目所有者（该行 user_id）
        permission: v.perm,                             // owner | edit | read
        permission_source: v.permSource                 // owner | explicit | everyone
      };
    })
    .sort(function(a, b){ return toTime_(b.updated_at) - toTime_(a.updated_at); });
}

// 【后端函数：读取单个项目甘特图】
//   · 自己的项目（owner_id 为空或等于自己）→ 取自己最新的那条记录；
//   · 共享项目（owner_id 指向他人）→ 必须在该行 user_permission 中（read / edit）才可读取。
function loadGanttProject(project_id, owner_id){
  const me = getLoginUserEmail();
  const owner = String(owner_id || "").trim();
  const candidates = readGanttRows_(getGanttSheet_()).filter(function(r){
    if (r.project_id !== project_id) return false;
    return !owner || sameEmail_(r.user_id, owner);
  });

  const accessible = candidates.filter(function(r){ return !!getPermissionFor_(r, me); });
  if (!accessible.length) {
    throw new Error("没有权限访问该项目（请在 ganttData 的 user_permission 中授权）");
  }
  // 自己所有的行优先；同一权限级别取最新一条
  accessible.sort(function(a, b){
    const pa = getPermissionFor_(a, me);
    const pb = getPermissionFor_(b, me);
    if (pa !== pb) return pa === "owner" ? -1 : 1;
    return (toTime_(b.updated_at) - toTime_(a.updated_at)) || (b.rowIndex - a.rowIndex);
  });

  const r = accessible[0];
  return {
    project_id: r.project_id,
    project_name: r.project_name,
    project_version: Number(r.project_version) || 0,   // 第 4 列：项目版本号
    gantt_json: (typeof r.gantt_json === "string") ? r.gantt_json : JSON.stringify(r.gantt_json || {}),
    updated_at: toIsoString_(r.updated_at),
    owner_id: String(r.user_id || "").trim(),
    permission: getPermissionFor_(r, me),
    permission_source: getPermissionInfo_(r, me).source   // owner | explicit | everyone
  };
}

// 【后端函数：保存甘特图】
//   · owner_id 为空（或等于当前用户）→ 保存“自己的项目”：同一用户 + 同一项目只保留一条记录；
//   · owner_id 指向他人 → 共享项目：必须拥有 edit 权限，原地更新“所有者那一行”，
//     不会给自己新建副本行（user_id / user_permission 保持原样）；read 权限 → 抛错。
// 多用户同步（乐观锁，project_version = 第 4 列）：
//   · base_version = 前端“打开项目时 / 上次保存成功后的版本”；
//       与数据库当前版本一致 → 正常保存（版本 +1）；
//       不一致             → 说明别人已经保存过 → 返回 {ok:false, conflict:true, project_version:库里的版本}，
//                            **不写入任何数据**；前端提示“数据库中有新版本，是否覆盖”，
//                            用户确认后再带 force = true 调一次（版本号 = 数据库版本 + 1）。
//   · base_version 缺省 / ≤ 0（老前端、新建项目还没落库）→ 不做版本校验，保持原有行为；
//   · force = true → 跳过版本校验，直接覆盖（仅在用户确认覆盖时由前端传入）。
function saveGanttProject(project_id, project_name, gantt_json_str, owner_id, base_version, force){
  const me = getLoginUserEmail();
  if (!project_id) throw new Error("project_id 不能为空");
  const name = project_name || "";
  const sheet = getGanttSheet_();
  const now = new Date().toISOString();
  const jsonStr = (typeof gantt_json_str === "string") ? gantt_json_str : JSON.stringify(gantt_json_str || {});
  // 按 45000 字符切片：第 1 片 → 第 6 列 … 第 10 片 → 第 15 列；超长直接抛错（不会写半截数据）
  const chunks = splitGanttJson_(jsonStr);
  const rows = readGanttRows_(sheet, false);    // 只需要版本号 / 权限，不必读回 JSON 分片
  const owner = String(owner_id || "").trim();
  // 乐观锁参数：baseVersion 来自前端“打开 / 上次保存成功时的版本”，force = 用户已确认覆盖
  const baseVersion = Number(base_version);
  const checkVersion = isFinite(baseVersion) && baseVersion > 0;
  const forceSave = (force === true) || String(force).toLowerCase() === "true";

  // ---- 共享项目（写入他人所有的行）：必须有 edit 权限 ----
  if (owner && !sameEmail_(owner, me)) {
    const targets = rows.filter(function(r){
      if (!sameEmail_(r.user_id, owner)) return false;
      if (r.project_id === project_id) return true;
      return !!name && r.project_name === name;      // 同名视为同一个项目
    });
    if (!targets.length) throw new Error("找不到该项目（可能已被所有者删除；所有者：" + owner + "）。如需保留当前内容，请使用“另存为”存成自己的新项目");
    targets.sort(function(a, b){
      return (toTime_(b.updated_at) - toTime_(a.updated_at)) || (a.rowIndex - b.rowIndex);
    });
    const keep = targets[0];
    if (getPermissionFor_(keep, me) !== "edit") {
      throw new Error("只读权限：不能保存到项目所有者的记录，请使用“另存为”存成自己的项目");
    }
    // 版本校验：数据库里这条项目的版本（重复行取最大值）与前端打开时的版本比对
    const dbVersion = maxGanttVersion_(targets);
    if (checkVersion && !forceSave && dbVersion !== baseVersion) {
      return ganttVersionConflict_(project_id, dbVersion, baseVersion, keep);   // 不写任何数据
    }
    const version = nextGanttVersion_(dbVersion);
    // 只改 project_name / project_version / updated_at / gantt_json 分片（第 3 ~ 15 列）：
    // user_id（第 1 列）与 user_permission（第 16 列）保持原样
    sheet.getRange(keep.rowIndex, 3, 1, GANTT_PERMISSION_COL - 3)
      .setValues([[name, version, now].concat(chunks)]);
    // 清理历史重复行（行号从大到小删，避免行号偏移）
    targets.slice(1)
      .sort(function(a, b){ return b.rowIndex - a.rowIndex; })
      .forEach(function(r){ sheet.deleteRow(r.rowIndex); });
    return {
      ok: true, msg: "保存成功", mode: "update-shared", owner_id: keep.user_id,
      mergedRows: targets.length, project_id: project_id,
      project_version: version, updated_at: now
    };
  }

  // ---- 自己的项目：同一用户 + 同一项目只保留一条记录 ----
  const hits = rows.filter(function(r){
    if (!sameEmail_(r.user_id, me)) return false;
    if (r.project_id === project_id) return true;
    return !!name && r.project_name === name;   // 同名视为同一个项目
  });

  if (!hits.length) {
    // 前端带着 base_version 来保存，但库里已经没有这条记录 → 说明别人把项目删除了（并发删除）。
    // 不直接重建（否则会把别人删掉的项目悄悄“复活”），交给前端询问是否重新创建；
    // 用户确认后带 force = true 再来一次 → 走下面的 appendRow（版本重新从 1 开始）。
    if (checkVersion && !forceSave) {
      return {
        ok: false, conflict: true, deleted: true, code: "PROJECT_DELETED",
        msg: "该项目已从数据库中被删除（可能其他用户删除），是否重新创建并保存",
        project_id: project_id, project_version: 0, base_version: baseVersion,
        updated_at: "", owner_id: me, user_id: me
      };
    }
    // 首次创建项目：project_version 从 1 开始；
    // 第 16 列 user_permission：新建行留空（由所有者 / 管理员在表里填写共享用户）
    sheet.appendRow([me, project_id, name, 1, now].concat(chunks).concat([""]));
    return {
      ok: true, msg: "保存成功", mode: "insert", project_id: project_id,
      project_version: 1, updated_at: now
    };
  }

  hits.sort(function(a, b){ return a.rowIndex - b.rowIndex; });
  const keep = hits[0];
  // 版本校验：数据库里这条项目的版本（重复行取最大值）与前端打开时的版本比对；
  // 不一致 = 别人已经保存过 → 直接返回冲突，不写任何数据（JSON 分片、updated_at 都保持原样）
  const dbVersion = maxGanttVersion_(hits);
  if (checkVersion && !forceSave && dbVersion !== baseVersion) {
    return ganttVersionConflict_(project_id, dbVersion, baseVersion, keep);
  }
  const version = nextGanttVersion_(dbVersion);   // 每次保存 +1：2、3、4…（覆盖保存 = 数据库版本 + 1）
  // 合并重复行时把权限取并集，避免丢掉别人已被授予的权限
  const mergedPermission = mergePermissionStrings_(hits.map(function(r){ return r.user_permission; }));
  sheet.getRange(keep.rowIndex, 1, 1, GANTT_HEADERS.length)
    .setValues([[me, project_id, name, version, now].concat(chunks).concat([mergedPermission])]);
  // 清理历史重复行（行号从大到小删，避免行号偏移）
  hits.slice(1)
    .sort(function(a, b){ return b.rowIndex - a.rowIndex; })
    .forEach(function(r){ sheet.deleteRow(r.rowIndex); });

  return {
    ok: true, msg: "保存成功", mode: "update", mergedRows: hits.length,
    project_id: project_id, project_version: version, updated_at: now
  };
}

// 【后端函数：重命名项目】
//   · 所有者 或 拥有 edit 权限的共享用户都可以改名（read 权限 → 抛错）；
//   · 同一所有者下不允许与其它项目重名（“一个所有者 + 一个项目名 = 只有一条记录”）。
function renameProject(project_id, new_name, owner_id){
  const me = getLoginUserEmail();
  const sheet = getGanttSheet_();
  const rows = readGanttRows_(sheet, false);     // 重命名不需要 gantt_json 分片
  const owner = String(owner_id || "").trim();
  const targetOwner = owner || me;                        // 未指定 → 自己的项目
  const mine = rows.filter(function(r){
    return sameEmail_(r.user_id, targetOwner) && r.project_id === project_id;
  });
  if (!mine.length) throw new Error("找不到该项目");
  if (!sameEmail_(targetOwner, me) && getPermissionFor_(mine[0], me) !== "edit") {
    throw new Error("只读权限：不能重命名该项目，请使用“另存为”存成自己的项目");
  }
  const name = (new_name === undefined || new_name === null) ? "" : String(new_name).trim();
  if (!name) throw new Error("项目名称不能为空");
  // 禁止与同一所有者下的其它项目重名，否则后继保存会按同名合并，导致两个项目互相覆盖。
  const duplicated = rows.some(function(r){
    return sameEmail_(r.user_id, targetOwner) && r.project_id !== project_id && r.project_name === name;
  });
  if (duplicated) throw new Error("已存在同名项目：" + name);
  // 改名也是一次修改 → 版本号 +1：其它已打开该项目的用户保存时会收到“有新版本”的提示，
  // 不会用旧名称 / 旧内容悄悄把这次改名覆盖掉。
  const version = nextGanttVersion_(maxGanttVersion_(mine));
  mine.forEach(function(r){ sheet.getRange(r.rowIndex, 3, 1, 2).setValues([[name, version]]); });
  return {ok:true, msg:"重命名成功", project_id: project_id, project_name: name, project_version: version};
}

// 【后端函数：删除项目】
// 只有项目所有者（该行 user_id 对应的用户）才能删除；
// 拥有 read / edit 权限的共享用户都不能删除（前端按钮置灰，这里再兜底一次）。
function deleteProject(project_id, owner_id){
  const me = getLoginUserEmail();
  const owner = String(owner_id || "").trim();
  if (owner && !sameEmail_(owner, me)) {
    throw new Error("只有项目所有者才能删除该项目（共享用户不能删除）");
  }
  const sheet = getGanttSheet_();
  const rows = readGanttRows_(sheet, false).filter(function(r){
    return sameEmail_(r.user_id, me) && r.project_id === project_id;
  });
  if (!rows.length) throw new Error("找不到该项目（或当前用户不是项目所有者）");
  rows.sort(function(a, b){ return b.rowIndex - a.rowIndex; });
  rows.forEach(function(r){ sheet.deleteRow(r.rowIndex); });
  return {ok:true, msg:"删除成功"};
}
