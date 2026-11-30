import { allMilestones, copyPlan, dateOffset, day, findMilestone, readPlan, removeTimeline, sameId, type Plan, type Timeline } from "./schedule-generator-model";
import { mergeHardwareMain } from "./schedule-main";
import { CAMERA_MILESTONES, HW_MILESTONES, SW_MILESTONES } from "./schedule-dashboard";
import { type StandardCatalog, type StandardCategory, type StandardField } from "./standard-milestone-library";
import { type ProductCategory } from "./schedule-product-category";

export const SW_REGIONS = ["ROW", "NA", "PRC", "JP"] as const;
export const SW_PD = ["NJ", "SH", "XM", "BJ"] as const;
export type ScheduleDomain = "Main" | "SW" | "Camera";
export const requiredScheduleDomains = (category: ProductCategory | null): ScheduleDomain[] => category === "IoT" ? ["Main", "SW"] : ["Main", "SW", "Camera"];
export function assertRequiredScheduleDomains(plan: Plan, category: ProductCategory | null) {
  const missing = requiredScheduleDomains(category).filter(domain => !plan.timelines.some(lane => timelineDomain(lane) === domain));
  if (missing.length) throw new Error(`Add the required timelines before saving: ${missing.join(", ")}.`);
}
export type ScheduleConflict = { project: string; timeline: string; field: string; basis: string; status: string; generator: string };
export type LegacySchedules = { hw: Record<string, string>; sw: Record<string, string>; camera: Record<string, string> };
const normalize = (name: string) => name.trim().toLowerCase().replace(/\s+/g, " ");
const aliases: Record<string, string> = {
  "pel exit": "PEL", pilot: "OK2Pilot", ramp: "OK2Ramp", ok2p: "OK2Pilot", ok2r: "OK2Ramp", ok2s: "OK2Ship",
  "sqr3 exit": "CF-8wks (SQR3 Exit)", "sqr4 exit": "Pre-RRR (SQR4 Exit)",
};
export function timelineDomain(lane: Timeline): ScheduleDomain | null {
  if (lane.independentCopy === true) return null;
  if (lane.scheduleDomain === "Main" || lane.isMain || normalize(lane.name) === "main") return "Main";
  if (lane.scheduleDomain === "Camera" || normalize(lane.name) === "camera") return "Camera";
  if (lane.scheduleDomain === "SW" || /^sw(?:\s|$)/i.test(lane.name)) return "SW";
  return null;
}
export function timelineCategory(lane: Timeline, category: ProductCategory | null): StandardCategory | null {
  const domain = timelineDomain(lane);
  return domain === "SW" ? category ? `SW ${category}` : null : domain;
}
export function renameCustomTimeline(plan: Plan, id: string | number, name: string): Plan {
  const lane = plan.timelines.find(item => sameId(item.id, id));
  if (!lane || timelineDomain(lane)) throw new Error("Main, SW and Camera timeline names cannot be changed.");
  const label = name.trim();
  if (!label || label.length > 150) throw new Error("Enter a timeline name of 1–150 characters.");
  if (timelineDomain({ id, name: label, milestones: [] })) throw new Error("Main, Camera and SW are reserved timeline names.");
  if (plan.timelines.some(item => !sameId(item.id, id) && normalize(item.name) === normalize(label))) throw new Error("A timeline with this name already exists.");
  const next = copyPlan(plan); next.timelines.find(item => sameId(item.id, id))!.name = label;
  return next;
}
export function findStandard(catalog: StandardCatalog, category: StandardCategory, name: string): StandardField | undefined {
  const key = normalize(name), canonical = normalize(aliases[key] ?? name);
  const matches = catalog[category].filter(field => [field.name, ...field.aliases].some(value => normalize(value) === canonical || normalize(value) === key));
  if (matches.length > 1) throw new Error(`Ambiguous standard field: ${category} / ${name}`);
  return matches[0];
}
export function pdSelection(input: unknown, allowEmpty = false): string[] {
  if (!Array.isArray(input) || input.some(value => !SW_PD.includes(value)) || new Set(input).size !== input.length || (!allowEmpty && !input.length)) throw new Error("Select valid SW PD locations.");
  return SW_PD.filter(value => input.includes(value));
}
export function swLaneName(category: ProductCategory | null, region: string, pd: string[]) {
  return `SW ${category ?? "Unclassified"} · ${region} · ${pd.join("+") || "PD not assigned"}`;
}
function uniqueId(plan: Plan, prefix: string) {
  const ids = new Set([...plan.timelines.map(lane => String(lane.id)), ...allMilestones(plan).map(point => String(point.id))]);
  let id = prefix; while (ids.has(id)) id += ":new"; return id;
}
export function ensureScheduleDomains(input: Plan, category: ProductCategory | null, addRequired = true): Plan {
  const plan = copyPlan(input);
  for (const domain of addRequired ? requiredScheduleDomains(category) : []) {
    if (!plan.timelines.some(lane => timelineDomain(lane) === domain)) plan.timelines.push({ id: uniqueId(plan, `domain:${domain}`), name: domain, scheduleDomain: domain, ...(domain === "Main" ? { isMain: true } : {}), ...(domain === "SW" ? { swRegion: "ROW", swPd: [] } : {}), milestones: [] });
  }
  for (const lane of plan.timelines) {
    const domain = timelineDomain(lane); if (!domain) continue;
    lane.scheduleDomain = domain;
    if (domain === "SW") {
      lane.swRegion ??= "ROW"; lane.swPd ??= [];
      lane.name = swLaneName(category, String(lane.swRegion), pdSelection(lane.swPd, true));
    }
  }
  plan.settings.productCategory = category;
  return plan;
}
/** Read-time projection makes library rename/order/retirement apply to every consumer without rewriting dates. */
export function projectStandardFields(input: Plan, catalog: StandardCatalog, category: ProductCategory | null, addRequired = true): Plan {
  const plan = ensureScheduleDomains(input, category, addRequired);
  for (const lane of plan.timelines) {
    const group = timelineCategory(lane, category); if (!group) continue;
    const fields = catalog[group];
    // Seed untouched empty schedules only; an intentionally trimmed lane stays trimmed.
    if (!lane.milestones.length && !lane.standardFieldsInitialized) {
      const defaults = group === "Main"
        ? HW_MILESTONES.flatMap(name => { const field = findStandard(catalog, group, name); return field ? [field] : []; })
        : fields;
      for (const field of defaults.filter(field => !field.retired)) {
        lane.milestones.push({ id: uniqueId(plan, `default:${lane.id}:${field.id}`), name: field.name, standardFieldId: field.id, date: null, cwvDate: null, deps: [] });
      }
    }
    lane.standardFieldsInitialized = true;
    for (const point of lane.milestones) {
      // An unlinked archive is historical data, not a candidate for a renamed standard.
      if (point.scheduleExcluded && !point.standardFieldId) continue;
      const field = point.standardFieldId ? fields.find(field => field.id === point.standardFieldId) : findStandard(catalog, group, point.name);
      if (!field) continue; // Unmapped historical nodes remain intact for review.
      point.standardFieldId = field.id; point.name = field.name;
      if (field.retired || point.scheduleExcluded) {
        if (!point.standardHidden) point.standardOriginalVisible = point.visible !== false;
        point.standardHidden = true; point.visible = false;
      } else if (point.standardHidden) {
        point.visible = point.standardOriginalVisible !== false; delete point.standardHidden; delete point.standardOriginalVisible;
      }
    }
    const order = new Map(fields.map((field, index) => [field.id, index]));
    lane.milestones.sort((a, b) => (order.get(String(a.standardFieldId)) ?? fields.length) - (order.get(String(b.standardFieldId)) ?? fields.length));
  }
  return plan;
}
export function importLegacySchedules(project: string, existing: Plan | null, legacy: LegacySchedules, catalog: StandardCatalog, category: ProductCategory | null) {
  let plan = existing ? copyPlan(existing) : mergeHardwareMain(project, legacy.hw).plan;
  const conflicts: ScheduleConflict[] = [];
  plan = ensureScheduleDomains(plan, category);
  if (plan.settings.domainScheduleSchema !== 1) {
    for (const domain of ["Camera", "SW"] as const) {
      const record = domain === "SW" ? legacy.sw : legacy.camera;
      const names = domain === "SW" ? SW_MILESTONES : CAMERA_MILESTONES;
      let configured: string[] = [];
      if (domain === "SW" && record["Regions Config"]) {
        try { const value = JSON.parse(record["Regions Config"]); if (Array.isArray(value)) configured = value.filter(region => SW_REGIONS.includes(region)); }
        catch { conflicts.push({ project, timeline: "SW", field: "Regions Config", basis: "Mapping", status: record["Regions Config"], generator: "Invalid region configuration" }); }
      }
      const regions = domain === "SW" ? SW_REGIONS.filter(region => region === "ROW" || configured.includes(region) || names.some(name => record[`${name} ${region} POR`] || record[`${name} ${region} CWV`])) : [""];
      for (const region of regions) {
        const candidates = plan.timelines.filter(lane => timelineDomain(lane) === domain && (domain !== "SW" || lane.swRegion === region));
        const populated = names.some(name => record[region && region !== "ROW" ? `${name} ${region} POR` : name] || record[region && region !== "ROW" ? `${name} ${region} CWV` : `${name} CWV`]);
        if (!populated && !configured.includes(region)) continue;
        if (candidates.length > 1) { conflicts.push({ project, timeline: `${domain} ${region}`, field: "Timeline", basis: "Mapping", status: "One legacy row", generator: "Multiple matching timelines" }); continue; }
        let lane = candidates[0];
        if (!lane) { lane = { id: uniqueId(plan, `legacy:${domain}:${region}`), name: domain, scheduleDomain: domain, ...(domain === "SW" ? { swRegion: region, swPd: [] } : {}), milestones: [] }; plan.timelines.push(lane); }
        const group = timelineCategory(lane, category);
        for (const name of names) {
          const values = { date: record[region && region !== "ROW" ? `${name} ${region} POR` : name], cwvDate: record[region && region !== "ROW" ? `${name} ${region} CWV` : `${name} CWV`] };
          if (!values.date && !values.cwvDate) continue;
          const standard = group ? findStandard(catalog, group, name) : undefined;
          const matches = lane.milestones.filter(point => (standard && (point.standardFieldId === standard.id || findStandard(catalog, group!, point.name)?.id === standard.id)) || normalize(point.name) === normalize(name));
          if (matches.length > 1) { conflicts.push({ project, timeline: lane.name, field: name, basis: "Mapping", status: "One legacy field", generator: "Multiple matching milestones" }); continue; }
          let point = matches[0];
          if (!point) { point = { id: uniqueId(plan, `legacy:${domain}:${region}:${name}`), name: standard?.name ?? name, standardFieldId: standard?.id, date: null, cwvDate: null, deps: [] }; lane.milestones.push(point); }
          for (const property of ["date", "cwvDate"] as const) {
            const source = values[property]; if (!source) continue;
            try { day(source); } catch { conflicts.push({ project, timeline: lane.name, field: name, basis: property, status: source, generator: "Invalid legacy date" }); continue; }
            if (point[property] && point[property] !== source) conflicts.push({ project, timeline: lane.name, field: name, basis: property === "date" ? "POR" : "CWV", status: source, generator: point[property]! });
            else if (!point[property]) point[property] = source;
          }
        }
      }
    }
    // Never persist the migration marker when conflicts require a human decision.
    if (!conflicts.length) plan.settings.domainScheduleSchema = 1;
  }
  plan.settings.roadmapProject = project;
  if (!conflicts.length) plan = applyReviewedScheduleCorrection(project, plan, catalog, category);
  return { plan: projectStandardFields(plan, catalog, category), conflicts };
}
/** Reviewed legacy exceptions: keep the old dates archived, never guess replacement dates. */
function applyReviewedScheduleCorrection(project: string, input: Plan, catalog: StandardCatalog, category: ProductCategory | null): Plan {
  if (!["Santos_26", "Parker_27"].includes(project) || input.settings.reviewedScheduleCorrection === 1) return input;
  if (project === "Santos_26" && category !== "IoT") throw new Error("Santos_26 must be classified as IoT in Roadmap before converting its schedule.");
  const plan = projectStandardFields(input, catalog, category);
  const domain = project === "Santos_26" ? "SW" : "Camera";
  const fields = catalog[domain === "SW" ? "SW IoT" : "Camera"].filter(field => !field.retired);
  const parkerRemoved = new Set(["design fix rfq done", "tr", "saturn module for bring up"]);
  for (const lane of plan.timelines.filter(lane => timelineDomain(lane) === domain)) {
    for (const point of lane.milestones) {
      const standard = fields.find(field => field.id === point.standardFieldId);
      if (!standard && (domain === "SW" || parkerRemoved.has(normalize(point.name)))) {
        point.scheduleExcluded = true;
        point.standardHidden = true;
        point.standardOriginalVisible ??= point.visible !== false;
        point.visible = false;
      }
    }
    for (const field of fields) if (!lane.milestones.some(point => point.standardFieldId === field.id)) {
      lane.milestones.push({ id: uniqueId(plan, `reviewed:${lane.id}:${field.id}`), name: field.name, standardFieldId: field.id, date: null, cwvDate: null, deps: [] });
    }
  }
  plan.settings.reviewedScheduleCorrection = 1;
  return plan;
}
export function addSwTimelines(input: Plan, regions: string[], pd: string[], category: ProductCategory | null, addRequired = true): Plan {
  if (!category) throw new Error("Set this project's Product Family in Roadmap before creating SW timelines.");
  const locations = pdSelection(pd);
  if (!regions.length || regions.some(region => !SW_REGIONS.includes(region as typeof SW_REGIONS[number])) || new Set(regions).size !== regions.length) throw new Error("Choose valid optional regions.");
  const plan = ensureScheduleDomains(input, category, addRequired);
  for (const region of regions) {
    if (plan.timelines.some(lane => timelineDomain(lane) === "SW" && lane.swRegion === region && JSON.stringify(lane.swPd) === JSON.stringify(locations))) throw new Error(`SW ${region} / ${locations.join("+")} already exists.`);
    const empty = plan.timelines.find(lane => timelineDomain(lane) === "SW" && lane.swRegion === region && !(lane.swPd as string[]).length);
    if (empty) { empty.swPd = locations; empty.name = swLaneName(category, region, locations); }
    else plan.timelines.push({ id: uniqueId(plan, `sw:${region}:${locations.join("+")}`), name: swLaneName(category, region, locations), scheduleDomain: "SW", swRegion: region, swPd: locations, milestones: [] });
  }
  return plan;
}
export type ScheduleChanges = { domain: ScheduleDomain; lanes: Timeline[] };
export function isPrimaryHw(lane: Timeline) {
  return timelineDomain(lane) === "Main" && (lane.isMain === true || normalize(lane.name) === "main" || lane.hwConfiguration === undefined);
}
function configurationName(value: unknown) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > 80 || normalize(value) === "main") throw new Error("Choose a configuration name of 1–80 characters, other than Main.");
  return value.trim();
}

export function addHwConfiguration(input: Plan, value: string, catalog: StandardCatalog, category: ProductCategory | null): Plan {
  const label = configurationName(value), plan = copyPlan(input);
  const lanes = plan.timelines.filter(lane => timelineDomain(lane) === "Main");
  if (!lanes.some(isPrimaryHw)) throw new Error("Add the Main timeline first.");
  if (lanes.some(lane => normalize(String(lane.hwConfiguration ?? "Main")) === normalize(label))) throw new Error("This HW configuration already exists.");
  if (lanes.length >= 30) throw new Error("A project can have at most 30 HW schedules.");
  plan.timelines.push({ id: crypto.randomUUID(), name: `HW · ${label}`, hwConfiguration: label, scheduleDomain: "Main", isMain: false, milestones: [] });
  return projectStandardFields(plan, catalog, category, false);
}
export function editHwConfiguration(input: Plan, id: Timeline["id"], value: string): Plan {
  const plan = copyPlan(input), lane = plan.timelines.find(item => sameId(item.id, id));
  if (!lane || timelineDomain(lane) !== "Main") throw new Error("Choose an HW timeline.");
  const primary = isPrimaryHw(lane);
  if (primary && normalize(value) === "main") { delete lane.hwConfiguration; return plan; }
  const label = configurationName(value);
  if (plan.timelines.some(other => other !== lane && timelineDomain(other) === "Main" && normalize(String(other.hwConfiguration ?? "Main")) === normalize(label))) throw new Error("This HW configuration already exists.");
  lane.hwConfiguration = label;
  if (primary) { lane.isMain = true; lane.name = "Main"; }
  else lane.name = `HW · ${label}`;
  return plan;
}
export function updateSwTimeline(input: Plan, id: Timeline["id"], region: string, pd: string[], category: ProductCategory | null): Plan {
  const plan = copyPlan(input), lane = plan.timelines.find(item => sameId(item.id, id));
  if (!lane || timelineDomain(lane) !== "SW") throw new Error("Only SW timelines have Region and SW PD settings.");
  if (!SW_REGIONS.includes(region as typeof SW_REGIONS[number])) throw new Error("Choose a valid Region.");
  const locations = pdSelection(pd, !(lane.swPd as string[]).length || lane.milestones.every(point => !point.date && !point.cwvDate));
  if (plan.timelines.some(item => !sameId(item.id, id) && timelineDomain(item) === "SW" && item.swRegion === region && JSON.stringify(pdSelection(item.swPd, true)) === JSON.stringify(locations))) throw new Error("This Region / SW PD combination already exists.");
  lane.swRegion = region; lane.swPd = locations; lane.name = swLaneName(category, region, locations);
  return plan;
}
/** Status submits only its domain; another domain's dates and diagram metadata cannot be overwritten. */
export function patchDomainSchedule(current: Plan, changes: ScheduleChanges, catalog: StandardCatalog, category: ProductCategory | null): Plan {
  const optionalCamera = changes.domain === "Camera" && category === "IoT";
  if (!["Main", "SW", "Camera"].includes(changes.domain) || !Array.isArray(changes.lanes) || !changes.lanes.length && !optionalCamera || changes.lanes.length > 30) throw new Error("Invalid schedule domain.");
  if (changes.domain === "Camera" && changes.lanes.length > 1) throw new Error("Camera must have one timeline.");
  const plan = copyPlan(current), existing = plan.timelines.filter(lane => timelineDomain(lane) === changes.domain);
  if (optionalCamera && !changes.lanes.length) return projectStandardFields(existing.reduce((next, lane) => removeTimeline(next, lane.id), plan), catalog, category);
  const parsed = readPlan({ ...plan, timelines: changes.lanes, generator: { version: 1, connections: [] } }).timelines;
  if (changes.domain === "Main") {
    const primary = parsed.filter(isPrimaryHw);
    const previous = existing.find(isPrimaryHw);
    if (primary.length !== 1 || (previous && !sameId(primary[0].id, previous.id))) throw new Error("Keep the original Main schedule.");
    const labels = new Set<string>();
    for (const lane of parsed.filter(lane => lane.hwConfiguration !== undefined)) {
      const label = configurationName(lane.hwConfiguration), key = normalize(label);
      if (labels.has(key)) throw new Error("Invalid or duplicate HW configuration.");
      labels.add(key);
      lane.hwConfiguration = label; lane.name = lane === primary[0] ? "Main" : `HW · ${label}`;
    }
  }
  const used = new Set(allMilestones(plan).filter(point => !existing.some(lane => lane.milestones.some(item => sameId(item.id, point.id)))).map(point => String(point.id)));
  const combos = new Set<string>(), laneIds = new Set<string>();
  for (const lane of parsed) {
    if (laneIds.has(String(lane.id))) throw new Error("Duplicate timeline identity.");
    laneIds.add(String(lane.id));
    if (timelineDomain(lane) !== changes.domain) throw new Error("Cannot change another schedule domain.");
    const previous = existing.find(item => sameId(item.id, lane.id));
    if (plan.timelines.some(item => sameId(item.id, lane.id) && timelineDomain(item) !== changes.domain)) throw new Error("Timeline identity already exists.");
    if (changes.domain === "SW") {
      lane.swPd = pdSelection(lane.swPd, lane.milestones.every(point => !point.date && !point.cwvDate) || !!previous?.milestones.length && JSON.stringify(previous.swPd) === JSON.stringify(lane.swPd));
      if (!SW_REGIONS.includes(lane.swRegion as typeof SW_REGIONS[number])) throw new Error("Invalid SW region.");
      const combo = `${lane.swRegion}:${(lane.swPd as string[]).join("+")}`;
      if (combos.has(combo)) throw new Error("Duplicate region / SW PD combination."); combos.add(combo);
    }
    const group = timelineCategory(lane, category);
    const fieldIds = new Set<string>();
    for (const point of lane.milestones) {
      if (point.standardFieldId) {
        const fieldId = String(point.standardFieldId);
        if (fieldIds.has(fieldId)) throw new Error("Duplicate standard field in a timeline.");
        fieldIds.add(fieldId);
      }
      if (used.has(String(point.id))) throw new Error("Duplicate milestone identity."); used.add(String(point.id));
      const old = previous?.milestones.find(item => sameId(item.id, point.id));
      if (!group && !old) throw new Error("Set the project's Product Family before adding SW fields.");
      const standard = group ? catalog[group].find(field => field.id === point.standardFieldId) : undefined;
      if ((!standard || standard.retired) && !old) throw new Error("Choose an active standard field.");
      if (old && old.standardFieldId !== point.standardFieldId) throw new Error("Existing field identity cannot change.");
    }
    // Omitted nodes are archived, not destroyed, so dates and graph links can be restored.
    for (const old of previous?.milestones ?? []) if (!lane.milestones.some(point => sameId(point.id, old.id))) lane.milestones.push({ ...old, scheduleExcluded: true });
  }
  for (const old of existing) if (!parsed.some(lane => sameId(lane.id, old.id))) throw new Error("Keep existing timelines; trim their fields instead.");
  plan.timelines = plan.timelines.map(lane => parsed.find(item => sameId(item.id, lane.id)) ?? lane);
  plan.timelines.push(...parsed.filter(lane => !existing.some(item => sameId(item.id, lane.id))));
  for (const edge of plan.generator.connections) {
    const source = findMilestone(plan, edge.source), target = findMilestone(plan, edge.target);
    if (source?.date && target?.date) edge.offset = dateOffset(source.date, target.date, plan.holidays);
  }
  return projectStandardFields(plan, catalog, category);
}
