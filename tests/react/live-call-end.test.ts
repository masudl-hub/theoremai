import { assertEquals } from '@std/assert';
import { runPage } from '../fixtures/react-page.ts';

Deno.test("useLiveCall opens the call's audio inside the press and reuses it, and tells the host's latest onCallEnded once how each call ended", async () => {
  const page = await runPage(new URL('./live-call-end.ts', import.meta.url));
  assertEquals(page.success, true, page.stderr);
  const audio = {
    inPress: [['running', 1]],
    connected: ['running'],
    ended: ['closed'],
    sockets: 1,
  };
  assertEquals(page.printed, {
    hostPrepared: { started: [[true, 'running']], ended: [['closed', 1]], sockets: 1 },
    hostPreparedNeverConnects: { started: [[true, 'running']], ended: [['closed', 1]], sockets: 0 },
    refused: { ends: ['failed'], sockets: 0 },
    restarted: { inPress: ['closed', 'running'], connected: ['closed', 'running'], sockets: 2 },
    pressed: audio,
    prepared: audio,
    pending: { ends: ['cancelled'], sockets: 0 },
    failing: { ends: ['failed'] },
    hangUp: { ends: ['second:user'], sockets: 1 },
    unmounted: { ends: ['user'] },
  });
});
