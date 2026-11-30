import "server-only";

import { splitRoadmapCellProjects } from "@/lib/roadmap-projects";
import { readRoadmap } from "@/lib/sheets";

const PROJECT_CACHE_TTL_MS = 60_000;
let projectCache: { at: number; projects: string[] } | null = null;
let projectRequest: Promise<string[]> | null = null;
export function invalidateRoadmapProjectOptions() { projectCache = null; projectRequest = null; }

export async function loadRoadmapProjects(): Promise<string[]> {
  if (projectCache && Date.now() - projectCache.at < PROJECT_CACHE_TTL_MS) return projectCache.projects;
  if (projectRequest) return projectRequest;

  projectRequest = readRoadmap()
    .then(({ cells }) => {
      const projects = [...new Set(
        Object.values(cells).flatMap((byMonth) =>
          Object.values(byMonth).flatMap(splitRoadmapCellProjects),
        ),
      )].sort();
      projectCache = { at: Date.now(), projects };
      return projects;
    })
    .finally(() => { projectRequest = null; });

  return projectRequest;
}
