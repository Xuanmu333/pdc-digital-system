import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { registerHooks } from 'node:module';

const moduleUrl = (code) => `data:text/javascript,${encodeURIComponent(code)}`;
const mocks = new Map([
  ['googleapis', moduleUrl(`
    export const google = {
      auth: { GoogleAuth: class {} },
      sheets: () => ({ spreadsheets: {
        get: async () => { globalThis.__settingsQuotaTest.metadata++; return { data: { sheets: [{ properties: { title: 'Access Page Settings' } }] } }; },
        values: {
          get: async () => { globalThis.__settingsQuotaTest.values++; return { data: { values: [['Page ID', 'Page Label', 'Visible'], ['roadmap', 'Roadmap', 'true']] } }; },
          update: async () => { globalThis.__settingsQuotaTest.writes++; },
          append: async () => { globalThis.__settingsQuotaTest.writes++; },
        },
      } }),
    };
  `)],
  ['@/lib/access-pages', moduleUrl('export const ACCESS_PAGES = [{id:"roadmap",label:"Roadmap",defaultVisible:true}];')],
  ['@/lib/read-cache', new URL('../src/lib/read-cache.ts', import.meta.url).href],
]);
const hook = registerHooks({ resolve(specifier, context, next) {
  return next(mocks.get(specifier) ?? specifier, context);
} });
const settings = await import('../src/lib/access-page-settings.ts');
hook.deregister();
after(() => { delete globalThis.__settingsQuotaTest; delete process.env.ACCESS_REQUESTS_SPREADSHEET_ID; });

test('concurrent catalog reads use one metadata read and one values read', async () => {
  process.env.ACCESS_REQUESTS_SPREADSHEET_ID = 'test-spreadsheet';
  globalThis.__settingsQuotaTest = { metadata: 0, values: 0, writes: 0 };
  const results = await Promise.all([settings.listAccessPageSettings(), settings.listAccessPageSettings(), settings.listAccessPageSettings()]);
  assert.ok(results.every((result) => result[0].visible));
  assert.deepEqual(globalThis.__settingsQuotaTest, { metadata: 1, values: 1, writes: 0 });
  await settings.listAccessPageSettings();
  assert.equal(globalThis.__settingsQuotaTest.values, 1);
  await settings.updateAccessPageVisibility('roadmap', false);
  await settings.listAccessPageSettings();
  assert.equal(globalThis.__settingsQuotaTest.values, 3);
});
