import type { JsonValue } from '@theoremjs/agents';
import type { LiveServerEnvelope } from '../client/live-messages.ts';

/**
 * The text of a host envelope: the relay's own message to its page, which the live client hands
 * to `onHostMessage`. Send it on the call's socket, before the session opens or during the call.
 */
export function liveHostEnvelope(message: JsonValue): string {
  const envelope: Extract<LiveServerEnvelope, { type: 'host' }> = { type: 'host', message };
  return JSON.stringify(envelope);
}
