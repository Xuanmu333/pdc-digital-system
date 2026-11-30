import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { PRODUCT_CATEGORY_MAPPING, productCategory } from '../src/lib/schedule-product-category.ts';

test('Roadmap omits the category mapping control while retaining the classification rules', () => {
  const page = readFileSync(new URL('../src/app/roadmap/page.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(page, /RoadmapCategoryMapping|Product category mapping/);
  assert.match(page, /workspace-content-surface overflow-auto/);
  for (const [family, category] of Object.entries(PRODUCT_CATEGORY_MAPPING)) assert.equal(productCategory(family), category);
  assert.equal(productCategory('Moto G'), 'Phone');
  assert.equal(productCategory('Watch'), null);
  assert.equal(productCategory('Band'), null);
  const service = readFileSync(new URL('../src/lib/project-schedule-service.ts', import.meta.url), 'utf8');
  assert.match(service, /productCategory\(family\)/);
});
