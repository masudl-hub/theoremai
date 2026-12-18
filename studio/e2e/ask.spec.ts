import { composer, expect, open, release, seen, send, test } from './drive.ts';
import type { Page } from '@playwright/test';

/** The card the model writes: one of each step the person takes, with "You decide" on the last. */
const CARD = {
  title: 'your repotting weekend',
  submitLabel: 'Plan it',
  questions: [
    {
      id: 'first',
      kind: 'select',
      label: 'Which plant do we start with?',
      options: [
        { id: 'pearls', label: 'Pearls' },
        { id: 'figgy', label: 'Figgy' },
      ],
    },
    {
      id: 'budget',
      kind: 'allocation',
      label: 'How do we split the budget?',
      options: [
        { id: 'pots', label: 'Pots' },
        { id: 'soil', label: 'Soil' },
      ],
      total: 40,
      step: 10,
    },
    { id: 'else', kind: 'textarea', label: 'Anything else I should know?' },
  ],
};

const ASK = `[call ask_user_question ${JSON.stringify(CARD)}]`;

/** The card on the page: the composer's place, while the model waits on the person. */
const card = (page: Page) => page.locator('[data-theorem-ask]').locator('visible=true').last();
const question = (page: Page, text: string) =>
  card(page).locator('[data-ask-heading]').getByText(text, { exact: true });

/** What the person's last message said to the model, as the model read it. */
async function lastSaid(page: Page): Promise<string> {
  const messages = (await seen(page)).at(-1)?.body.messages ?? [];
  return JSON.stringify(messages.filter((message) => message.role === 'user').at(-1)?.content);
}

test('the card waits for the whole call, then takes the composer’s place', async ({ page }) => {
  await open(page);
  await send(page, `${ASK} [hold-call card]`);
  // why: the release waits for the model's request, or it reaches no held call.
  await expect.poll(async () => (await seen(page)).length).toBe(1);
  await expect(page.getByText(/^Working for /)).toBeVisible();
  await expect(page.getByText('Asking about your repotting weekend')).toHaveCount(0);
  await expect(card(page)).toHaveCount(0);
  await expect(composer(page)).toBeVisible();
  await release(page, 'card');
  await expect(question(page, 'Which plant do we start with?')).toBeVisible();
  await expect(page.getByText('Asking about your repotting weekend')).toBeVisible();
  await expect(page.getByLabel('Message input').locator('visible=true')).toHaveCount(0);
});

test('the card holds an answer that does not fit, and sends the rest as the next message', async ({
  page,
}) => {
  await open(page);
  await send(page, ASK);
  await expect(question(page, 'Which plant do we start with?')).toBeVisible();
  await expect(card(page).getByRole('button', { name: 'Back' })).toHaveCount(0);
  await card(page).getByText('Pearls', { exact: true }).click();
  await card(page).getByRole('button', { name: 'Next' }).click();

  await expect(question(page, 'How do we split the budget?')).toBeVisible();
  await card(page).getByRole('button', { name: 'More' }).first().click();
  await card(page).getByRole('button', { name: 'Next' }).click();
  await expect(card(page).getByText('30 left to place')).toBeVisible();
  await expect(question(page, 'How do we split the budget?')).toBeVisible();
  for (let more = 0; more < 3; more += 1) {
    await card(page).getByRole('button', { name: 'More' }).first().click();
  }
  await card(page).getByRole('button', { name: 'Next' }).click();

  await expect(question(page, 'Anything else I should know?')).toBeVisible();
  await card(page).getByRole('button', { name: 'You decide' }).click();
  await card(page).getByRole('button', { name: 'Plan it' }).click();

  await expect(page.getByText('Asked about your repotting weekend')).toBeVisible();
  await expect(card(page)).toHaveCount(0);
  await expect(composer(page)).toBeVisible();
  await expect(page.getByText(/^Fake reply on full to /)).toBeVisible();
  const said = await lastSaid(page);
  expect(said).toContain('Pearls');
  expect(said).toContain('Pots');
  expect(said).toContain('Anything else I should know?');
});

test('skipping the card tells the model, and the row says Skipped', async ({ page }) => {
  await open(page);
  await send(page, ASK);
  await expect(question(page, 'Which plant do we start with?')).toBeVisible();
  await card(page).getByRole('button', { name: 'Skip and continue' }).click();
  await expect(page.getByText('Asked about your repotting weekend')).toBeVisible();
  await expect(page.getByText('Skipped', { exact: true })).toBeVisible();
  await expect(composer(page)).toBeVisible();
  await expect(page.getByText(/^Fake reply on full to /)).toBeVisible();
  expect(await lastSaid(page)).toContain('The user skipped the questions.');
});

/** One red pixel. */
const PIXEL =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==';

test('a photo the card takes goes with the answers, as the message’s file', async ({ page }) => {
  const photos = {
    title: 'the pot',
    questions: [{ id: 'pot', kind: 'media_upload', label: 'A photo of the pot', min: 1, max: 2 }],
  };
  await open(page);
  await send(page, `[call ask_user_question ${JSON.stringify(photos)}]`);
  await expect(question(page, 'A photo of the pot')).toBeVisible();
  await card(page)
    .locator('input[type="file"]')
    .setInputFiles({
      name: 'pot.png',
      mimeType: 'image/png',
      buffer: Buffer.from(PIXEL, 'base64'),
    });
  await expect(card(page).getByText('1 of 2')).toBeVisible();
  await card(page).getByRole('button', { name: 'Send answers' }).click();
  await expect(page.getByText(/with 1 attached$/)).toBeVisible();
  await expect(page.getByRole('img', { name: 'pot.png' })).toBeVisible();
  expect(await lastSaid(page)).toContain('File 1 of this message');
});

test('a photo the browser gives no type, such as a HEIC, goes by its name', async ({ page }) => {
  const photos = {
    title: 'the leaf',
    questions: [{ id: 'leaf', kind: 'media_upload', label: 'A photo of the leaf', min: 1, max: 1 }],
  };
  await open(page);
  await send(page, `[call ask_user_question ${JSON.stringify(photos)}]`);
  await expect(question(page, 'A photo of the leaf')).toBeVisible();
  await card(page)
    .locator('input[type="file"]')
    .setInputFiles({ name: 'leaf.heic', mimeType: '', buffer: Buffer.from(PIXEL, 'base64') });
  await expect(card(page).getByText('1 of 1')).toBeVisible();
  await card(page).getByRole('button', { name: 'Send answers' }).click();
  await expect(page.getByText(/with 1 attached$/)).toBeVisible();
});
