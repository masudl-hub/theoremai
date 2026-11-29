import { assertEquals } from '@std/assert';
import { drawGateCards } from './gate-card-render.ts';

// why: The markup ApprovalCard and AuthChallengeCard drew before they were built on ActionCard.
const before: Record<string, string> = JSON.parse(
  await Deno.readTextFile(new URL('./fixtures/gate-cards.json', import.meta.url)),
);

Deno.test('the gate cards draw as they did before they were built on ActionCard', () => {
  const now = drawGateCards();
  assertEquals(Object.keys(now), Object.keys(before));
  for (const [name, html] of Object.entries(before)) assertEquals(now[name], html, name);
});
