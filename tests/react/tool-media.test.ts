import { assertEquals } from '@std/assert';
import {
  mediaFileName,
  modelGenerated,
  replyFileName,
  toolMediaShows,
} from '../../react/src/ui/tool-media-shown.ts';
import { defaultLabels as t } from './default-labels.ts';

Deno.test('under sent a chat shows only what a tool sent; under all, everything', () => {
  const read = { fromTool: true as const };
  const sent = { fromTool: true as const, sent: true as const };
  const generated = {};
  assertEquals(
    [read, sent, generated].map((block) => toolMediaShows(block, 'sent')),
    [false, true, true],
  );
  assertEquals(
    [read, sent, generated].map((block) => toolMediaShows(block, 'all')),
    [true, true, true],
  );
});

Deno.test('a file with either of a tool marks is not one a model generated', () => {
  assertEquals(modelGenerated({}), true);
  assertEquals(modelGenerated({ fromTool: true }), false);
  assertEquals(modelGenerated({ sent: true }), false, 'a saved file that kept only `sent`');
  assertEquals(modelGenerated({ fromTool: true, sent: true }), false);
});

Deno.test('a reference nothing resolves reads as the file it names', () => {
  assertEquals(mediaFileName('gs://bucket/cards/card%207.pdf'), 'card 7.pdf');
  assertEquals(mediaFileName('https://files.example.com/a/b.png?sig=x#y'), 'b.png');
  assertEquals(mediaFileName('s3://bucket/dir/'), 'dir');
  assertEquals(mediaFileName('urn:media:42'), 'urn:media:42');
  assertEquals(mediaFileName('gs://bucket/%E0%A4%A.png'), '%E0%A4%A.png');
});

Deno.test('a file of a reply is called by its description, else by its kind and who made it', () => {
  const kind = t('@theorem.transcript.generated_image');
  assertEquals(replyFileName(t, { mimeType: 'image/png', description: ' A fern ' }), {
    name: 'A fern',
    kind,
  });
  assertEquals(replyFileName(t, { mimeType: 'image/png', description: ' ' }), {
    name: kind,
    kind,
    openLabel: t('@theorem.transcript.open_generated_image'),
  });
  const video = t('@theorem.transcript.video');
  assertEquals(replyFileName(t, { mimeType: 'video/mp4', fromTool: true }), {
    name: video,
    kind: video,
  });
});
