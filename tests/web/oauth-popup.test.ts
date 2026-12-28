import { assertEquals } from '@std/assert';
import {
  isOAuthComplete,
  notifyOAuthComplete,
  OAUTH_CHANNEL,
} from '../../web/src/client/oauth-popup.ts';

const ORIGIN = 'https://app.example';

Deno.test('the chat takes an OAuth completion only for its slot, from its own origin', () => {
  const expected = { slot: 'tracker', origin: ORIGIN };
  const done = { type: 'theorem.oauth_complete', slot: 'tracker' };
  const took = (data: unknown, origin = ORIGIN) => isOAuthComplete({ data, origin }, expected);
  assertEquals(took(done), true);
  assertEquals(took(done, 'https://evil.example'), false);
  assertEquals(took({ ...done, slot: 'other' }), false);
  assertEquals(took({ slot: 'tracker' }), false);
  assertEquals(took('theorem.oauth_complete'), false);
});

Deno.test('the popup says its slot is signed in on the channel, in the shape the chat accepts', async () => {
  const channel = new BroadcastChannel(OAUTH_CHANNEL);
  try {
    const heard = new Promise<unknown>((resolve) => {
      channel.onmessage = (event) => resolve(event.data);
    });
    notifyOAuthComplete('tracker');
    assertEquals(
      isOAuthComplete({ data: await heard, origin: ORIGIN }, { slot: 'tracker', origin: ORIGIN }),
      true,
    );
  } finally {
    channel.close();
  }
});
