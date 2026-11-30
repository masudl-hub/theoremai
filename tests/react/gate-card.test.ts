import { assertEquals, assertStringIncludes } from '@std/assert';
import { drawGateCard, drawGateCards } from './gate-card-render.ts';

// why: The markup ApprovalCard and AuthChallengeCard drew before they were built on ActionCard.
const before: Record<string, string> = JSON.parse(
  await Deno.readTextFile(new URL('./fixtures/gate-cards.json', import.meta.url)),
);

Deno.test('the gate cards draw as they did before they were built on ActionCard', () => {
  const now = drawGateCards();
  assertEquals(Object.keys(now), Object.keys(before));
  for (const [name, html] of Object.entries(before)) assertEquals(now[name], html, name);
});

Deno.test('the approval card marks what the call does, else the access', () => {
  const marks = (actionKind?: string) => drawGateCard('destructive', actionKind);
  assertStringIncludes(marks('delete'), 'tabler-icon-trash');
  assertStringIncludes(marks('write'), 'tabler-icon-pencil');
  assertStringIncludes(marks(), 'tabler-icon-flame');
});
