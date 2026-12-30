/**
 * What a tool's sign-in form says, where it may open, and which of its buttons can be pressed. The
 * SwiftUI screens call the same functions.
 *
 * @module
 */

import type { ToolGate } from '@theoremjs/agents/kernel';
import { humanize } from '@theoremjs/web/client';
import { type LabelText, toolNameLabel } from './labels.ts';

/** What a call that waits for a sign-in says of it. */
export type AuthChallenge = Extract<ToolGate, { kind: 'auth' }>['authChallenge'];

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

/** The field a key is typed in. */
export type SignInKeyField = { name: string; placeholder: string; note?: string };

/** What a sign-in form shows, from the top. */
export type SignInForm = {
  /** The kind of sign-in, for a card's corner; a kind this version does not know has none. */
  tag?: string;
  detail: string;
  resource?: string;
  scopes: string[];
  /** The field for a key. Without it the person signs in on a page. */
  key?: SignInKeyField;
  /** The page to sign in on. */
  page?: string;
  /** Said when the form can do nothing, since it has no page to open. */
  unavailable?: string;
};

/** Once the person `isSubmitted`, a form with no page to open has nothing more to say about it. */
export function signInForm(
  t: LabelText,
  challenge: AuthChallenge,
  isSubmitted = false,
): SignInForm {
  const { authType, slot, service, resource, requiredScopes } = challenge;
  const form: SignInForm = {
    detail: t('@theorem.gate.auth.detail', { service }),
    scopes: requiredScopes ?? [],
  };
  if (resource) form.resource = t('@theorem.gate.auth.resource', { resource });
  if (authType === 'oauth2') {
    const page = signInPage(challenge.authorizationUrl);
    if (page !== null) form.page = page;
    else if (!isSubmitted) form.unavailable = t('@theorem.gate.auth.no_oauth');
    return { ...form, tag: t('@theorem.gate.tag.oauth2') };
  }
  const isApiKey = authType === 'api_key';
  const note = t('@theorem.gate.auth.secret_note').trim();
  form.key = {
    name: t(isApiKey ? '@theorem.gate.auth.api_key' : '@theorem.gate.auth.bearer'),
    placeholder: t('@theorem.gate.auth.secret_placeholder', { slot }),
    ...(note ? { note } : {}),
  };
  if (isApiKey) form.tag = t('@theorem.gate.tag.api_key');
  if (authType === 'bearer') form.tag = t('@theorem.gate.tag.bearer');
  return form;
}

/** The title of the card that asks for a tool's sign-in. */
export function signInTitle(t: LabelText, toolName: string): string {
  return t('@theorem.gate.auth.title', {
    tool: toolNameLabel(t, toolName, humanize(toolName).toLowerCase()),
  });
}

/** The key to send for what was typed, or `null` while there is none. */
export function signInKey(typed: string): string | null {
  return typed.trim() || null;
}

/** The answer on its way: `auth` after a sign-in, `deny` after Not now. */
export type SignInAnswering = 'auth' | 'deny';

/** Which buttons of the form can be pressed. One answer goes at a time. */
export function signInButtons(
  form: { key?: SignInKeyField; page?: string },
  typed: string,
  answering?: SignInAnswering,
): { canSignIn: boolean; canDecline: boolean } {
  const isFree = answering === undefined;
  const isReady = form.key ? signInKey(typed) !== null : form.page !== undefined;
  return { canSignIn: isFree && isReady, canDecline: isFree };
}
