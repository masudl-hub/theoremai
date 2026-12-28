import { assertEquals } from '@std/assert';
import CASES from './cases.json' with { type: 'json' };
import { serveScripted } from './server.ts';
import { type Case, faultsOf, playOnWeb } from './web-client.ts';

Deno.test('the web client over real HTTP and WebSocket', async (t) => {
  const server = serveScripted();
  try {
    for (const test of CASES as Case[]) {
      await t.step(test.name, async () => {
        assertEquals(faultsOf(test, await playOnWeb(test, server.url, 'web')), []);
      });
    }
  } finally {
    await server.close();
  }
});
