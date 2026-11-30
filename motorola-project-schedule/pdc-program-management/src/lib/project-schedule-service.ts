import { readOnepageProjectMeta, readSchedulePlanTables } from "./sheets";
import { runProjectScheduleMutation, runScheduleOverview } from "./schedule-generate";
import { readStandardMilestoneLibrary } from "./standard-milestone-library-store";
import { COMPLETED_PROJECT, projectOverviewPhase } from "./project-overview-phase";
import { createReadCache } from "./read-cache";
import { canonicalProductFamily, productCategory } from "./schedule-product-category";
import { assertRequiredScheduleDomains, importLegacySchedules, patchDomainSchedule, projectStandardFields, timelineDomain, type ScheduleChanges } from "./project-schedule";
import { allMilestones, readPlan, sameId, type Plan } from "./schedule-generator-model";

export class ProjectScheduleValidationError extends Error {}

const contextCache = createReadCache(15_000, async () => {
  const [tables, metadata] = await Promise.all([readSchedulePlanTables(), readOnepageProjectMeta()]);
  return { tables, metadata };
}, 5_000);
export const invalidateProjectScheduleContext = () => contextCache.invalidate();
export async function projectScheduleContext(project: string) {
  const [context, library] = await Promise.all([contextCache.get(), readStandardMilestoneLibrary()]);
  const meta=context.metadata[project];
  const family = meta?.familyKey ?? canonicalProductFamily(meta?.productFamily || "");
  const category = meta?.productCategory ?? productCategory(family);
  return { library, family, category, legacy: { hw: context.tables['HW Schedule'][project] ?? {}, sw: context.tables['SW Schedule'][project] ?? {}, camera: context.tables['Camera Schedule'][project] ?? {} } };
}
const loading = new Map<string, ReturnType<typeof readProjectSchedule>>();
export function loadProjectSchedule(project: string) {
  const existing = loading.get(project);
  if (existing) return existing;
  const request = readProjectSchedule(project).finally(() => { if (loading.get(project) === request) loading.delete(project); });
  loading.set(project,request);
  return request;
}
async function readProjectSchedule(project: string) {
  const [stored, context] = await Promise.all([runScheduleOverview(project), projectScheduleContext(project)]);
  if (!("plan" in stored)) throw new Error("Unable to load project schedule.");
  const prepared = importLegacySchedules(project, stored.plan ?? null, context.legacy, context.library.catalog, context.category);
  const phase=context.legacy.hw.Phase===COMPLETED_PROJECT?COMPLETED_PROJECT:projectOverviewPhase(prepared.plan, context.library.catalog);
  return { ...prepared, phase, version: stored.version, library: context.library, family: context.family, category: context.category };
}
export async function saveProjectSchedule(project: string, version: number, libraryVersion: number, update: ScheduleChanges | Plan) {
  const result = await runProjectScheduleMutation(project, version, async stored => {
    const context = await projectScheduleContext(project);
    try {
    if (libraryVersion !== context.library.version) throw new Error("The standard fields changed. Reload before saving; your draft has not been saved.");
    const prepared = importLegacySchedules(project, stored, context.legacy, context.library.catalog, context.category);
    if (prepared.conflicts.length) throw new Error("Historical schedule conflicts require review before saving this project.");
    let next: Plan;
    if ("domain" in update) next = patchDomainSchedule(prepared.plan, update as ScheduleChanges, context.library.catalog, context.category);
    else {
      const draft = readPlan(update);
      assertRequiredScheduleDomains(draft, context.category);
      const candidate = projectStandardFields(draft, context.library.catalog, context.category);
      if (candidate.settings.roadmapProject !== project) throw new Error("Project mismatch.");
      next = candidate;
      // Validate each controlled domain, preserving omitted historical fields.
      const baseline = !stored && !allMilestones(prepared.plan).some(point => point.date || point.cwvDate) ? { ...prepared.plan, timelines: [] } : prepared.plan;
      for (const domain of ["Main", "SW", "Camera"] as const) {
        const patch = patchDomainSchedule(baseline, { domain, lanes: candidate.timelines.filter(lane => timelineDomain(lane) === domain) }, context.library.catalog, context.category);
        next.timelines = next.timelines.map(lane => timelineDomain(lane) === domain ? patch.timelines.find(item => sameId(item.id, lane.id))! : lane);
      }
      next = projectStandardFields(next, context.library.catalog, context.category);
    }
    next.settings.domainScheduleSchema = 1;
    next.settings.standardLibraryVersion = context.library.version;
    return next;
    } catch (error) {
      throw new ProjectScheduleValidationError(error instanceof Error ? error.message : "Invalid project schedule.");
    }
  });
  loading.delete(project);
  return result;
}
