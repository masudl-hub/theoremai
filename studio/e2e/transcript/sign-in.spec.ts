import { expect, test } from '@playwright/test';

/** Another party's sign-in page: it tries to send the chat page elsewhere, then links to the callback. */
const signInPage = (origin: string) => `<!doctype html>
<title>accounts</title>
<p id="opener"></p>
<a href="${origin}/signed-in.html?slot=other">Another slot</a>
<a href="${origin}/signed-in.html?slot=google">Allow</a>
<script>
  document.getElementById('opener').textContent = String(window.opener);
  if (window.opener) window.opener.location = 'https://accounts.example/taken';
</script>`;

test('a sign-in in the popup resumes the chat, and its page cannot reach the chat', async ({
  page,
  context,
  baseURL,
}) => {
  const origin = String(baseURL);
  await context.route('https://accounts.example/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: signInPage(origin) }),
  );
  await page.goto('/sign-in.html');
  const resumed = page.locator('output');

  async function signIn(link: string) {
    const [popup] = await Promise.all([
      context.waitForEvent('page'),
      page.getByRole('button', { name: 'Continue' }).click(),
    ]);
    await expect(popup.locator('#opener')).toHaveText('null');
    const closed = popup.waitForEvent('close');
    await popup.getByRole('link', { name: link }).click();
    await closed;
  }

  await signIn('Another slot');
  await expect(resumed).toHaveText('resumed 0');
  await signIn('Allow');
  await expect(resumed).toHaveText('resumed 1');
  expect(page.url()).toBe(`${origin}/sign-in.html`);
});
