/**
 * Serves the scripted Theorem host, plays every case through the web client, and prints one line of
 * JSON: the host's address, what the web client came to in each case, and what it did wrong. The
 * host stays until standard input closes, so that another client can play the same cases.
 *
 * @module
 */

import cases from './cases.json' with { type: 'json' };
import { serveScripted } from './server.ts';
import { type Case, faultsOf, type PlayedOnWeb, playOnWeb } from './web-client.ts';

const { url, close } = serveScripted();
const web: Record<string, PlayedOnWeb> = {};
const faults: string[] = [];
for (const test of cases as Case[]) {
  try {
    const played = await playOnWeb(test, url, 'web');
    web[test.name] = played;
    faults.push(...faultsOf(test, played));
  } catch (err) {
    faults.push(`${test.name}: ${err instanceof Error ? err.message : err}`);
  }
}
console.log(JSON.stringify({ url, cases, web, faults }));
await Deno.stdin.readable.pipeTo(new WritableStream());
await close();
