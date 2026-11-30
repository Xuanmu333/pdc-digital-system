import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import * as integrations from '../src/lib/page-integrations.ts';

test('company sign-in support is scoped to Swift AI on the exact Lenovo Work origin', () => {
  const {swiftIntegration: swift, usesLenovoSignIn} = integrations;
  assert.equal(usesLenovoSignIn(swift), true);
  for (const url of ['https://replacement.example/', 'https://work.lenovo.com.example/', 'https://work.lenovo.com:8443/']) {
    assert.equal(usesLenovoSignIn({...swift, url}), false);
  }
  assert.equal(usesLenovoSignIn({...swift, id: 'other'}), false);
});

const topNav = readFileSync(new URL('../src/components/TopNav.tsx', import.meta.url), 'utf8');
const landing = readFileSync(new URL('../public/pdc-landing.html', import.meta.url), 'utf8');

test('Swift AI opens the same embedded PDC page from desktop, mobile, and landing navigation', () => {
  const links = [...topNav.matchAll(/href="\/ai-assistant"/g)]
    .map((match) => topNav.slice(match.index, match.index + 160));
  assert.equal(links.length, 2);
  for (const link of links) {
    assert.match(link, /target="_blank"/);
    assert.match(link, /rel="noopener noreferrer"/);
  }
  assert.match(landing, /ai\.target = '_blank';/);
  assert.match(landing, /ai\.href = '\/ai-assistant';/);
  assert.match(landing, /ai\.rel = 'noopener noreferrer';/);
});
