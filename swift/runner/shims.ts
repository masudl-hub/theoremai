/**
 * What the shims make of hard input, as plain values. `scripts/swift-core.ts` asks this in Deno and
 * in JavaScriptCore: the engine under the shims must make no difference. That the answers are the
 * right ones is for `tests/web/swift-core.test.ts`.
 *
 * @module
 */

import { Blob } from '../core/blob.ts';
import { atob, btoa, TextDecoder, TextEncoder } from '../core/bytes.ts';
import { structuredClone } from '../core/clone.ts';
import { AbortController, AbortSignal } from '../core/events.ts';
import { DOMException } from '../core/exception.ts';
import { Headers, Response } from '../core/http.ts';
import { ReadableStream } from '../core/streams.ts';
// why: Under the web's own names, `fallow` takes them for the web's classes.
import { URL as Url, URLSearchParams as UrlQuery } from '../core/url.ts';

function outcome(run: () => unknown): unknown {
  try {
    return run();
  } catch (err) {
    return `throws ${err instanceof Error ? err.name : err}`;
  }
}

/** Every 7th character, each inside a name. Equal answers mean equal case and normal forms. */
function names(): string[] {
  const said: string[] = [];
  for (let point = 0x80; point < 0x32000; point += 7) {
    if (point >= 0xd800 && point < 0xe000) continue;
    const char = String.fromCodePoint(point);
    said.push(Url.parse(`http://a${char}b.${char}/${char}?${char}#${char}`)?.href ?? '');
  }
  return said;
}

/** Every pair of bytes in the encodings that have pairs, shortened to a sum. */
function pairs(): unknown[] {
  const bytes = new Uint8Array(3 * 2 ** 16).map((_, at) => {
    const pair = Math.floor(at / 3);
    return [pair >> 8, pair & 0xff, 0x0a][at % 3];
  });
  const labels = ['big5', 'euc-jp', 'euc-kr', 'gb18030', 'iso-2022-jp', 'shift_jis', 'utf-16be'];
  return [...labels, 'windows-1252'].map((label) => {
    let sum = 0;
    for (const char of new TextDecoder(label).decode(bytes)) {
      sum = (Math.imul(sum, 31) + (char.codePointAt(0) ?? 0)) >>> 0;
    }
    return [label, sum];
  });
}

function texts(): unknown[] {
  const hard = [0x41, 0x80, 0xbf, 0xc2, 0xe2, 0x82, 0xed, 0xf0, 0x9f, 0xf4, 0xff];
  const said: unknown[] = [];
  for (let seed = 0; seed < hard.length ** 3; seed++) {
    const at = (place: number) => hard[Math.floor(seed / hard.length ** place) % hard.length];
    const decoder = new TextDecoder();
    const first = decoder.decode(Uint8Array.of(at(0), at(1)), { stream: true });
    said.push([first, decoder.decode(Uint8Array.of(at(2)))]);
  }
  const halves = 'a\ud83d\ude00\ud83d\udc00\ude00é';
  said.push([...new TextEncoder().encode(halves)], btoa('\0\xff\x80a'), atob(' /+ A= '));
  said.push(
    outcome(() => atob('a')),
    outcome(() => btoa('€')),
  );
  said.push(String(new UrlQuery(`a=${halves}&b+c=%ff&=`)));
  return said;
}

async function streams(): Promise<unknown[]> {
  let left = 4;
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      await null;
      if (left-- > 0) controller.enqueue(Uint8Array.of([0x98, 0x9f, 0xf0, 0x80][left % 4]));
      else controller.close();
    },
  });
  const failed = new Response(new ReadableStream({ start: (c) => c.error(new RangeError('x')) }));
  return [
    await new Response(body as unknown as BodyInit).text(),
    await failed.text().catch((err: unknown) => String(err)),
    await new Blob(['a€', Uint8Array.of(0xff)]).slice(1).text(),
    [
      ...new Headers([
        ['B', ' 1 '],
        ['a', '2'],
        ['b', '3'],
      ]),
    ],
  ];
}

function signals(): unknown[] {
  const [stop, heard] = [new AbortController(), [] as string[]];
  const both = AbortSignal.any([stop.signal, new AbortController().signal]);
  both.addEventListener('abort', () => heard.push('both'));
  stop.signal.addEventListener('abort', () => heard.push('own'));
  stop.abort();
  const copied = structuredClone({
    map: new Map([[1, new Date(5)]]),
    error: new RangeError('r'),
  }) as {
    map: Map<number, Date>;
    error: Error;
  };
  return [
    heard,
    String(both.reason),
    [...copied.map],
    String(copied.error),
    outcome(() => structuredClone(() => 1)),
  ];
}

/** The parts of the web's classes that the client does not use today, and an app's own code may. */
function members(): unknown[] {
  const url = new Url('https://a:b@example.com/p?x=1&y=2&x=3#h');
  const said: unknown[] = [url.username, url.password, url.searchParams.get('x')];
  url.search = '?z= 1';
  said.push(url.search, url.href);
  const query = new UrlQuery('x=1&y=2&x=3');
  said.push(query.size, query.get('x'), query.getAll('x'));
  query.set('x', 'é');
  query.append('a', '+');
  query.sort();
  query.delete('y');
  query.forEach((value, name) => {
    said.push([name, value]);
  });
  said.push([...query.keys()], [...query.values()], query.has('y'));
  const { encoding, fatal, ignoreBOM } = new TextDecoder('sjis', { fatal: true });
  said.push(encoding, fatal, ignoreBOM, new TextEncoder().encoding);
  said.push(new DOMException('gone', 'AbortError').code);
  return said;
}

export async function askShims(): Promise<unknown> {
  const plain = {
    names: names(),
    texts: texts(),
    pairs: pairs(),
    streams: await streams(),
    signals: signals(),
    members: members(),
  };
  return JSON.parse(JSON.stringify(plain));
}
