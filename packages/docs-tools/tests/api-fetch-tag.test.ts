import assert from 'node:assert/strict';
import { test, vi } from 'vitest';
import { fetchAPITag } from '../src/api/fetch-tag';

const failure = (stderr: string) => Object.assign(new Error('git fetch failed'), { stderr, code: 128 });

void test('fetches the exact tag over HTTP/2 without retrying success', async () => {
  const run = vi.fn(async () => undefined);
  const pause = vi.fn(async () => undefined);

  await fetchAPITag('/checkout', '2.11.0', run, pause);
  assert.deepEqual(run.mock.calls, [[['-c', 'http.version=HTTP/2', 'fetch', '--depth=1', 'origin', 'refs/tags/2.11.0'], '/checkout']]);
  assert.equal(pause.mock.calls.length, 0);
});

void test('recovers from transient transport failures with bounded backoff', async () => {
  const run = vi.fn().mockRejectedValueOnce(failure('Empty reply from server'))
    .mockRejectedValueOnce(failure('Connection reset by peer')).mockResolvedValue(undefined);
  const pause = vi.fn(async () => undefined);

  await fetchAPITag('/checkout', '2.11.0', run, pause);
  assert.equal(run.mock.calls.length, 3);
  assert.deepEqual(pause.mock.calls, [[1000], [2000]]);
  assert.deepEqual(run.mock.calls.map(call => call[0][1]), ['http.version=HTTP/2', 'http.version=HTTP/1.1', 'http.version=HTTP/1.1']);
  assert.ok(run.mock.calls.every(call => call[0].at(-1) === 'refs/tags/2.11.0' && call[1] === '/checkout'));
});

for (const stderr of ['Error in the HTTP2 framing layer', 'HTTP/2 stream 1 was not closed cleanly: INTERNAL_ERROR', "Unsupported HTTP version 'HTTP/2'"]) {
  void test(`falls back to HTTP/1.1 after a protocol failure: ${stderr}`, async () => {
    const run = vi.fn().mockRejectedValueOnce(failure(stderr)).mockResolvedValue(undefined);

    await fetchAPITag('/checkout', '2.11.0', run, async () => undefined);
    assert.deepEqual(run.mock.calls.map(call => call[0][1]), ['http.version=HTTP/2', 'http.version=HTTP/1.1']);
  });
}

void test('stops immediately when a permanent error follows protocol fallback', async () => {
  const error = failure("fatal: couldn't find remote ref refs/tags/2.11.0");
  const run = vi.fn().mockRejectedValueOnce(failure('Error in the HTTP2 framing layer')).mockRejectedValue(error);
  const pause = vi.fn(async () => undefined);

  await assert.rejects(fetchAPITag('/checkout', '2.11.0', run, pause), error);
  assert.equal(run.mock.calls.length, 2);
  assert.deepEqual(pause.mock.calls, [[1000]]);
});

void test('preserves the final transport error after three attempts', async () => {
  const error = failure('fatal: Empty reply from server');
  const run = vi.fn().mockRejectedValue(error);

  await assert.rejects(fetchAPITag('/checkout', '2.11.0', run, async () => undefined), error);
  assert.equal(run.mock.calls.length, 3);
});

for (const stderr of ["fatal: couldn't find remote ref refs/tags/2.11.0", 'fatal: repository not found',
  'fatal: Authentication failed', 'fatal: permission denied', 'returned error: 403', 'fatal: unknown failure']) {
  void test(`does not retry permanent errors: ${stderr}`, async () => {
    const error = failure(stderr);
    const run = vi.fn().mockRejectedValue(error);
    const pause = vi.fn(async () => undefined);

    await assert.rejects(fetchAPITag('/checkout', '2.11.0', run, pause), error);
    assert.equal(run.mock.calls.length, 1);
    assert.equal(pause.mock.calls.length, 0);
  });
}

void test('retries a killed timeout without swallowing the eventual error', async () => {
  const error = Object.assign(new Error('fetch timeout'), { killed: true, signal: 'SIGTERM' });
  const run = vi.fn().mockRejectedValue(error);

  await assert.rejects(fetchAPITag('/checkout', '2.11.0', run, async () => undefined), error);
  assert.equal(run.mock.calls.length, 3);
});
