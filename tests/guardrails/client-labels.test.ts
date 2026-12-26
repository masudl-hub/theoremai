import { assertEquals } from '@std/assert';
import { attachmentIssueText, CLIENT_LABEL_KEYS, overrideLabels, resetLabels } from '../../mod.ts';
import { clientLabels } from '../../src/guardrails/labels.ts';
import { attachmentIssues } from '../../src/kernel/registry/attachments.ts';
import { askResponseText } from '../../src/kernel/tools/ask/words.ts';

Deno.test('clientLabels sends only client keys, the profile over the process override', () => {
  overrideLabels({ 'error.timeout': 'Process timeout.', 'error.network': 'Process network.' });
  try {
    const labels = clientLabels({
      'error.timeout': 'Profile timeout.',
      'taint.reason_tainted': 'Host-only line.',
    });
    assertEquals(labels, {
      'error.timeout': 'Profile timeout.',
      'error.network': 'Process network.',
    });
    for (const key of Object.keys(labels)) {
      assertEquals((CLIENT_LABEL_KEYS as readonly string[]).includes(key), true);
    }
  } finally {
    resetLabels();
  }
});

Deno.test("a profile's words for a card's answers reach the client that writes them", () => {
  const labels = clientLabels({ 'ask.skipped': 'The keeper skipped the questions.' });
  const card = { title: 'Repotting', questions: [] };
  assertEquals(
    askResponseText(card, { callId: 'c1', status: 'skipped' }, labels),
    'The keeper skipped the questions.',
  );
});

Deno.test('clientLabels is empty without overrides', () => {
  assertEquals(clientLabels(), {});
});

Deno.test('attachmentIssueText words an issue with its file name and the profile labels', () => {
  assertEquals(
    attachmentIssueText({ code: 'too_many_files', params: { maxFiles: 1 } }),
    'Sorry, only 1 file can be sent per message.',
  );
  assertEquals(
    attachmentIssueText({ code: 'too_many_files', params: { maxFiles: 3 } }),
    'Sorry, only 3 files can be sent per message.',
  );
  assertEquals(
    attachmentIssueText(
      { code: 'too_many_files', params: { maxFiles: 2 } },
      { 'attachments.too_many_files': 'Max {maxFiles} files.' },
    ),
    'Max 2 files.',
  );
  const [named] = attachmentIssues(
    { attachments: ['image/png'], limits: { maxBytes: 1, maxTurnBytes: 10, maxFiles: 5 } },
    [{ name: 'huge.png', mimeType: 'image/png', sizeBytes: 2 }],
    [],
  );
  assertEquals(
    attachmentIssueText(named),
    'Sorry, huge.png is too large. Each file needs to be 1 byte or smaller.',
  );
});

Deno.test('a size limit reads in the unit that fits it, never 0.0 MB', () => {
  const text = (maxBytes: number) =>
    attachmentIssueText({ code: 'file_too_large', params: { maxBytes } });
  assertEquals(text(512).endsWith('512 bytes or smaller.'), true);
  assertEquals(text(500 * 1024).endsWith('500 KB or smaller.'), true);
  assertEquals(text(4 * 1024 * 1024).endsWith('4 MB or smaller.'), true);
  assertEquals(text(1.5 * 1024 * 1024).endsWith('1.5 MB or smaller.'), true);
});

Deno.test('text.too_long is a client label, worded with thousands separators, and a profile may reword it', () => {
  assertEquals(
    CLIENT_LABEL_KEYS.some((key) => key === 'text.too_long'),
    true,
  );
  const issue = { code: 'text_too_long', params: { maxTextChars: 40000 } } as const;
  assertEquals(
    attachmentIssueText(issue),
    'Sorry, that message is too long. Please keep it under 40,000 characters.',
  );
  assertEquals(
    attachmentIssueText(issue, { 'text.too_long': 'Max {maxTextChars}.' }),
    'Max 40000.',
  );
});
