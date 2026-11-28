#!/usr/bin/env -S deno run --allow-read --allow-write --allow-net --allow-env --allow-sys
/**
 * Runs each studio HTTP demo tool against its live API and keeps what it answered, for
 * `tests/studio/http-demo-smoke.test.ts` to replay. A tool whose API fails keeps its last
 * recording, and the run exits 1 naming it.
 */

import { type RecordedExchange, recordingFetch } from '../tests/fixtures/cassette.ts';
import {
  HTTP_DEMO_TAPE,
  type HttpDemoTape,
  registerDemoHttpTools,
  runDemoTool,
} from '../tests/studio/http-demo.ts';

// why: Nominatim's usage policy allows one request a second.
const NOMINATIM_GAP_MS = 1100;
const NOMINATIM_TOOLS = new Set(['search_places', 'reverse_geocode']);

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function readTape(): Promise<HttpDemoTape> {
  try {
    return JSON.parse(await Deno.readTextFile(HTTP_DEMO_TAPE));
  } catch (err) {
    if (err instanceof Deno.errors.NotFound) return {};
    throw err;
  }
}

const tape = await readTape();
const names = registerDemoHttpTools();
const failures: string[] = [];
for (const name of names) {
  let failed: string | undefined = 'not run';
  for (let attempt = 0; attempt < 2 && failed; attempt++) {
    if (attempt > 0) await wait(1000);
    const exchanges: RecordedExchange[] = [];
    const http = recordingFetch(exchanges);
    failed = await runDemoTool(name, http.fetch);
    await http.drained();
    if (!failed) tape[name] = exchanges;
  }
  if (failed) failures.push(`${name}: ${failed}`);
  if (NOMINATIM_TOOLS.has(name)) await wait(NOMINATIM_GAP_MS);
}
for (const name of Object.keys(tape)) if (!names.includes(name)) delete tape[name];

const sorted = Object.fromEntries(Object.entries(tape).sort(([a], [b]) => a.localeCompare(b)));
await Deno.mkdir(new URL('.', HTTP_DEMO_TAPE), { recursive: true });
await Deno.writeTextFile(HTTP_DEMO_TAPE, `${JSON.stringify(sorted, null, 2)}\n`);
console.log(`recorded ${names.length - failures.length} of ${names.length} HTTP demo tools`);
if (failures.length) {
  console.error(`kept the last recording for:\n${failures.join('\n')}`);
  Deno.exit(1);
}
