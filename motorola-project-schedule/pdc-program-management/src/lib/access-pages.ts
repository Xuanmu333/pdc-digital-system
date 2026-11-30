export type AccessPermission = "view" | "edit";

export interface AccessPage {
  id: string;
  label: string;
  path: string;
  group: "Database" | "Function" | "Toolbox" | "AI";
  defaultVisible?: boolean;
}

export function availablePermissions(page: string): AccessPermission[] {
  return page === "function-tpm" ? ["edit"] : isViewOnlyAccessPage(page) ? ["view"] : ["view", "edit"];
}

export const ACCESS_PAGES: AccessPage[] = [
  { id: "roadmap", label: "Roadmap", path: "/roadmap", group: "Database" },
  { id: "schedule", label: "Product Status · Overview", path: "/schedule", group: "Database" },
  { id: "schedule-hw", label: "Product Status · HW Status", path: "/schedule?status=hw", group: "Database" },
  { id: "schedule-sw", label: "Product Status · SW Status", path: "/schedule?status=sw", group: "Database" },
  { id: "schedule-camera", label: "Product Status · Camera Status", path: "/schedule?status=camera", group: "Database" },
  { id: "schedule-all", label: "Schedule", path: "/schedule-all", group: "Database" },
  { id: "resource-pdi-ii", label: "Resource · PDI&II", path: "/resource?tab=pdi-ii", group: "Database" },
  { id: "resource-pdiii", label: "Resource · PDIII", path: "/resource?tab=pdiii", group: "Database" },
  { id: "resource-pdiv", label: "Resource · PDIV", path: "/resource?tab=pdiv", group: "Database" },
  { id: "prototype", label: "Prototype", path: "/prototype", group: "Database" },
  { id: "development", label: "Development", path: "/development", group: "Database" },
  { id: "project-milestones", label: "Key Project Events", path: "/project-milestones", group: "Database" },
  { id: "new-requirement", label: "New Requirement", path: "/new-requirement", group: "Database" },
  { id: "manufacture-issue-list", label: "Manufacture Issue List", path: "/manufacture-issue-list", group: "Database" },
  { id: "component", label: "Component · Details edit & add", path: "/component", group: "Database" },
  { id: "component-aggregated", label: "Component · Aggregated view", path: "/component?permission=aggregated", group: "Database", defaultVisible: false },
  { id: "component-columns", label: "Component · Details columns", path: "/component?permission=columns", group: "Database", defaultVisible: false },
  { id: "function-tech-exchange", label: "Tech Exchange", path: "/function/tpm/tech-exchange", group: "Database" },
  { id: "topic-sharing", label: "Topic Sharing", path: "/topic-sharing", group: "Database" },
  { id: "fupan", label: "Fupan", path: "/fupan", group: "Database" },
  { id: "function-project-resource", label: "Project Resource", path: "/function/tpm/project-resource", group: "Function" },
  { id: "function-odm-reviews", label: "MTR & QBR", path: "/function/tpm/odm-reviews", group: "Function" },
  { id: "function-tpm", label: "TPM Workspace", path: "/function/tpm", group: "Function" },
  { id: "function-me", label: "ME", path: "/function/me", group: "Function" },
  { id: "function-bb", label: "BB", path: "/function/bb", group: "Function" },
  { id: "function-rf", label: "RF", path: "/function/rf", group: "Function" },
  { id: "function-ant", label: "ANT", path: "/function/ant", group: "Function" },
  { id: "function-audio", label: "Audio", path: "/function/audio", group: "Function" },
  { id: "function-se", label: "SE", path: "/function/se", group: "Function" },
  { id: "toolbox-schedule-generate", label: "Schedule Generator", path: "/toolbox/schedule-generate", group: "Toolbox" },
  { id: "toolbox-automation", label: "TPM Tools", path: "/toolbox/automation", group: "Toolbox" },
  { id: "toolbox-process", label: "Process", path: "/toolbox/process", group: "Toolbox" },
  { id: "toolbox-template", label: "Template", path: "/toolbox/template", group: "Toolbox" },
  { id: "toolbox-checklist", label: "Checklist", path: "/toolbox/checklist", group: "Toolbox" },
  { id: "toolbox-guidance", label: "Guidance", path: "/toolbox/guidance", group: "Toolbox" },
  { id: "toolbox-big-rule", label: "Big Rule", path: "/toolbox/big-rule", group: "Toolbox" },
  { id: "toolbox-others", label: "Others", path: "/toolbox/others", group: "Toolbox" },
];

export function pageIdFromPath(pathname: string): string | null {
  if (pathname === "/weekly-report") return "schedule";
  if (pathname === "/resource") return "resource";
  return ACCESS_PAGES.find(
    (page) => !page.path.includes("?") && (pathname === page.path || pathname.startsWith(`${page.path}/`)),
  )?.id ?? null;
}

export function isAccessPageId(value: string): boolean {
  return value === "*" || ACCESS_PAGES.some((page) => page.id === value);
}

export function isViewOnlyAccessPage(value: string): boolean {
  return value === "prototype" || value === "schedule-all" || value === "manufacture-issue-list";
}
