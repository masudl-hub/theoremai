import { assertEquals, assertThrows } from '@std/assert';
import { TheoremError } from '../../mod.ts';
import { createHttpTransport } from '../../web/src/client/transport.ts';
import { WIRE_VERSION, WIRE_VERSION_HEADER } from '../../web/src/client/wire-version.ts';
import { createTheoremHostHandler } from '../../web/src/server/mod.ts';
import { parseLiveOpenMessage } from '../../web/src/server/request-check.ts';
import { TEST_OPERATION_RETENTION_MS } from '../fixtures/retention.ts';

const handler = createTheoremHostHandler({
  operationRetentionMs: TEST_OPERATION_RETENTION_MS,
  profile: { type: 'host', id: 'wire-version', tools: { allow: [] } },
});

const describe = (headers: HeadersInit) =>
  handler(new Request('https://app.test/api/theorem', { headers }));

Deno.test('a host refuses an app whose wire is too old, in words that ask for an update', async () => {
  const response = await describe({ [WIRE_VERSION_HEADER]: '0' });
  const body = await response.json();
  assertEquals(body.errorKind, 'unsupported');
  assertEquals(body.errorCopy, { key: 'session.app_outdated' });
  assertEquals(response.ok, false);
});

Deno.test('a host serves this wire, a newer one, and a page that names none', async () => {
  const served: Record<string, string>[] = [
    {},
    { [WIRE_VERSION_HEADER]: String(WIRE_VERSION) },
    { [WIRE_VERSION_HEADER]: String(WIRE_VERSION + 1) },
  ];
  for (const headers of served) {
    const response = await describe(headers);
    assertEquals(response.status, 200);
    await response.body?.cancel();
  }
});

Deno.test('a wire version that is no version is a request error', async () => {
  const headers = ['one', '', '1.5', '-1', '-0', '+1', '0x1', '1e0', '1, 1', '1;1', 'NaN'];
  for (const version of [...headers, 'Infinity', 'null', '9007199254740993', '9'.repeat(400)]) {
    const response = await describe({ [WIRE_VERSION_HEADER]: version });
    assertEquals((await response.json()).errorKind, 'request', version);
  }
  for (const wire of ['null', '"1"', '1.5', '-1', '1e400', '9007199254740993', 'true', '[1]']) {
    const open = () => parseLiveOpenMessage(`{"type":"open","wire":${wire}}`);
    assertEquals(assertThrows(open, TheoremError).kind, 'request', wire);
  }
});

Deno.test('the client names its wire only when the app asks for it', async () => {
  const sent: (string | null)[] = [];
  for (const sendWireVersion of [undefined, true]) {
    const transport = createHttpTransport({
      endpoint: 'https://app.test/api/theorem',
      sendWireVersion,
      fetch: (_url, init) => {
        sent.push(new Headers(init?.headers).get(WIRE_VERSION_HEADER));
        return Promise.resolve(Response.json({}));
      },
    });
    await transport.steer({ turnId: 't', id: 'm', input: { text: 'hi' } });
  }
  assertEquals(sent, [null, String(WIRE_VERSION)]);
});

Deno.test('a relay refuses a call from an app whose wire is too old', () => {
  const err = assertThrows(() => parseLiveOpenMessage('{"type":"open","wire":0}'), TheoremError);
  assertEquals(err.copy, { key: 'session.app_outdated' });
  assertEquals(parseLiveOpenMessage('{"type":"open","wire":1}'), { type: 'open', wire: 1 });
});
