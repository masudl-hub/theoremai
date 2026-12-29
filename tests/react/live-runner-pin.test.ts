import { assertEquals } from '@std/assert';
import { runPage } from '../fixtures/react-page.ts';

Deno.test("LiveRunner draws a host's pin between the waveform and the controls, with the captions open or closed, and nothing without one; the camera shows either way", async () => {
  const page = await runPage(new URL('./live-runner-pin.ts', import.meta.url));
  assertEquals(page.success, true, page.stderr);
  const none = { drawn: false, afterWaveform: false, beforeControls: false, parts: 3 };
  const pinned = { drawn: true, afterWaveform: true, beforeControls: true, parts: 4 };
  assertEquals(page.printed, {
    cameras: [true, true],
    none: { open: none, closed: none, toggled: true },
    node: { open: pinned, closed: pinned, toggled: true },
    render: { open: pinned, closed: pinned, toggled: true },
    given: ['helper'],
  });
});
