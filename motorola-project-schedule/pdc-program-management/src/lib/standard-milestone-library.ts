import { MAIN_MILESTONE_NAMES } from "./schedule-generator-model";
import { defaultOverviewPhase, fieldOverviewPhase, validOverviewPhase } from "./project-overview-phase";
import type { ProjectPhase } from "./schedule-dashboard";

export const STANDARD_CATEGORIES = ["Main", "Camera", "SW Phone", "SW IoT"] as const;
export type StandardCategory = typeof STANDARD_CATEGORIES[number];
export type StandardFields = Record<StandardCategory, string[]>;
export type StandardField = { id: string; name: string; aliases: string[]; retired?: boolean; overviewPhase?: ProjectPhase | null };
export type StandardCatalog = Record<StandardCategory, StandardField[]>;

export function catalogFromFields(fields: StandardFields): StandardCatalog {
  return Object.fromEntries(STANDARD_CATEGORIES.map(category => [category, fields[category].map(name => ({
    id: `${category}:${encodeURIComponent(name)}`, name, aliases: [name],
    ...(category === "Main" ? { overviewPhase: defaultOverviewPhase(name) } : {}),
  }))])) as StandardCatalog;
}

/** Client supplies stable identities, never historical aliases or retirement metadata. */
export function updateStandardCatalog(previous: StandardCatalog, fields: StandardFields, identities: unknown): StandardCatalog {
  if (!identities || typeof identities !== "object") throw new Error("Reload the field library before saving.");
  return Object.fromEntries(STANDARD_CATEGORIES.map(category => {
    const entries = (identities as Record<string, unknown>)[category];
    if (!Array.isArray(entries) || entries.length !== fields[category].length) throw new Error("Invalid field identities.");
    const ids = new Set<string>();
    const next = entries.map((entry, index) => {
      if (!entry || typeof entry.id !== "string" || !entry.id || entry.id.length > 500 || ids.has(entry.id)) throw new Error("Invalid or duplicate field identity.");
      ids.add(entry.id);
      const old = previous[category].find(field => field.id === entry.id) ?? previous[category].find(field => field.retired && field.name.toLowerCase() === fields[category][index].toLowerCase());
      if (!old && !/^[a-f0-9-]{36}$/i.test(entry.id)) throw new Error("Invalid new field identity.");
      const name = fields[category][index];
      if (entry.overviewPhase !== undefined && (category !== "Main" || !validOverviewPhase(entry.overviewPhase))) throw new Error("Invalid Overview phase mapping.");
      if (old) ids.add(old.id);
      return { id: old?.id ?? entry.id, name, aliases: [...new Set([...(old?.aliases ?? []), ...(old ? [old.name] : []), name])],
        ...(category === "Main" ? { overviewPhase: entry.overviewPhase !== undefined ? entry.overviewPhase?.trim() || null : old ? fieldOverviewPhase(old) : defaultOverviewPhase(name) } : {}),
      };
    });
    const combined = [...next, ...previous[category].filter(field => !ids.has(field.id)).map(field => ({ ...field, retired: true }))];
    const names = new Map<string, string>();
    if (new Set(combined.map(field => field.id)).size !== combined.length) throw new Error("Duplicate restored field identity.");
    for (const field of combined) for (const alias of [field.name, ...field.aliases]) {
      const key = alias.trim().toLowerCase().replace(/\s+/g, " ");
      if (names.has(key) && names.get(key) !== field.id) throw new Error(`${category}: ${alias} already belongs to another current or historical field.`);
      names.set(key, field.id);
    }
    return [category, combined];
  })) as StandardCatalog;
}

const CAMERA = [
  "Por Exit", "CMS 1.0", "RT", "CMS 2.0", "BM #1", "FT 2", "BM #2",
  "CMS 2.5", "3rd party Apps tune", "FT 3", "CMS 3.0", "Wave1 CF",
  "India CF", "MR0", "MR1",
];

const SW_PHONE = [
  "SW POR (SQR1 Exit)", "MS0 Exit", "MS1 Exit", "CF-12wks (SQR2 Exit)",
  "Spot Check", "ADR Start", "DF Start", "Feature Complete",
  "CF-8wks (SQR3 Exit)", "Camera CMS3", "Feature Lock",
  "Pre-RRR (SQR4 Exit)", "Wave1 CF", "Wave1 LE", "Wave1 TA",
  "Wave2 CF", "Wave2 LE", "Wave2 TA", "Wave3 CF", "Wave3 LE", "Wave3 TA",
  ...Array.from({ length: 3 }, (_, index) => index + 4).flatMap(wave =>
    ["CF", "LE", "TA"].map(gate => `Wave${wave} ${gate}`)),
  ...Array.from({ length: 13 }, (_, mr) =>
    ["CF", "LE", "TA"].map(gate => `MR${mr} ${gate}`)).flat(),
];

const SW_IOT = [
  "SR1 Exit", "SR2 Exit", "SR3 Exit", "FW FC", "APP FC", "Cloud FC",
  "SR4 Exit", "SR5 Exit", "SR6 Exit", "FW CF", "APP CF", "SR7 Exit",
  ...Array.from({ length: 9 }, (_, mr) =>
    ["CF", "RRR", "FD"].map(gate => `MR${mr} ${gate}`)).flat(),
];

export const DEFAULT_STANDARD_FIELDS: StandardFields = {
  Main: [...MAIN_MILESTONE_NAMES],
  Camera: CAMERA,
  "SW Phone": SW_PHONE,
  "SW IoT": SW_IOT,
};

export function copyStandardFields(fields: StandardFields): StandardFields {
  return Object.fromEntries(STANDARD_CATEGORIES.map(category => [category, [...fields[category]]])) as StandardFields;
}

export function validateStandardFields(value: unknown): StandardFields {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid standard fields.");
  const input = value as Record<string, unknown>;
  if (Object.keys(input).some(key => !STANDARD_CATEGORIES.includes(key as StandardCategory))) throw new Error("Invalid standard field category.");
  return Object.fromEntries(STANDARD_CATEGORIES.map(category => {
    const list = input[category];
    if (!Array.isArray(list) || list.length > 200 || list.some(item => typeof item !== "string" || !item.trim() || item.trim().length > 150)) throw new Error(`Invalid ${category} fields.`);
    const names = list.map(item => item.trim() as string);
    if (new Set(names.map(name => name.toLocaleLowerCase())).size !== names.length) throw new Error(`${category} has duplicate fields.`);
    return [category, names];
  })) as StandardFields;
}

export function standardCategoryForTimeline(name: string, isMain: boolean): StandardCategory | null {
  if (isMain) return "Main";
  const normalized = name.trim().replace(/[-_]+/g, " ").replace(/\s+/g, " ").toLocaleLowerCase();
  return STANDARD_CATEGORIES.find(category => category.toLocaleLowerCase() === normalized) ?? null;
}

