import assert from 'node:assert/strict';
import { MAIN_MILESTONE_NAMES } from '../../src/lib/schedule-generator-model.ts';
const key = value => String(value).replace(/\s+/g, '').toLowerCase();
const catalog = new Map(MAIN_MILESTONE_NAMES.map(name => [key(name), name]));
const aliases = new Map(Object.entries({ 'PEL Exit': 'PEL', OK2P: 'OK2Pilot', Pilot: 'OK2Pilot', OK2R: 'OK2Ramp', Ramp: 'OK2Ramp', OK2S: 'OK2Ship' }).map(([from,to]) => [key(from),to]));
const canonical = name => catalog.get(key(name)) || aliases.get(key(name));

// Explicit aliases only; an unqualified DVT is never guessed to be DVT1.
export function standardizeMainNames(input) {
  const data = structuredClone(input), plan = data.module === 'planning' ? data.planningData : data;
  const mains = plan.timelines.filter(lane => lane.isMain || key(lane.name) === 'main');
  const changes = [], unresolved = [];
  assert.ok(mains.length <= 1, 'Ambiguous Main timeline.');
  if (!mains.length) return { data, changes, unresolved };
  const main = mains[0], ids = new Set(plan.timelines.flatMap(lane => lane.milestones.map(point => String(point.id))));
  for (const point of [...main.milestones]) {
    const names = String(point.name).split('/').map(canonical);
    if (names.some(name => !name) || new Set(names).size !== names.length) { unresolved.push(point.name); continue; }
    if (names.length === 1) {
      if (point.name !== names[0]) { changes.push({ from: point.name, to: names }); point.name = names[0]; }
      continue;
    }
    assert.ok(names.every(name => !main.milestones.some(other => other !== point && canonical(other.name) === name)), 'Split would duplicate an existing stage.');
    const original = structuredClone(point), points = [point];
    for (const name of names.slice(1)) {
      const base = `${point.id}:main:${key(name)}`; let id = base, suffix = 1;
      while (ids.has(id)) id = `${base}:${suffix++}`;
      ids.add(id);
      const clone = { ...structuredClone(original), id, name, deps: [] };
      // A combined node has no single HW code; derive each split node separately.
      delete clone.hwMilestoneCode;
      points.push(clone);
    }
    point.name = names[0]; delete point.hwMilestoneCode;
    const last = points.at(-1);
    // Existing incoming links reach the first stage, outgoing links leave the last.
    for (const lane of plan.timelines) for (const other of lane.milestones) for (const dep of other.deps || []) {
      if (String(dep.targetId) === String(point.id)) dep.targetId = last.id;
    }
    for (const edge of plan.generator?.connections || []) if (String(edge.source) === String(point.id)) edge.source = last.id;
    for (const link of plan.generator?.timelineLinks || []) if (String(link.source) === String(point.id)) link.source = last.id;
    for (let i = 1; i < points.length; i++) {
      points[i].deps = [{ targetId: points[i-1].id, type: 'from', duration: 0, enabled: true }];
      if (Array.isArray(plan.generator?.connections)) plan.generator.connections.push({ id: `main-split:${points[i].id}`, source: points[i-1].id, target: points[i].id, offset: 0 });
    }
    main.milestones.splice(main.milestones.indexOf(point) + 1, 0, ...points.slice(1));
    changes.push({ from: original.name, to: names });
  }
  return { data, changes, unresolved };
}
