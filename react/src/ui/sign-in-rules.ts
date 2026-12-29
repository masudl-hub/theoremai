/**
 * Where a tool's sign-in may open. The SwiftUI screens call the same function.
 *
 * @module
 */

/** The hosts that are this device, where a sign-in page may be plain `http`. */
const THIS_DEVICE = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * `address` when a sign-in may open it, else `null`. A tool's server gives the address, so only a
 * web page counts: a `javascript:` address would run on this page, and another scheme opens
 * another app. Plain `http` can be read on its way, so it counts only on this device.
 */
export function signInPage(address: string | undefined): string | null {
  // why: `https:accounts.example` is a path to some readers and a host to others.
  if (!address || !/^https?:\/\/[^/\\]/i.test(address)) return null;
  try {
    const { protocol, hostname } = new URL(address);
    const opens = protocol === 'https:' || (protocol === 'http:' && THIS_DEVICE.has(hostname));
    return opens ? address : null;
  } catch {
    return null;
  }
}
