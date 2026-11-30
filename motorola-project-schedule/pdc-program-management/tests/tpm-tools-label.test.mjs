import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { ACCESS_PAGES } from '../src/lib/access-pages.ts';
import { NAV_GROUPS } from '../src/lib/nav.ts';

test('landing navigation and access catalog use TPM Tools without changing route or permission ID', () => {
  const landing = readFileSync(new URL('../public/pdc-landing.html', import.meta.url), 'utf8');
  assert.ok(landing.includes("{ label: 'TPM Tools', path: '/toolbox/automation' }"));
  assert.ok(landing.includes("['toolbox-automation','TPM Tools']"));
  assert.doesNotMatch(landing, /Automation Tools/i);
  const page = ACCESS_PAGES.find(page => page.id === 'toolbox-automation');
  assert.equal(page.label, 'TPM Tools');
  assert.equal(page.path, '/toolbox/automation');
  assert.ok(JSON.stringify(NAV_GROUPS).includes('TPM Tools'));
});

test('Function starts with the new TPM workspace, independent of the existing Toolbox page', () => {
  assert.deepEqual(NAV_GROUPS.find(g=>g.key==='function').items[0],{label:'TPM',path:'/function/tpm'});
  const landing=readFileSync(new URL('../public/pdc-landing.html',import.meta.url),'utf8');
  assert.match(landing,/label: 'Function', items: \[\s*\{ label: 'TPM', path: '\/function\/tpm'/);
  assert.equal(ACCESS_PAGES.find(p=>p.path==='/function/tpm').id,'function-tpm');
});
