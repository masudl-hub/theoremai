import { assertEquals } from '@std/assert';

Deno.test("TheoremChat's reply slot draws the host values a reply was saved with, after a reload", async () => {
  // why: The built theme imports its icons as `.js`, which Deno loads only with sloppy imports.
  const run = await new Deno.Command(Deno.execPath(), {
    args: [
      'run',
      '-A',
      '--quiet',
      '--unstable-sloppy-imports',
      '--config',
      new URL('../../deno.json', import.meta.url).pathname,
      new URL('./theorem-chat-reload.ts', import.meta.url).pathname,
    ],
    stdout: 'piped',
    stderr: 'piped',
  }).output();
  const err = new TextDecoder().decode(run.stderr);
  assertEquals(run.success, true, err);
  const drawn = JSON.parse(new TextDecoder().decode(run.stdout));
  assertEquals(drawn, {
    marks: [JSON.stringify([{ card: 'join', room: 'r-2' }])],
    given: [{ card: 'join', room: 'r-2' }],
  });
});
