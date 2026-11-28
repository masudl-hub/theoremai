import { assertEquals } from '@std/assert';
import { type ReplayDrift, replayFetch } from '../fixtures/cassette.ts';
import {
  HTTP_DEMO_TAPE,
  type HttpDemoTape,
  registerDemoHttpTools,
  runDemoTool,
} from './http-demo.ts';

Deno.test('each travel concierge HTTP tool reads what its API answered when recorded', async () => {
  const tape: HttpDemoTape = JSON.parse(await Deno.readTextFile(HTTP_DEMO_TAPE));
  const names = registerDemoHttpTools();
  assertEquals(
    names.filter((name) => !tape[name]),
    [],
    'a tool with no recording: run `deno task http-demo:record`',
  );
  const failures: string[] = [];
  for (const name of names) {
    const drift: ReplayDrift = { stale: [] };
    const failed = await runDemoTool(name, replayFetch(tape[name], drift));
    if (failed) failures.push(`${name}: ${failed}`);
    for (const stale of drift.stale) failures.push(`${name}: ${stale}`);
  }
  assertEquals(
    failures,
    [],
    'a request that drifted from its recording: run `deno task http-demo:record`',
  );
});
