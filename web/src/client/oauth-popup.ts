/**
 * The OAuth sign-in popup's word back to the chat that opened it.
 *
 * The host's callback route saves the token on the server, then its page calls
 * `notifyOAuthComplete(slot)`. The word goes over a `BroadcastChannel`, which
 * only pages of the same origin hear, so the popup needs no hold on the page
 * that opened it. The chat takes it for the slot its gate waits for, and
 * resumes the gate: no token ever reaches the browser.
 *
 * @module
 */

import { isRecord } from '@theoremjs/agents/kernel';

/** The name of the `BroadcastChannel` that `notifyOAuthComplete` posts to. */
export const OAUTH_CHANNEL = 'theorem.oauth';

const OAUTH_COMPLETE = 'theorem.oauth_complete';

/**
 * Tell the chat that opened this popup that `slot`'s token is saved. Call it on
 * the callback page once the credential is in the host's credential store. The
 * page must have the chat page's origin.
 */
export function notifyOAuthComplete(slot: string): void {
  const channel = new BroadcastChannel(OAUTH_CHANNEL);
  channel.postMessage({ type: OAUTH_COMPLETE, slot });
  channel.close();
}

/** The message on `OAUTH_CHANNEL` is from `origin` (the chat page's own) and says `slot` is signed in. */
export function isOAuthComplete(
  event: { data: unknown; origin: string },
  expected: { slot: string; origin: string },
): boolean {
  if (event.origin !== expected.origin) return false;
  const data: unknown = event.data;
  return isRecord(data) && data.type === OAUTH_COMPLETE && data.slot === expected.slot;
}
