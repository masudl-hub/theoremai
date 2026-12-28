import { assertEquals, assertRejects } from '@std/assert';
import { TheoremError } from '../../mod.ts';
import { CHAT_LINES, readNdjsonStream } from '../../web/src/client/transport.ts';

const TEXT = '{"type":"text","text":"Hi"}\n';

/** A stream that sends each of `chunks` `everyMs` apart, then stays open, or ends when `ends`. */
function streamOf(chunks: string[], everyMs: number, headers: HeadersInit, ends: boolean) {
  const encoder = new TextEncoder();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let cancelled = false;
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      const next = () => {
        const chunk = chunks.shift();
        if (chunk === undefined) {
          if (ends) controller.close();
          return;
        }
        controller.enqueue(encoder.encode(chunk));
        timer = setTimeout(next, everyMs);
      };
      next();
    },
    cancel() {
      cancelled = true;
      clearTimeout(timer);
    },
  });
  return { response: new Response(body, { headers }), cancelled: () => cancelled };
}

Deno.test('a stream that misses the keep-alives its host promised is a lost connection', async () => {
  const { response, cancelled } = streamOf([TEXT], 1, { 'x-theorem-keep-alive': '10' }, false);
  const seen: string[] = [];
  const err = await assertRejects(
    () => readNdjsonStream(response, CHAT_LINES, (line) => seen.push(line.type)),
    TheoremError,
  );
  assertEquals(err.kind, 'network');
  assertEquals(seen, ['text']);
  assertEquals(cancelled(), true);
});

Deno.test('blank lines keep a quiet stream open', async () => {
  const beats = Array.from({ length: 8 }, () => '\n');
  // why: The beats span twice the quiet limit of 150 ms.
  const { response } = streamOf([...beats, TEXT], 40, { 'x-theorem-keep-alive': '50' }, true);
  const seen: string[] = [];
  await readNdjsonStream(response, CHAT_LINES, (line) => seen.push(line.type));
  assertEquals(seen, ['text']);
});

Deno.test('with no keep-alive promised, a quiet stream is only waited on', async () => {
  const { response } = streamOf(['\n', TEXT], 80, {}, true);
  const seen: string[] = [];
  await readNdjsonStream(response, CHAT_LINES, (line) => seen.push(line.type));
  assertEquals(seen, ['text']);
});

Deno.test('a keep-alive that is no usable time promises nothing', async () => {
  const headers = ['0', '-5', 'abc', '', '0.5', 'Infinity', 'NaN', '1e9', '20, 20'];
  await Promise.all(
    headers.map(async (every) => {
      const { response } = streamOf(['\n', TEXT], 80, { 'x-theorem-keep-alive': every }, true);
      const seen: string[] = [];
      await readNdjsonStream(response, CHAT_LINES, (line) => seen.push(line.type));
      assertEquals(seen, ['text'], every);
    }),
  );
});

Deno.test('a line cut in half is a lost connection; a whole line of nonsense is only skipped', async () => {
  const read = async (text: string) => {
    const seen: string[] = [];
    await readNdjsonStream(new Response(text), CHAT_LINES, (line) => seen.push(line.type));
    return seen;
  };
  for (const cut of ['{"type":"te', '{', '{"type":"text","text":"H', `${TEXT}{"type"`]) {
    assertEquals((await assertRejects(() => read(cut), TheoremError)).kind, 'network', cut);
  }
  const junk = ['nonsense', 'null', '[]', '7', '{}', '{"type":7}', '{"type":"text","text":5}'];
  assertEquals(await read(`${junk.join('\n')}\r\n \n${TEXT}`), [
    ...junk.map(() => 'malformed'),
    'text',
  ]);
});

Deno.test('a reply the app stops, quiet or mid-line, ends as stopped and not as lost', async () => {
  for (const sent of [TEXT, '{"type":"te']) {
    const { response, cancelled } = streamOf([sent], 1, { 'x-theorem-keep-alive': '5000' }, false);
    const stop = new AbortController();
    setTimeout(() => stop.abort(), 20);
    const err = await assertRejects(
      () => readNdjsonStream(response, CHAT_LINES, () => {}, stop.signal),
      DOMException,
    );
    assertEquals([err.name, cancelled()], ['AbortError', true]);
  }
});
