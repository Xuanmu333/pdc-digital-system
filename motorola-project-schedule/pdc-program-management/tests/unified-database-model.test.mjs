import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerHooks } from 'node:module';
const hook = registerHooks({ resolve(s, c, next) { if (s.startsWith('.') && !/\.(ts|js|mjs)$/.test(s) && c.parentURL?.includes('/src/lib/')) return next(`${s}.ts`, c); return next(s, c); } });
const { emptyDatabase, encodeSchedule, decodeSchedule, encodeReport, decodeReport, validateDatabase } = await import('../src/lib/unified-database-model.ts');
const { readPlan } = await import('../src/lib/schedule-generator-model.ts');
hook.deregister();
const schedule = { schedule_id: 'schedule-1', project_id: 'project-1', record_type: 'project', schedule_name: 'Test', revision: 8, updated_at: '2026-11-05T00:00:00Z' };
const plan = () => readPlan({ settings: { roadmapProject: 'Test', domainScheduleSchema: 1 }, holidays: [{ id: 1, name: 'Holiday', start: '2026-01-01', end: '2026-01-02', enabled: false }], timelines: [{ id: 1, name: 'Main', isMain: true, milestones: [{ id: 2, name: 'EVT', date: '2026-02-01', cwvDate: null, color: '#123456', deps: [] }, { id: 'node-3', name: 'DVT', date: '2026-03-01', cwvDate: '2026-03-02', scheduleExcluded: true, deps: [] }] }], generator: { version: 1, connections: [{ id: 'edge-1', source: 2, target: 'node-3', offset: 28, lineType: 'dashed' }], annotations: [{ id: 'text', timelineId: 1, date: '2026-02-03', offsetY: 10, text: 'Note', style: { backgroundColor: '#abcdef' } }] } });
test('schedule records preserve identities, cleared actual dates, archived nodes, graph and presentation', () => {
  const data = { ...emptyDatabase(), ...encodeSchedule(schedule, plan()) };
  const restored = decodeSchedule(data, data.schedules[0]);
  assert.equal(restored.timelines[0].id, 1);
  assert.equal(restored.timelines[0].milestones[0].id, 2);
  assert.equal(restored.timelines[0].milestones[0].cwvDate, null);
  assert.equal(restored.timelines[0].milestones[1].scheduleExcluded, true);
  assert.deepEqual(restored.generator.connections, plan().generator.connections);
  assert.deepEqual(restored.generator.annotations, plan().generator.annotations);
  assert.deepEqual(restored.holidays, plan().holidays);
  assert.deepEqual(encodeSchedule(schedule, restored), encodeSchedule(schedule, plan()));
  assert.ok(!data.schedules[0].settings_json.includes('2026-03-02'));
});
test('HW configuration is stored on its own timeline without adding a value to Main', () => {
  const source=plan();
  source.timelines.push({id:'wifi',name:'HW · Wi-Fi',scheduleDomain:'Main',isMain:false,hwConfiguration:'Wi-Fi',milestones:[]});
  const data={...emptyDatabase(),...encodeSchedule(schedule,source)};
  assert.equal(JSON.parse(data.timelines.find(row=>row.timeline_id==='wifi').style_json).hwConfiguration,'Wi-Fi');
  assert.deepEqual(decodeSchedule(data,data.schedules[0]).timelines.map(lane=>lane.hwConfiguration),[undefined,'Wi-Fi']);
});
test('risk records preserve custom items, comments, hidden state and display order', () => {
  const version = { report_version_id: 'v1', project_id: 'project-1', domain: 'HW', section: 'heatmap', week_start: '2026-10-26', revision: 1, saved_at: '', origin: 'weekly' };
  const record = { Display: 'middle', 'Display Label': 'Display label', 'Options Config': JSON.stringify({ hidden: ['Display'], custom: [{ id: 'custom:x', label: 'New risk', risk: 'high' }], order: ['custom:x', 'Display'] }), 'Comments Config': JSON.stringify({ Display: 'Keep comment' }) };
  const data = { ...emptyDatabase(), ...encodeReport(version, record) };
  const restored = decodeReport(data, version), options = JSON.parse(restored['Options Config']);
  assert.equal(restored.Display, 'middle'); assert.equal(restored['Display Label'], 'Display label');
  assert.equal(JSON.parse(restored['Comments Config']).Display, 'Keep comment');
  assert.deepEqual(options.hidden, ['Display']); assert.equal(options.order[0], 'custom:x');
  assert.deepEqual(options.custom, [{ id: 'custom:x', label: 'New risk', risk: 'high' }]);
  assert.deepEqual(encodeReport(version, restored), encodeReport(version, record));
});
test('an unrated custom module survives a database round trip without acquiring a rating', () => {
  const version = { report_version_id:'v1', domain:'Camera', section:'heatmap' };
  const record = { 'Options Config':JSON.stringify({custom:[{id:'custom-new',label:'New module',risk:null}]}) };
  const encoded = encodeReport(version, record);
  assert.equal(encoded.risk_items.find(item => item.item_id === 'custom-new').risk_level, '');
  assert.deepEqual(encodeReport(version, decodeReport({...emptyDatabase(), ...encoded}, version)), encoded);
});
test('summary records preserve rich text, hidden default blocks and custom blocks', () => {
  const version = { report_version_id: 'v2', project_id: 'project-1', domain: 'SW', section: 'summary', week_start: '2026-11-02', revision: 2, saved_at: '', origin: 'weekly' };
  const record = { 'Executive Summary': 'Content', 'Executive Summary Format': '{"type":"doc"}', 'Blocks Config': JSON.stringify({ version: 1, titles: { 'Executive Summary': 'Update' }, hidden: ['default:Key Issue and Risk'], order: ['custom:test', 'default:Executive Summary'], custom: [{ id: 'custom:test', title: 'Extra', body: 'Custom content', format: '' }] }) };
  const data = { ...emptyDatabase(), ...encodeReport(version, record) }, restored = decodeReport(data, version);
  assert.equal(restored['Executive Summary Format'], record['Executive Summary Format']);
  assert.equal(JSON.parse(restored['Blocks Config']).custom[0].body, 'Custom content');
  assert.deepEqual(encodeReport(version, restored), encodeReport(version, record));
});
test('validation rejects duplicate keys and broken references', () => {
  const data = emptyDatabase(); data.projects.push({ project_id: 'project-1', project_name: 'Test' });
  Object.assign(data, encodeSchedule(schedule, plan()));
  assert.doesNotThrow(() => validateDatabase(data));
  data.milestones.push(data.milestones[0]); assert.throws(() => validateDatabase(data), /Duplicate/); data.milestones.pop();
  data.projects = []; assert.throws(() => validateDatabase(data), /Missing project/);
});
