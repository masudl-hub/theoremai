import { assertEquals, assertStringIncludes } from '@std/assert';
import { labelDefault, TheoremError } from '../../mod.ts';
import { clientFailure, turnFailure } from '../../web/src/client/failure.ts';
import { TheoremStreamError } from '../../web/src/client/transport.ts';

Deno.test('clientFailure keeps the host wording of a stream failure', () => {
  assertEquals(clientFailure(new TheoremStreamError('rate_limit', 'Slow down.', 'HTTP 429')), {
    error: 'Slow down.',
    errorKind: 'rate_limit',
    errorInternal: 'HTTP 429',
  });
});

Deno.test('clientFailure words a stream failure without host wording from the labels', () => {
  assertEquals(clientFailure(new TheoremStreamError('timeout'), { 'error.timeout': 'Too slow.' }), {
    error: 'Too slow.',
    errorKind: 'timeout',
  });
  assertEquals(
    clientFailure(new TheoremStreamError('timeout')).error,
    labelDefault('error.timeout'),
  );
});

Deno.test('clientFailure words a local error for the user and keeps its detail for the builder', () => {
  const cause = new Error('ECONNRESET');
  const { errorStack, ...failure } = clientFailure(
    new TheoremError('network', 'socket reset', { cause }),
    { 'error.network': 'Offline.' },
  );
  assertEquals(failure, {
    error: 'Offline.',
    errorKind: 'network',
    errorInternal: 'socket reset\ncaused by: ECONNRESET',
  });
  assertStringIncludes(errorStack ?? '', 'client-failure.test.ts');
  assertStringIncludes(errorStack ?? '', 'Caused by: Error: ECONNRESET');
});

Deno.test('clientFailure uses the error copy key when one is set', () => {
  const failure = clientFailure(
    new TheoremError('declined', 'user denied search', {
      copy: { key: 'session.tool_denied', params: { tool: 'search' } },
    }),
  );
  assertEquals(failure.errorKind, 'declined');
  assertEquals(failure.error, labelDefault('session.tool_denied', { tool: 'search' }));
});

Deno.test('turnFailure marks a stop as aborted', () => {
  const controller = new AbortController();
  controller.abort();
  assertEquals(
    turnFailure(new TheoremError('network', 'x'), undefined, controller.signal).aborted,
    true,
  );
  assertEquals(turnFailure(new TheoremError('cancelled', 'x')).aborted, true);
  assertEquals(turnFailure(new TheoremError('network', 'x')).aborted, undefined);
});
