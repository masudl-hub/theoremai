import type { JsonValue } from '@theoremjs/agents';

/**
 * The text of a host envelope: the relay's own message to its page, which the live client hands
 * to `onHostMessage`. Send it on the call's socket, before the session opens or during the call.
 */
export function liveHostEnvelope(message: JsonValue): string {
  return JSON.stringify({ type: 'host', message });
}
