import { PROJECT_PHASES, type ProjectPhase } from "./schedule-dashboard";
import type { Plan } from "./schedule-generator-model";
import type { StandardCatalog, StandardField } from "./standard-milestone-library";
import { canonicalProductFamily } from "./schedule-product-category";
import type { ScheduleDashboardData } from "./schedule-dashboard";

export const COMPLETED_PROJECT = "Complete";
export const OVERVIEW_FAMILY_ORDER = ["Razr", "Signature", "Moto Edge", "Moto G", "Moto E", "FCNT", "Watch/Band", "Earbuds", "Glasses", "Tag", "PIN", "Accessories"];
export function overviewProjectGroups(projects: string[], data: ScheduleDashboardData | null) {
  const groups: Record<ProjectPhase, string[]> = Object.create(null);
  for (const phase of data?.overviewStages ?? PROJECT_PHASES) groups[phase] = [];
  for (const project of projects) {
    if (data?.tables["HW Schedule"][project]?.Phase === COMPLETED_PROJECT) continue;
    const phase = data?.mainSchedules?.[project]?.overviewPhase ?? "Evaluation";
    (groups[phase] ??= []).push(project);
  }
  const rank = (project: string) => {
    const meta=data?.projectMeta[project];
    const index = OVERVIEW_FAMILY_ORDER.indexOf(meta?.familyKey??canonicalProductFamily(meta?.productFamily ?? ""));
    return index < 0 ? OVERVIEW_FAMILY_ORDER.length : index;
  };
  for (const group of Object.values(groups)) group.sort((a, b) => rank(a) - rank(b));
  return groups;
}

const key = (name: string) => name.toLowerCase().replace(/[\s_-]+/g, "");
const DEFAULT_PHASES: Record<string, ProjectPhase> = {
  kickoff: "Evaluation", pcl: "Evaluation", idfix: "Evaluation", pel: "Evaluation", pelexit: "Evaluation", por: "Evaluation",
  tr: "TR", evb: "EVB", evt: "EVT", evt1: "EVT", evt2: "EVT",
  dvt1: "DVT1", dvt1a: "DVT1", dvt1b: "DVT1", dvt1c: "DVT1",
  dvt2: "DVT2", dvt2a: "DVT2", dvt2b: "DVT2", dvt2c: "DVT2", dvtexit: "DVT2",
  pvt: "PVT", pvt1: "PVT", pvt2: "PVT", pvt3: "PVT", pvtexit: "PVT",
  ok2pilot: "Pilot", pilot: "Pilot", ok2ramp: "Ramp", ramp: "Ramp", ok2ship: "OK2Ship",
};

export function defaultOverviewPhase(name: string): ProjectPhase | null {
  return DEFAULT_PHASES[key(name)] ?? null;
}

export function validOverviewPhase(value: unknown): value is ProjectPhase | null {
  return value === null || (typeof value === "string" && value.length <= 80 && !/[\u0000-\u001f\u007f]/.test(value));
}

/** Old libraries inherit defaults; an explicit null means deliberately excluded. */
export function fieldOverviewPhase(field: StandardField): ProjectPhase | null {
  if (field.overviewPhase !== undefined) return field.overviewPhase?.trim() || null;
  return [field.name, ...field.aliases].map(defaultOverviewPhase).find(phase => phase !== null) ?? null;
}

/** Shared labels form one column, ordered by their first active Main milestone. */
export function overviewStages(catalog: StandardCatalog): string[] {
  const stages = [...new Set(catalog.Main.filter(field => !field.retired).map(fieldOverviewPhase).filter((phase): phase is string => phase !== null))];
  if (!stages.includes("Evaluation")) stages.unshift("Evaluation");
  return stages;
}

export function projectOverviewPhase(plan: Plan, catalog: StandardCatalog): ProjectPhase {
  const main = plan.timelines.find(lane => lane.isMain || key(lane.name) === "main");
  const points = (main?.milestones ?? []).filter(point => !point.standardHidden && !point.scheduleExcluded);
  let last: ProjectPhase = "Evaluation";
  // The library order is authoritative; unselected optional milestones never enter this loop.
  for (const field of catalog.Main) {
    if (field.retired) continue;
    const phase = fieldOverviewPhase(field);
    if (!phase) continue;
    const used = points.filter(point => point.standardFieldId
      ? point.standardFieldId === field.id
      : [field.name, ...field.aliases].some(name => key(name) === key(point.name)));
    if (used.some(point => point.cwvDate?.trim())) last = phase;
  }
  return last;
}
