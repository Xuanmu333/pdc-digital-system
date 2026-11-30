import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerHooks } from 'node:module';
const hook = registerHooks({ resolve(specifier, context, next) {
  return next(specifier === './schedule-dashboard' && context.parentURL?.endsWith('/issue-blocks.ts') ? `${specifier}.ts` : specifier, context);
} });
const { hasBlankIssueBlockTitle, issueBlocks, parseIssueBlocksConfig } = await import('../src/lib/issue-blocks.ts');
hook.deregister();
const { SCHEDULE_TABLES } = await import('../src/lib/schedule-dashboard.ts');

test('existing status columns remain the default blocks with their saved content', () => {
  const sheet = 'HW Issues';
  for (const name of ['HW Issues', 'SW Issues', 'Camera Issues']) assert.equal(SCHEDULE_TABLES[name].at(-1), 'Blocks Config');
  const record = { Schedule: 'Old schedule', 'Schedule Format': '{"bold":true}', 'Key Issue and Risk': 'Old risk' };
  const blocks = issueBlocks(sheet, record, parseIssueBlocksConfig('', sheet));
  assert.deepEqual(blocks.map(block => block.title), ['Schedule', 'Key Issue and Risk']);
  assert.equal(blocks[0].body, 'Old schedule');
  assert.equal(blocks[0].format, '{"bold":true}');
});

test('renaming, hiding and adding blocks do not erase legacy fields', () => {
  const sheet = 'Camera Issues';
  const record = { 'Production Blocker Issues': 'Existing report' };
  const config = parseIssueBlocksConfig(JSON.stringify({
    version: 1,
    titles: { 'Production Blocker Issues': 'Factory blockers' },
    hidden: ['default:HW Key Update and Issues'],
    custom: [{ id: 'custom:abc', title: 'New module', body: 'New report', format: '' }],
  }), sheet);
  const blocks = issueBlocks(sheet, record, config);
  assert.equal(blocks[0].title, 'Factory blockers');
  assert.equal(blocks[0].body, 'Existing report');
  assert.ok(!blocks.some(block => block.id === 'default:HW Key Update and Issues'));
  assert.equal(blocks.at(-1).body, 'New report');
  assert.equal(issueBlocks(sheet, record, { ...config, hidden: [] }).length, blocks.length + 1);
});

test('a visible empty title is rejected, while an archived block keeps its content', () => {
  const sheet = 'SW Issues';
  const config = parseIssueBlocksConfig(JSON.stringify({ version: 1, titles: {}, hidden: [], custom: [{ id: 'custom:abc', title: '', body: 'Keep this', format: '' }] }), sheet);
  assert.equal(hasBlankIssueBlockTitle(config, sheet), true);
  assert.equal(hasBlankIssueBlockTitle({ ...config, hidden: ['custom:abc'] }, sheet), false);
  assert.equal(config.custom[0].body, 'Keep this');
});

test('saved order moves default and custom blocks without changing their content, and deleted blocks can be restored', () => {
  for (const sheet of ['HW Issues', 'SW Issues', 'Camera Issues']) {
    const defaults = issueBlocks(sheet, {}, parseIssueBlocksConfig('', sheet));
    const moved = defaults[0].id;
    const config = parseIssueBlocksConfig(JSON.stringify({
      version: 1, titles: {}, hidden: [moved],
      custom: [{ id: 'custom:abc', title: 'New module', body: 'Keep this', format: '' }],
      order: ['custom:abc', ...defaults.slice(1).map(block => block.id), moved, 'unknown', 'custom:abc'],
    }), sheet);
    assert.deepEqual(config.order, ['custom:abc', ...defaults.slice(1).map(block => block.id), moved]);
    assert.equal(issueBlocks(sheet, {}, config)[0].body, 'Keep this');
    assert.equal(issueBlocks(sheet, {}, config).some(block => block.id === moved), false);
    assert.equal(issueBlocks(sheet, {}, { ...config, hidden: [] }).at(-1).id, moved);
  }
});
