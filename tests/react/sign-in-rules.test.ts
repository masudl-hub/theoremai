import { assertEquals } from '@std/assert';
import {
  signInButtons,
  signInForm,
  signInKey,
  signInPage,
  signInTitle,
} from '../../react/src/ui/sign-in-rules.ts';
import { defaultLabels as t } from './default-labels.ts';

Deno.test('signInPage - opens a web page, and plain http only on this device', () => {
  for (const address of [
    'https://accounts.example/sign-in?state=a%20b',
    'HTTPS://ACCOUNTS.EXAMPLE/',
    'http://localhost:8787/sign-in',
    'http://127.0.0.1/sign-in',
    'http://[::1]:8787/sign-in',
  ]) {
    assertEquals(signInPage(address), address);
  }
});

Deno.test('signInPage - refuses what is no web page, and what two readers take apart', () => {
  for (const address of [
    undefined,
    '',
    'javascript:alert(1)',
    'someapp://sign-in',
    'http://accounts.example/',
    'http://localhost.accounts.example/',
    'http://localhost@accounts.example/',
    'https:accounts.example',
    'https:///accounts.example',
    'https://\\accounts.example',
    ' https://accounts.example/',
    'https://',
    '/sign-in',
  ]) {
    assertEquals(signInPage(address), null, String(address));
  }
});

const OAUTH = { slot: 'calendar', service: 'Calendar', authType: 'oauth2', message: '' } as const;
const KEY = { slot: 'weather', service: 'Weather', authType: 'api_key', message: '' } as const;

Deno.test('signInForm - signs in on a page, and says so once when there is none to open', () => {
  const page = 'https://accounts.example/';
  const form = signInForm(t, { ...OAUTH, authorizationUrl: page });
  assertEquals([form.page, form.key, form.unavailable], [page, undefined, undefined]);
  const shut = signInForm(t, { ...OAUTH, authorizationUrl: 'javascript:alert(1)' });
  assertEquals([shut.page, shut.unavailable], [undefined, t('@theorem.gate.auth.no_oauth')]);
  assertEquals(signInForm(t, OAUTH, true).unavailable, undefined);
});

Deno.test('signInForm - takes a key, and says what it is for', () => {
  const form = signInForm(t, { ...KEY, resource: 'api.example', requiredScopes: ['read'] });
  assertEquals(form.key?.name, t('@theorem.gate.auth.api_key'));
  assertEquals([form.page, form.scopes], [undefined, ['read']]);
  assertEquals(form.resource, t('@theorem.gate.auth.resource', { resource: 'api.example' }));
  const bearer = signInForm(t, { ...KEY, authType: 'bearer' });
  assertEquals(bearer.key?.name, t('@theorem.gate.auth.bearer'));
});

Deno.test('signInButtons - one answer goes at a time, and a key has to be there', () => {
  const key = { key: { name: 'Key', placeholder: '' } };
  assertEquals(signInButtons(key, '  '), { canSignIn: false, canDecline: true });
  assertEquals(signInButtons(key, 'k'), { canSignIn: true, canDecline: true });
  assertEquals(signInButtons(key, 'k', 'deny'), { canSignIn: false, canDecline: false });
  assertEquals(signInButtons({}, 'k'), { canSignIn: false, canDecline: true });
  assertEquals(signInButtons({ page: 'https://a.example' }, '').canSignIn, true);
});

Deno.test('signInKey - the key without the space around it', () => {
  assertEquals([signInKey(' k\n'), signInKey(' ')], ['k', null]);
});

Deno.test('signInTitle - names the tool in words', () => {
  assertEquals(signInTitle(t, 'get_weather').includes('get weather'), true);
});
