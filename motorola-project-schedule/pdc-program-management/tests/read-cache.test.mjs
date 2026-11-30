import assert from 'node:assert/strict';
import test from 'node:test';
import { createReadCache } from '../src/lib/read-cache.ts';

test('simultaneous reads share one request and reuse its result within the TTL', async () => {
  let calls = 0;
  const cache = createReadCache(1000, async () => ++calls);
  assert.deepEqual(await Promise.all([cache.get(), cache.get(), cache.get()]), [1, 1, 1]);
  assert.equal(await cache.get(), 1);
  assert.equal(calls, 1);
});

test('a failed read is not retained', async () => {
  let calls = 0;
  const cache = createReadCache(1000, async () => {
    if (++calls === 1) throw new Error('quota');
    return calls;
  });
  await assert.rejects(cache.get(), /quota/);
  assert.equal(await cache.get(), 2);
});

test('configured failure backoff prevents a burst of repeated reads', async () => {
  let calls = 0;
  const cache = createReadCache(1000, async () => {
    calls++;
    throw new Error('quota');
  }, 5000);
  await assert.rejects(cache.get(), /quota/);
  await assert.rejects(cache.get(), /quota/);
  assert.equal(calls, 1);
  cache.invalidate();
  await assert.rejects(cache.get(), /quota/);
  assert.equal(calls, 2);
});

test('invalidation prevents an earlier in-flight read from replacing newer data', async () => {
  let resolveOld;
  let calls = 0;
  const cache = createReadCache(1000, () => ++calls === 1
    ? new Promise((resolve) => { resolveOld = resolve; })
    : Promise.resolve('new'));
  const oldRead = cache.get();
  cache.invalidate();
  assert.equal(await cache.get(), 'new');
  resolveOld('old');
  assert.equal(await oldRead, 'old');
  assert.equal(await cache.get(), 'new');
  assert.equal(calls, 2);
});
