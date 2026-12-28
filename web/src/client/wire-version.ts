/**
 * The version of the wire between a chat app and its host: the requests, the reply's lines, and
 * a live call's messages.
 *
 * A page loads its client from the host it talks to, so the two match. An installed app does not:
 * its client is as old as its last update. Such an app sends this version, and a host that no
 * longer speaks it says so in words the person can act on.
 *
 * @module
 */

import { TheoremError } from '@theoremjs/agents';

/**
 * The wire this client speaks. It goes up when an app already installed would misread or be
 * refused by the new wire. A new optional field or a new kind of line keeps it: a client reads
 * past what it does not know.
 */
export const WIRE_VERSION = 1;

/** The oldest wire a host still speaks. Raising it cuts off every installed app under it. */
export const OLDEST_WIRE_VERSION = 1;

/** The request header that carries an installed app's `WIRE_VERSION`. */
export const WIRE_VERSION_HEADER = 'x-theorem-wire';

/**
 * Refuses an app whose wire this host no longer speaks. An app that names none is a page the host
 * served, and one ahead of the host is let through, since each reads past what it does not know.
 */
export function checkWireVersion(version: string | number | null | undefined): void {
  if (version === null || version === undefined) return;
  const spoken = /^\d+$/.test(String(version)) ? Number(version) : Number.NaN;
  if (!Number.isSafeInteger(spoken)) {
    // labels-exempt: internal diagnostic; the user reads error.request
    throw new TheoremError('request', `the wire version is not valid: ${JSON.stringify(version)}`);
  }
  if (spoken >= OLDEST_WIRE_VERSION) return;
  throw new TheoremError(
    'unsupported',
    // labels-exempt: internal diagnostic; the user reads session.app_outdated
    `the app speaks wire ${spoken}; this host speaks ${OLDEST_WIRE_VERSION} to ${WIRE_VERSION}`,
    { copy: { key: 'session.app_outdated' } },
  );
}
