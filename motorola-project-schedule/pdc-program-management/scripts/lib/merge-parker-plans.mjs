import assert from 'node:assert/strict';
import { readPlan, allMilestones, copyPlan, sameId, day } from '../../src/lib/schedule-generator-model.ts';

/** These two legacy Parker records share milestone IDs; names are editable labels. */
export function mergeParkerPlans(porInput, cwvInput, project) {
  const por = readPlan({ ...porInput, settings: { ...porInput.settings, dateBasis: 'POR' } });
  const cwv = readPlan({ ...cwvInput, settings: { ...cwvInput.settings, dateBasis: 'CWV' } });
  const plan = copyPlan(por), main = plan.timelines.filter(lane => lane.name.trim().toLowerCase() === 'main');
  assert.equal(main.length, 1, 'Parker must have exactly one Main timeline.');
  for (const lane of plan.timelines) lane.isMain = lane === main[0];
  const planned = new Map(plan.timelines.flatMap(lane => lane.milestones.map(point => [String(point.id), { lane, point }])));
  const summary = { project, matched: 0, porOnly: 0, cwvOnly: 0, renamed: [], changedDates: [] };
  const actualIds = new Set();
  for (const actualLane of cwv.timelines) {
    let lane = plan.timelines.find(item => sameId(item.id, actualLane.id));
    if (!lane) { lane = { ...actualLane, isMain: false, milestones: [] }; plan.timelines.push(lane); }
    if (lane.name !== actualLane.name) lane.legacyCwvName = actualLane.name;
    lane.visible = lane.visible !== false || actualLane.visible !== false;
    for (const actual of actualLane.milestones) {
      actualIds.add(String(actual.id));
      const existing = planned.get(String(actual.id));
      if (existing) {
        assert.ok(sameId(existing.lane.id, actualLane.id), `Milestone ${actual.id} moved between timelines; inspect before merging.`);
        assert.ok(!existing.point.cwvDate || existing.point.cwvDate === actual.cwvDate, `Conflicting actual date for ${actual.id}.`);
        existing.point.cwvDate = actual.cwvDate;
        existing.point.visible = existing.point.visible !== false || actual.visible !== false;
        if (existing.point.name !== actual.name) {
          existing.point.legacyCwvName = actual.name;
          summary.renamed.push({ id: actual.id, por: existing.point.name, cwv: actual.name });
        }
        if (existing.point.date && actual.cwvDate && existing.point.date !== actual.cwvDate) summary.changedDates.push({ lane: lane.name, name: existing.point.name, por: existing.point.date, cwv: actual.cwvDate });
        summary.matched++;
      } else {
        // Actual-only points have no inferred plan or scheduling constraint.
        lane.milestones.push({ ...actual, date: null, deps: [], ...(actual.deps.length ? { legacyCwvDependencies: actual.deps } : {}) });
        summary.cwvOnly++;
      }
    }
  }
  summary.porOnly = [...planned.keys()].filter(id => !actualIds.has(id)).length;
  for (const point of allMilestones(plan)) {
    // Legacy base blues are defaults, not deliberate milestone highlights.
    if (['#2176bd', '#247bc2'].includes(String(point.dotColor || '').toLowerCase())) delete point.dotColor;
    else if (!point.color && /^#[0-9a-f]{3,8}$/i.test(point.dotColor || '')) point.color = point.dotColor;
  }
  plan.settings.roadmapProject = project;
  plan.settings.dateBasis = 'POR';
  plan.settings.startDate = main[0].milestones.filter(point => point.date).sort((a,b) => day(a.date) - day(b.date))[0]?.date;
  plan.settings.timeScale = 'month';
  return { plan: readPlan(plan), summary: { ...summary, timelines: plan.timelines.length, milestones: allMilestones(plan).length, porDates: allMilestones(plan).filter(point => point.date).length, cwvDates: allMilestones(plan).filter(point => point.cwvDate).length } };
}
