/** Roadmap 默认 Price 列表(从上到下,数值从大到小) */
export const DEFAULT_PRICES = [
  "1899", "1599", "1499", "999", "899", "799", "699", "599", "565", "499",
  "449", "399", "349", "299", "280", "279", "249", "229", "199", "179",
  "176", "162", "159", "149", "129", "99", "89", "79", "69", "49",
  "39", "29", "21",
];

/** Roadmap 默认年月范围 */
export const DEFAULT_MONTH_START = "2020-01";
export const DEFAULT_MONTH_END = "2027-12";

/** Roadmap 表头英文月份名(用户指定顺序,用于两级表头的月份行) */
export const MONTH_NAMES = [
  "Jan", "Feb", "March", "April", "May", "June", "July",
  "Aug", "Sep", "Oct", "Nov", "Dec",
] as const;

/** 生成默认年月序列:2020-01 ~ 2027-12(每个月) */
export function generateDefaultMonths(): string[] {
  const [sy, sm] = DEFAULT_MONTH_START.split("-").map(Number);
  const [ey, em] = DEFAULT_MONTH_END.split("-").map(Number);
  const months: string[] = [];
  for (let y = sy; y <= ey; y++) {
    const mStart = y === sy ? sm : 1;
    const mEnd = y === ey ? em : 12;
    for (let m = mStart; m <= mEnd; m++) {
      months.push(`${y}-${String(m).padStart(2, "0")}`);
    }
  }
  return months;
}

/** Schedule 横向固定阶段(用户需求) */
export const PHASES = [
  "PCL",
  "ID Fix",
  "PEL Exit",
  "TR",
  "EVB",
  "EVT",
  "DVT1",
  "DVT2",
  "DVT Exit",
  "PVT",
  "PVT Exit",
  "CF",
  "LE",
  "TA",
  "Pilot",
  "Ramp",
  "OK2Ship",
] as const;

/** Schedule 纵向维度:Gap 由前端自动计算,不存储 */
export const DIMENSIONS = ["POR", "CWV", "Gap"] as const;
export type Dimension = (typeof DIMENSIONS)[number];

/** 工作表名非法字符清洗(Google Sheets 表名不能含 / \ : * ? " < > |) */
export function sanitizeSheetTitle(name: string): string {
  return name.replace(/[/\\:*?"<>|]/g, "_").slice(0, 100);
}

/** Product Family → 胶囊背景色(附件风格淡色标签,深色文字可读) */
export const FAMILY_COLORS: Record<string, string> = {
  Signature: "#D8D3F4", // 紫蓝
  Razr: "#D8D3F4",
  "Moto Edge": "#D8D3F4",
  FCNT: "#F2E4A8", // 暖黄
  "Moto G": "#C9E9EA", // 青色
  "Moto E": "#C9E9EA",
  IoT: "#D9DDE4", // 中性灰
  Earbuds: "#D9DDE4", // 与 IoT 同色
  Watch: "#D9DDE4",
  "Watch/Band": "#D9DDE4",
  Tag: "#D9DDE4",
  Glasses: "#D9DDE4", // 与 IoT 同色
  Accessories: "#D9DDE4",
  PIN: "#D9DDE4",
};

/** Product Family → 胶囊内圆点颜色(同色系加深,增加层次) */
export const FAMILY_DOT_COLORS: Record<string, string> = {
  Signature: "#6756B3",
  Razr: "#6756B3",
  "Moto Edge": "#6756B3",
  FCNT: "#A77A08",
  "Moto G": "#167C80",
  "Moto E": "#167C80",
  IoT: "#5F6978",
  Earbuds: "#5F6978", // 与 IoT 同色系
  Watch: "#5F6978",
  "Watch/Band": "#5F6978",
  Tag: "#5F6978",
  Glasses: "#5F6978", // 与 IoT 同色系
  Accessories: "#5F6978",
  PIN: "#5F6978",
};

/** 可选:完成状态(当前无映射,供后续扩展) */
export const FAMILY_SUCCESS_COLOR = "#16A34A";

/** Onepage 表:项目详情字段(表头 = 字段名,每行一个项目,A 列为 Project 名) */
export const ONEPAGE_FIELDS = [
  "Design Team",
  "Product Family",
  "Network",
  "Dimensions",
  "Weight",
  "SIM",
  "Display",
  "OS",
  "Chipset",
  "Memory",
  "Main Camera",
  "Front Camera",
  "Sound",
  "WLAN",
  "Bluetooth",
  "Sensor",
  "NFC",
  "USB",
  "Biometrics",
  "Water Proof",
  "Battery",
  "Charging",
  "CMF",
  "Colors",
  "SKU",
] as const;

/** Onepage 表:Design Team 单选选项 */
export const DESIGN_TEAM_OPTIONS = ["Inhouse", "ODM"];

/** Onepage 表:Product Family 单选选项 */
export const PRODUCT_FAMILY_OPTIONS = [
  "Moto Edge",
  "Moto G",
  "Moto E",
  "FCNT",
  "Signature",
  "Razr",
  "Watch/Band",
  "Earbuds",
  "Tag",
  "Glasses",
  "Accessories",
  "PIN",
];

/** Onepage 表:SKU 多选选项(值以逗号分隔存储) */
export const SKU_OPTIONS = ["IN", "JP", "NA", "PRC", "ROW", "Global"];
