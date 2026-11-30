export interface NavSubItem {
  label: string;
  path: string;
}

export interface NavGroup {
  /** unique key, also used for dropdown id / aria */
  key: string;
  label: string;
  /** number of dropdown columns (Database 为主,其余两列紧凑布局) */
  columns: number;
  items: NavSubItem[];
}

/**
 * 全局一级导航配置(数据库 / 功能 / 工具箱)。
 * 每个子项对应一个内容页路由。
 */
export const NAV_GROUPS: NavGroup[] = [
  {
    key: "database",
    label: "Database",
    columns: 2,
    items: [
      { label: "Roadmap", path: "/roadmap" },
      { label: "Product Status", path: "/schedule" },
      { label: "Schedule", path: "/schedule-all" },
      { label: "Resource", path: "/resource" },
      { label: "Prototype", path: "/prototype" },
      { label: "Development", path: "/development" },
      { label: "Manufacture Issue List", path: "/manufacture-issue-list" },
      { label: "Component", path: "/component" },
      { label: "Tech Exchange", path: "/function/tpm/tech-exchange" },
      { label: "Topic Sharing", path: "/topic-sharing" },
      { label: "Fupan", path: "/fupan" },
    ],
  },
  {
    key: "function",
    label: "Function",
    columns: 2,
    items: [
      { label: "TPM", path: "/function/tpm" },
      { label: "ME", path: "/function/me" },
      { label: "BB", path: "/function/bb" },
      { label: "RF", path: "/function/rf" },
      { label: "ANT", path: "/function/ant" },
      { label: "Audio", path: "/function/audio" },
      { label: "SE", path: "/function/se" },
    ],
  },
  {
    key: "toolbox",
    label: "Toolbox",
    columns: 2,
    items: [
      { label: "Schedule Generator", path: "/toolbox/schedule-generate" },
      { label: "TPM Tools", path: "/toolbox/automation" },
      { label: "Process", path: "/toolbox/process" },
      { label: "Template", path: "/toolbox/template" },
      { label: "Checklist", path: "/toolbox/checklist" },
      { label: "Guidance", path: "/toolbox/guidance" },
      { label: "Big Rule", path: "/toolbox/big-rule" },
      { label: "Others", path: "/toolbox/others" },
    ],
  },
];

export interface NavResolution {
  /** key of the active top-level group, or null when no sub item matches */
  groupKey: string | null;
  /** exact path of the active sub item, or null */
  itemPath: string | null;
}

/**
 * 根据当前 pathname 解析出激活的一级组与二级项。
 * 匹配规则:pathname 等于子项 path,或以 "path/" 开头(允许未来嵌套内容页)。
 */
export function resolveNav(pathname: string): NavResolution {
  if(pathname==="/new-requirement" || pathname==="/weekly-report")return {groupKey:"function",itemPath:"/function/tpm"};
  for (const group of NAV_GROUPS) {
    for (const item of group.items) {
      if (pathname === item.path || pathname.startsWith(`${item.path}/`)) {
        return { groupKey: group.key, itemPath: item.path };
      }
    }
  }
  return { groupKey: null, itemPath: null };
}
