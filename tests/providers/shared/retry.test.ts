import { assertEquals, assertRejects } from '@std/assert';
import { TheoremError } from '../../../src/guardrails/error.ts';
import {
  backoffMs,
  isTransientHttp,
  isTransientThrown,
  retryAfterMs,
  retryTransient,
  waitDefault,
} from '../../../src/providers/shared/retry.ts';

function recordWaits(): { waits: number[]; wait: (ms: number) => Promise<void> } {
  const waits: number[] = [];
  return {
    waits,
    wait: (ms) => {
      waits.push(ms);
      return Promise.resolve();
    },
  };
}

function answering(...responses: (Response | Error)[]): {
  calls: () => number;
  send: typeof fetch;
} {
  let calls = 0;
  return {
    calls: () => calls,
    send: () => {
      const next = responses[Math.min(calls++, responses.length - 1)] as Response | Error;
      return next instanceof Error ? Promise.reject(next) : Promise.resolve(next.clone());
    },
  };
}

Deno.test('isTransientHttp flags retryable status codes only', () => {
  for (const status of [408, 429, 500, 502, 503, 504, 529])
    assertEquals(isTransientHttp(status), true);
  for (const status of [200, 400, 401, 403, 404, 409, 501])
    assertEquals(isTransientHttp(status), false);
});

Deno.test('isTransientThrown retries any rejected send, whatever its words', () => {
  assertEquals(isTransientThrown(new TypeError('fetch failed')), true);
  assertEquals(isTransientThrown(new TypeError('Load failed')), true);
  assertEquals(isTransientThrown(new Error('anything at all')), true);
  assertEquals(isTransientThrown(new TheoremError('network', 'no route')), true);
});

Deno.test('isTransientThrown never retries an abort or a timeout', () => {
  assertEquals(
    isTransientThrown(new DOMException('The operation was aborted.', 'AbortError')),
    false,
  );
  assertEquals(isTransientThrown(new DOMException('network timed out', 'TimeoutError')), false);
});

Deno.test('isTransientThrown never retries a failure that already has another kind', () => {
  assertEquals(isTransientThrown(new TheoremError('blocked', 'host refused')), false);
  assertEquals(isTransientThrown(new TheoremError('auth', 'no key')), false);
});

Deno.test('backoffMs doubles from 1s to 8s', () => {
  assertEquals(backoffMs(0), 1000);
  assertEquals(backoffMs(1), 2000);
  assertEquals(backoffMs(2), 4000);
  assertEquals(backoffMs(3), 8000);
  assertEquals(backoffMs(9), 8000);
});

Deno.test('retryAfterMs reads milliseconds, seconds, or a date', () => {
  const now = Date.parse('2026-10-03T12:00:00Z');
  const at = (init: Record<string, string>) => retryAfterMs(new Headers(init), now);
  assertEquals(at({}), undefined);
  assertEquals(at({ 'retry-after-ms': '250' }), 250);
  assertEquals(at({ 'retry-after-ms': '250', 'retry-after': '9' }), 250);
  assertEquals(at({ 'retry-after': '3' }), 3000);
  assertEquals(at({ 'retry-after': '0' }), 0);
  assertEquals(at({ 'retry-after': 'Sat, 03 Oct 2026 12:00:05 GMT' }), 5000);
  assertEquals(at({ 'retry-after': '120' }), 120_000);
  assertEquals(at({ 'retry-after': '-1' }), undefined);
  assertEquals(at({ 'retry-after': 'Sat, 03 Oct 2026 11:59:00 GMT' }), undefined);
  assertEquals(at({ 'retry-after': 'soon' }), undefined);
  assertEquals(at({ 'retry-after': ' ' }), undefined);
});

Deno.test('retryTransient retries a transient status with backoff until it answers', async () => {
  const { waits, wait } = recordWaits();
  const upstream = answering(
    new Response('busy', { status: 503 }),
    new Response('busy', { status: 502 }),
    new Response('ok'),
  );
  const res = await retryTransient(upstream.send, wait)('https://x.test');
  assertEquals(res.status, 200);
  assertEquals(upstream.calls(), 3);
  assertEquals(waits, [1000, 2000]);
});

Deno.test('retryTransient waits what Retry-After asks while it fits the five seconds', async () => {
  const { waits, wait } = recordWaits();
  const upstream = answering(
    new Response('slow down', { status: 429, headers: { 'retry-after': '3' } }),
    new Response('slow down', { status: 429, headers: { 'retry-after': '2' } }),
    new Response('ok'),
  );
  const res = await retryTransient(upstream.send, wait)('https://x.test');
  assertEquals(res.status, 200);
  assertEquals(waits, [3000, 2000]);
});

Deno.test('retryTransient sends a refusal back at once when Retry-After asks for longer than is left', async () => {
  const { waits, wait } = recordWaits();
  const quota = answering(new Response('quota', { status: 429, headers: { 'retry-after': '30' } }));
  const res = await retryTransient(quota.send, wait)('https://x.test');
  assertEquals(res.status, 429);
  assertEquals(await res.text(), 'quota');
  assertEquals(quota.calls(), 1);

  const second = answering(
    new Response('slow down', { status: 429, headers: { 'retry-after': '3' } }),
    new Response('slow down', { status: 429, headers: { 'retry-after': '3' } }),
  );
  assertEquals((await retryTransient(second.send, wait)('https://x.test')).status, 429);
  assertEquals(second.calls(), 2);
  assertEquals(waits, [3000]);
});

Deno.test('retryTransient stops backing off once the next wait would pass five seconds', async () => {
  const { waits, wait } = recordWaits();
  const upstream = answering(new Response('quota', { status: 429 }));
  const res = await retryTransient(upstream.send, wait)('https://x.test');
  assertEquals(res.status, 429);
  assertEquals(await res.text(), 'quota');
  assertEquals(upstream.calls(), 3);
  assertEquals(waits, [1000, 2000]);
});

Deno.test('retryTransient stops after four retries when Retry-After asks for no wait', async () => {
  const { waits, wait } = recordWaits();
  const upstream = answering(
    new Response('busy', { status: 429, headers: { 'retry-after': '0' } }),
  );
  const res = await retryTransient(upstream.send, wait)('https://x.test');
  assertEquals(res.status, 429);
  assertEquals(upstream.calls(), 5);
  assertEquals(waits, [0, 0, 0, 0]);
});

Deno.test('retryTransient sends a non-transient answer back at once', async () => {
  const { waits, wait } = recordWaits();
  for (const status of [200, 400, 401, 404]) {
    const upstream = answering(new Response('x', { status }));
    const res = await retryTransient(upstream.send, wait)('https://x.test');
    assertEquals(res.status, status);
    assertEquals(upstream.calls(), 1);
  }
  assertEquals(waits, []);
});

Deno.test('retryTransient retries a network failure and rethrows the last one', async () => {
  const { waits, wait } = recordWaits();
  const recovered = answering(new TypeError('fetch failed'), new Response('ok'));
  assertEquals((await retryTransient(recovered.send, wait)('https://x.test')).status, 200);
  assertEquals(recovered.calls(), 2);

  const down = answering(new TypeError('fetch failed'));
  const err = await assertRejects(
    () => retryTransient(down.send, wait)('https://x.test'),
    TypeError,
  );
  assertEquals(err.message, 'fetch failed');
  assertEquals(down.calls(), 3);
  assertEquals(waits, [1000, 1000, 2000]);
});

Deno.test('retryTransient rethrows a non-transient error without retrying', async () => {
  const upstream = answering(new TheoremError('blocked', 'host refused'));
  await assertRejects(() => retryTransient(upstream.send, recordWaits().wait)('https://x.test'));
  assertEquals(upstream.calls(), 1);
});

Deno.test('retryTransient stops waiting when the call is aborted', async () => {
  const controller = new AbortController();
  const upstream = answering(
    new Response('busy', { status: 503, headers: { 'retry-after': '4' } }),
  );
  const pending = retryTransient(upstream.send)('https://x.test', { signal: controller.signal });
  queueMicrotask(() => controller.abort(new DOMException('stop', 'AbortError')));
  const err = await assertRejects(() => pending, DOMException);
  assertEquals(err.name, 'AbortError');
  assertEquals(upstream.calls(), 1);
});

Deno.test('waitDefault resolves after the delay and rejects on abort', async () => {
  await waitDefault(0);
  const controller = new AbortController();
  controller.abort();
  await assertRejects(() => waitDefault(10, controller.signal), DOMException);
});

Deno.test('retryTransient takes no wait that reaches the end of the call', async () => {
  const { waits, wait } = recordWaits();
  const busy = answering(new Response('busy', { status: 503 }));
  assertEquals((await retryTransient(busy.send, wait, () => 1000)('https://x.test')).status, 503);
  const asked = answering(
    new Response('slow down', { status: 429, headers: { 'retry-after': '2' } }),
  );
  assertEquals((await retryTransient(asked.send, wait, () => 1500)('https://x.test')).status, 429);
  const down = answering(new TypeError('fetch failed'));
  await assertRejects(
    () => retryTransient(down.send, wait, () => 900)('https://x.test'),
    TypeError,
  );
  assertEquals([busy.calls(), asked.calls(), down.calls(), waits.length], [1, 1, 1, 0]);
});
