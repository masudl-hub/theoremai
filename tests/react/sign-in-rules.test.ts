import { assertEquals } from '@std/assert';
import { signInPage } from '../../react/src/ui/sign-in-rules.ts';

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
