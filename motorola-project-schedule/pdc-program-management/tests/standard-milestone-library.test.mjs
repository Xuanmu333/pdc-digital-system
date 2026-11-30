import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerHooks } from 'node:module';

const hook = registerHooks({ resolve(specifier, context, next) {
  return next(specifier.startsWith('.') && context.parentURL?.includes('/src/lib/') && !specifier.endsWith('.ts') ? `${specifier}.ts` : specifier, context);
} });
const { DEFAULT_STANDARD_FIELDS, STANDARD_CATEGORIES, copyStandardFields, standardCategoryForTimeline, validateStandardFields } = await import('../src/lib/standard-milestone-library.ts');
hook.deregister();

test('four categories load the agreed standard fields in order', () => {
  assert.deepEqual(STANDARD_CATEGORIES, ['Main', 'Camera', 'SW Phone', 'SW IoT']);
  assert.equal(DEFAULT_STANDARD_FIELDS.Main.length, 30);
  assert.deepEqual(DEFAULT_STANDARD_FIELDS.Camera, [
    'Por Exit', 'CMS 1.0', 'RT', 'CMS 2.0', 'BM #1', 'FT 2', 'BM #2',
    'CMS 2.5', '3rd party Apps tune', 'FT 3', 'CMS 3.0', 'Wave1 CF',
    'India CF', 'MR0', 'MR1',
  ]);
  assert.equal(DEFAULT_STANDARD_FIELDS['SW Phone'].length, 69);
  assert.deepEqual(DEFAULT_STANDARD_FIELDS['SW Phone'].slice(18, 21), ['Wave3 CF', 'Wave3 LE', 'Wave3 TA']);
  assert.deepEqual(DEFAULT_STANDARD_FIELDS['SW Phone'].slice(-3), ['MR12 CF', 'MR12 LE', 'MR12 TA']);
  assert.equal(DEFAULT_STANDARD_FIELDS['SW IoT'].length, 39);
  assert.deepEqual(DEFAULT_STANDARD_FIELDS['SW IoT'].slice(-3), ['MR8 CF', 'MR8 RRR', 'MR8 FD']);
});

test('library copies, validates, and finds matching timelines', () => {
  const fields = copyStandardFields(DEFAULT_STANDARD_FIELDS);
  fields.Camera[0] = 'Changed';
  assert.equal(DEFAULT_STANDARD_FIELDS.Camera[0], 'Por Exit');
  assert.equal(validateStandardFields(fields).Camera[0], 'Changed');
  fields.Camera.push('changed');
  assert.throws(() => validateStandardFields(fields), /duplicate/);
  assert.equal(standardCategoryForTimeline('SW-Phone', false), 'SW Phone');
  assert.equal(standardCategoryForTimeline('SW_IoT', false), 'SW IoT');
  assert.equal(standardCategoryForTimeline('Any name', true), 'Main');
  assert.equal(standardCategoryForTimeline('RF', false), null);
});
