import { NextResponse } from "next/server";
import { requireEditor, requireViewer } from "@/lib/auth-guard";
import { getAccessProfile, permissionFor } from "@/lib/access-approval";
import { loadRoadmapProjects } from "@/lib/roadmap-project-options";
import { RESOURCE_ARCHIVED_PROJECT, RESOURCE_GROUPS, isValidPeriod, resourceGroup, type AllocationRecord, type CapacityRecord, type ResourceGroupId, type ResourceProjectRow } from "@/lib/resource-model";
import { readResourceData, saveResourcePeriod, saveResourceYear } from "@/lib/resource-sheets";
import { sheetsErrorResponse } from "@/lib/sheets-error";

export const dynamic = "force-dynamic";

const resourceScope = (group: ResourceGroupId) => `resource-${group}`;

export async function GET() {
  const access = await requireViewer("resource");
  if (!access.ok) return access.response;
  try {
    const [profile, data] = await Promise.all([getAccessProfile(access.session.email), readResourceData()]);
    const permissions = Object.fromEntries(RESOURCE_GROUPS.map((group) => [group.id, permissionFor(profile, resourceScope(group.id))]));
    const allowed = new Set(RESOURCE_GROUPS.filter((group) => permissions[group.id]).map((group) => group.id));
    const projects = Object.values(permissions).includes("edit") ? await loadRoadmapProjects() : [];
    return NextResponse.json({
      capacities: data.capacities.filter((item) => allowed.has(item.group)),
      allocations: data.allocations.filter((item) => allowed.has(item.group)),
      projectRows: data.projectRows.filter((item) => allowed.has(item.group)),
      archivedProjects: data.archivedProjects.filter((item) => allowed.has(item.group)),
      projects, permissions, configured: Boolean(process.env.RESOURCE_SPREADSHEET_ID),
    });
  } catch (error) {
    const failure = sheetsErrorResponse(error, "Unable to load resource data");
    console.error("[api/resource] GET", failure.error);
    return NextResponse.json({ error: failure.error }, { status: failure.status });
  }
}

export async function PATCH(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }
  const group = resourceGroup(String(body.group ?? ""));
  const period = String(body.period ?? "");
  if (!group || !isValidPeriod(period, group.cadence)) return NextResponse.json({ error: "Invalid group or period" }, { status: 400 });
  const access = await requireEditor(resourceScope(group.id));
  if (!access.ok) return access.response;
  if (!process.env.RESOURCE_SPREADSHEET_ID) return NextResponse.json({ error: "Resource spreadsheet is not configured" }, { status: 503 });
  if (!Array.isArray(body.capacities) || !Array.isArray(body.allocations) || body.allocations.length > 1000) {
    return NextResponse.json({ error: "Invalid capacity or allocation entries" }, { status: 400 });
  }
  const capacityInputs = body.capacities as unknown[];
  const allocationInputs = body.allocations as unknown[];
  const functions = new Set<string>(group.functions);
  const isEntry = (item: unknown): item is Record<string, unknown> => Boolean(item && typeof item === "object" && !Array.isArray(item));
  if (capacityInputs.length !== functions.size || capacityInputs.some((item) => !isEntry(item)) || allocationInputs.some((item) => !isEntry(item))) {
    return NextResponse.json({ error: "Invalid capacity or allocation entries" }, { status: 400 });
  }
  const capacityRows = capacityInputs as Record<string, unknown>[];
  const allocationRows = allocationInputs as Record<string, unknown>[];
  if (new Set(capacityRows.map((item) => String(item.function))).size !== functions.size ||
    capacityRows.some((item) => !functions.has(String(item.function)) || !Number.isFinite(item.headcount) || Number(item.headcount) < 0) ||
    allocationRows.some((item) => !functions.has(String(item.function)) || !String(item.project ?? "").trim() || !Number.isFinite(item.fte) || Number(item.fte) < 0)) {
    return NextResponse.json({ error: "Invalid function, headcount, project, or FTE" }, { status: 400 });
  }
  const capacities: CapacityRecord[] = capacityRows.map((item) => ({ group: group.id, period, function: String(item.function), headcount: Number(item.headcount) }));
  const allocations: AllocationRecord[] = allocationRows.map((item) => ({ group: group.id, period, function: String(item.function), project: String(item.project).trim(), fte: Number(item.fte), source: String(item.project).trim() === RESOURCE_ARCHIVED_PROJECT ? undefined : "roadmap" }));
  const allocationKeys = allocations.map((item) => `${item.function}\u0000${item.project}`);
  if (new Set(allocationKeys).size !== allocationKeys.length) return NextResponse.json({ error: "A project can appear only once per function and period" }, { status: 400 });

  try {
    const projects = new Set(await loadRoadmapProjects());
    const invalid = [...new Set(allocations.map((item) => item.project).filter((project) => project !== RESOURCE_ARCHIVED_PROJECT && !projects.has(project)))];
    if (invalid.length) return NextResponse.json({ error: `Projects not found in Roadmap: ${invalid.slice(0, 10).join(", ")}` }, { status: 400 });
    await saveResourcePeriod(group.id, period, capacities, allocations);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[api/resource] PATCH", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to save resource data" }, { status: 502 });
  }
}

export async function PUT(request: Request) {
  let body: Record<string, unknown>;
  try { body = await request.json(); }
  catch { return NextResponse.json({ error: "Invalid request body" }, { status: 400 }); }
  const group = resourceGroup(String(body.group ?? ""));
  const year = Number(body.year);
  const archiveInputs = body.archiveChanges ?? [];
  const otherInputs = body.otherProjects ?? [];
  const projectInputs = body.projectRows;
  if (!Array.isArray(projectInputs)) return NextResponse.json({ error: "Refresh Resource before saving projects" }, { status: 409 });
  if (!group || !Number.isInteger(year) || year < 2000 || year > 2100 || !Array.isArray(body.capacities) || !Array.isArray(body.allocations) || !Array.isArray(archiveInputs) || !Array.isArray(otherInputs)) {
    return NextResponse.json({ error: "Invalid group, year, or entries" }, { status: 400 });
  }
  const access = await requireEditor(resourceScope(group.id));
  if (!access.ok) return access.response;
  if (!process.env.RESOURCE_SPREADSHEET_ID) return NextResponse.json({ error: "Resource spreadsheet is not configured" }, { status: 503 });
  const isEntry = (item: unknown): item is Record<string, unknown> => Boolean(item && typeof item === "object" && !Array.isArray(item));
  if (body.capacities.length > 400 || body.allocations.length > 20_000 || projectInputs.length > 20_000 || archiveInputs.length > 20_000 || otherInputs.length > 20_000 ||
    body.capacities.some((item) => !isEntry(item)) || body.allocations.some((item) => !isEntry(item)) || projectInputs.some((item) => !isEntry(item)) || archiveInputs.some((item) => !isEntry(item)) || otherInputs.some((item) => !isEntry(item))) {
    return NextResponse.json({ error: "Invalid capacity or allocation entries" }, { status: 400 });
  }
  const functions = new Set<string>(group.functions);
  const validBase = (item: Record<string, unknown>) =>
    functions.has(String(item.function)) && typeof item.period === "string" &&
    item.period.startsWith(`${year}-`) && isValidPeriod(item.period, group.cadence);
  const validOrder = (item: Record<string, unknown>) => item.order === undefined || (Number.isSafeInteger(item.order) && Number(item.order) >= 0);
  const capacityRows = body.capacities as Record<string, unknown>[];
  const allocationRows = body.allocations as Record<string, unknown>[];
  const projectRowsInput = projectInputs as Record<string, unknown>[];
  const archiveRows = archiveInputs as Record<string, unknown>[];
  const otherRows = otherInputs as Record<string, unknown>[];
  if (capacityRows.some((item) => !validBase(item) || !Number.isFinite(item.headcount) || Number(item.headcount) < 0) ||
    allocationRows.some((item) => !validBase(item) || !validOrder(item) || !String(item.project ?? "").trim() || !Number.isFinite(item.fte) || Number(item.fte) < 0) ||
    projectRowsInput.some((item) => !validBase(item) || !validOrder(item) || !String(item.project ?? "").trim() || String(item.project).trim() === RESOURCE_ARCHIVED_PROJECT || String(item.project).includes("\u0000")) ||
    archiveRows.some((item) => !functions.has(String(item.function)) || !String(item.project ?? "").trim() || String(item.project).trim() === RESOURCE_ARCHIVED_PROJECT || typeof item.archived !== "boolean") ||
    otherRows.some((item) => !functions.has(String(item.function)) || typeof item.project !== "string" || !item.project.trim() || item.project.trim() === RESOURCE_ARCHIVED_PROJECT || item.project.includes("\u0000"))) {
    return NextResponse.json({ error: "Invalid period, function, project, headcount, or FTE" }, { status: 400 });
  }
  const capacities: CapacityRecord[] = capacityRows.map((item) => ({ group: group.id, period: String(item.period), function: String(item.function), headcount: Number(item.headcount) }));
  const otherKeys = otherRows.map((item) => `${item.function}\u0000${String(item.project).trim()}`);
  const otherProjectKeys = new Set(otherKeys);
  const allocations: AllocationRecord[] = allocationRows.map((item) => {
    const functionName = String(item.function);
    const project = String(item.project).trim();
    return { group: group.id, period: String(item.period), function: functionName, project, fte: Number(item.fte), source: project === RESOURCE_ARCHIVED_PROJECT ? undefined : otherProjectKeys.has(`${functionName}\u0000${project}`) ? "other" : "roadmap", order: typeof item.order === "number" ? item.order : undefined };
  });
  const projectRows: ResourceProjectRow[] = projectRowsInput.map((item) => {
    const functionName = String(item.function);
    const project = String(item.project).trim();
    return { group: group.id, period: String(item.period), function: functionName, project, source: otherProjectKeys.has(`${functionName}\u0000${project}`) ? "other" : "roadmap", order: typeof item.order === "number" ? item.order : undefined };
  });
  const capacityKeys = capacities.map((item) => `${item.period}\u0000${item.function}`);
  const allocationKeys = allocations.map((item) => `${item.period}\u0000${item.function}\u0000${item.project}`);
  const allocationProjectKeys = new Set(allocations.map((item) => `${item.function}\u0000${item.project}`));
  const blankKeys = projectRows.map((item) => `${item.function}\u0000${item.project}`);
  const archiveKeys = archiveRows.map((item) => `${item.function}\u0000${String(item.project).trim()}`);
  const allocatedProjects = new Set([...allocationProjectKeys, ...blankKeys]);
  if (new Set(capacityKeys).size !== capacityKeys.length || new Set(allocationKeys).size !== allocationKeys.length || new Set(archiveKeys).size !== archiveKeys.length ||
    new Set(blankKeys).size !== blankKeys.length || blankKeys.some((key) => allocationProjectKeys.has(key)) ||
    new Set(otherKeys).size !== otherKeys.length || otherKeys.some((key) => !allocatedProjects.has(key))) {
    return NextResponse.json({ error: "Duplicate resource entries" }, { status: 400 });
  }

  try {
    const [roadmapProjects, existing] = await Promise.all([loadRoadmapProjects(), readResourceData()]);
    const roadmapNames = new Set(roadmapProjects);
    const existingRoadmapNames = new Set([...existing.allocations, ...existing.projectRows].filter((item) => item.group === group.id && item.period.startsWith(`${year}-`) && item.source === "roadmap").map((item) => item.project));
    const invalid = [...new Set([...allocations, ...projectRows].filter((item) => item.source === "roadmap" && !roadmapNames.has(item.project) && !existingRoadmapNames.has(item.project)).map((item) => item.project))];
    if (invalid.length) return NextResponse.json({ error: `Projects not found in Roadmap: ${invalid.slice(0, 10).join(", ")}` }, { status: 400 });
    await saveResourceYear(group.id, year, capacities, allocations, projectRows, archiveRows.map((item) => ({ function: String(item.function), project: String(item.project).trim(), archived: Boolean(item.archived) })));
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[api/resource] PUT", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to save resource data" }, { status: 502 });
  }
}
