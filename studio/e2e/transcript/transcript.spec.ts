import { expect, type Page, test } from '@playwright/test';

/** The element that scrolls the transcript: ChatLayout's own. */
const SCROLLER = `(() => {
  let el = document.querySelector('[role="log"]');
  while (el && !(el.scrollHeight > el.clientHeight && getComputedStyle(el).overflowY !== 'visible')) el = el.parentElement;
  return el;
})()`;

async function open(page: Page, query: string) {
  await page.goto(`/?count=200&${query}`);
  await expect(page.locator('[role="log"]')).toBeVisible();
  // ChatLayout opens at the newest message.
  await expect.poll(() => gap(page)).toBeLessThan(1);
  const box = await page.evaluate(`(() => {
    const r = ${SCROLLER}.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  })()`);
  const { x, y } = box as { x: number; y: number };
  await page.mouse.move(x, y);
}

/** How far the view is from the transcript's foot. */
const gap = (page: Page) =>
  page.evaluate(
    `(() => { const el = ${SCROLLER}; return el.scrollHeight - el.scrollTop - el.clientHeight; })()`,
  ) as Promise<number>;

const farRows = (page: Page) =>
  page.evaluate(`document.querySelectorAll('[data-theorem-far-row]').length`) as Promise<number>;

/** Scrolls up about `screens` views by the wheel, as a person does. */
async function wheelUp(page: Page, screens: number) {
  const height = (await page.evaluate(`${SCROLLER}.clientHeight`)) as number;
  for (let left = screens * height; left > 0; left -= 800) {
    await page.mouse.wheel(0, -Math.min(800, left));
    await page.waitForTimeout(16);
  }
}

/** Presses Scroll to bottom and waits until the view stops moving; how far from the foot it stopped. */
async function jump(page: Page, during?: () => Promise<void>) {
  await page.getByRole('button', { name: /scroll to bottom/i }).click();
  await during?.();
  let last = Number.NaN;
  for (let still = 0; still < 10; ) {
    await page.waitForTimeout(50);
    const now = await gap(page);
    still = now === last ? still + 1 : 0;
    last = now;
  }
  return last;
}

const JUMPS = [6, 12, 20, 30].flatMap((screens) =>
  [0, 200, 400].map((wait) => ({ screens, wait })),
);

for (const width of [720, 420]) {
  test(`Scroll to bottom reaches the newest message while far messages give way and come back (column ${String(width)})`, async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await open(page, `within=1&width=${String(width)}`);
    for (const { screens, wait } of JUMPS) {
      await wheelUp(page, screens);
      await page.waitForTimeout(wait);
      const farBefore = await farRows(page);
      expect(farBefore, 'messages far from the view were undrawn').toBeGreaterThan(0);
      // The column changes width mid-jump, so messages drawn again come back at another height.
      const stopped = await jump(page, () =>
        page.evaluate(`window.columnWidth(${String(width === 720 ? 420 : 720)})`),
      );
      expect(stopped, `${String(screens)} screens up, ${String(wait)} ms`).toBeLessThan(1);
      // Back to the column and the foot this jump started from.
      await page.evaluate(`window.columnWidth(${String(width)})`);
      await page.waitForTimeout(100);
      await page.evaluate(`${SCROLLER}.scrollTop = 1e9`);
      await expect.poll(() => gap(page)).toBeLessThan(1);
    }
  });
}

test('while the person reads back, the browser keeps the message read still as messages above come back at another height', async ({
  page,
}) => {
  await open(page, 'within=1');
  await wheelUp(page, 2);
  expect(await page.evaluate(`getComputedStyle(${SCROLLER}).overflowAnchor`)).toBe('auto');
  // Every undrawn message's room is now the wrong height.
  await page.evaluate('window.columnWidth(420)');
  await page.waitForTimeout(300);
  let corrected = 0;
  for (let step = 0; step < 40; step++) {
    // Up half a view, then the first drawn message wholly in view, read in the same frame.
    const before = (await page.evaluate(`(() => {
      const el = ${SCROLLER};
      el.scrollTop -= el.clientHeight / 2;
      const top = el.getBoundingClientRect().top;
      const rows = [...document.querySelector('[role="log"]').firstElementChild.children];
      const row = rows.find((r) => !r.matches('[data-theorem-far-row]') && r.getBoundingClientRect().top >= top);
      row.setAttribute('data-read', '');
      return { top: row.getBoundingClientRect().top, scrollTop: el.scrollTop };
    })()`)) as { top: number; scrollTop: number };
    await page.evaluate(
      'new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r))))',
    );
    const after = (await page.evaluate(`(() => {
      const row = document.querySelector('[data-read]');
      row.removeAttribute('data-read');
      return { top: row.getBoundingClientRect().top, scrollTop: ${SCROLLER}.scrollTop };
    })()`)) as { top: number; scrollTop: number };
    expect(Math.abs(after.top - before.top), `step ${String(step)}`).toBeLessThan(1);
    if (after.scrollTop !== before.scrollTop) corrected += 1;
  }
  // Messages above came back taller than their room, and the browser moved the view for them.
  expect(corrected).toBeGreaterThan(0);
});

test('a message swapped for its room, and back, leaves the transcript as tall as it was', async ({
  page,
}) => {
  await open(page, 'within=1');
  // Every swap, the list's height and where each message in view sits in it, read after the swap.
  await page.evaluate(`(() => {
    const list = document.querySelector('[role="log"]').firstElementChild;
    const el = ${SCROLLER};
    window.swaps = [];
    const read = () => {
      const top = el.getBoundingClientRect().top;
      return [...list.children].filter((r) => {
        const b = r.getBoundingClientRect();
        return b.bottom > top && b.top < top + el.clientHeight;
      });
    };
    let seen = new Map(read().map((r) => [r, r.offsetTop]));
    const height = list.getBoundingClientRect().height;
    new MutationObserver(() => {
      const moved = [...seen].filter(([r, at]) => r.isConnected && r.offsetTop !== at).length;
      window.swaps.push({ height: list.getBoundingClientRect().height - height, moved });
      seen = new Map(read().map((r) => [r, r.offsetTop]));
    }).observe(list, { childList: true });
  })()`);
  for (let step = 0; step < 30; step++) {
    await page.evaluate(`(() => {
      const el = ${SCROLLER};
      el.scrollTop -= el.clientHeight / 2;
    })()`);
    await page.waitForTimeout(50);
  }
  const swaps = (await page.evaluate('window.swaps')) as { height: number; moved: number }[];
  expect(swaps.length, 'messages gave way and came back').toBeGreaterThan(5);
  expect(swaps.filter((swap) => swap.height !== 0 || swap.moved !== 0)).toEqual([]);
});
