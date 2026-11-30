import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const source = readFileSync(new URL('../src/app/schedule/page.tsx', import.meta.url), 'utf8');
test('Overview uses computed stages instead of the retired manual placement dock', () => {
  assert.doesNotMatch(source, /function ProjectPill\(|PROJECT_DRAG_TYPE|setDraggedProject/);
  assert.match(source, /overviewProjectGroups\(roadmapProjects, payload\)/);
  assert.match(source, /overviewStages\.map\(/);
  assert.match(source, /function StageProjectCard\([\s\S]*?onClick=\{\(\) => onOpen\(project\)\}/);
});
