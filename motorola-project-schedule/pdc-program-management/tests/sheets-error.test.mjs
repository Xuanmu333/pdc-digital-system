import assert from 'node:assert/strict';
import test from 'node:test';
import { sheetsErrorResponse } from '../src/lib/sheets-error.ts';

test('quota responses are retryable and never expose provider details', () => {
  assert.deepEqual(
    sheetsErrorResponse(new Error('Quota exceeded for project_number:12345'), '读取失败'),
    { error: 'Google Sheets 请求过多，请稍后重试', status: 503 },
  );
  assert.equal(sheetsErrorResponse({ response: { status: 429 } }, '读取失败').status, 503);
});

test('other failures retain a safe route-specific message', () => {
  assert.deepEqual(sheetsErrorResponse(new Error('secret internal details'), '读取失败'), { error: '读取失败', status: 502 });
});
