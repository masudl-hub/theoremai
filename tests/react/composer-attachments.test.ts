import { assertEquals } from '@std/assert';
import { canStageVoice, stageComposerFiles } from '../../react/src/client/composer-attachments.ts';
import { parseAspectRatio } from '../../react/src/client/image-output.ts';
import { interfaceFromProfile } from '../../src/interface/mod.ts';
import { defineProfile } from '../../src/kernel/registry/profiles.ts';
import { defaultKernelScope } from '../../src/kernel/scope.ts';
import { CHAT_MEDIA_LIMITS, HOST_BINDINGS } from '../fixtures/models.ts';

function stubFile(name: string): File {
  return new File([new Uint8Array([1])], name, { type: 'application/octet-stream' });
}

Deno.test('stageComposerFiles keeps picks under maxFiles and reports drops', () => {
  const existing = [stubFile('a.pdf'), stubFile('b.pdf')];
  const incoming = [stubFile('c.pdf'), stubFile('d.pdf'), stubFile('e.pdf'), stubFile('f.pdf')];
  const staged = stageComposerFiles({
    existing,
    incoming,
    maxFiles: 5,
    voiceCount: 0,
  });
  assertEquals(staged.files.length, 5);
  assertEquals(staged.dropped, 1);
  assertEquals(staged.issues, [{ code: 'too_many_files', params: { maxFiles: 5 } }]);
  assertEquals(
    staged.files.map((f) => f.name),
    ['a.pdf', 'b.pdf', 'c.pdf', 'd.pdf', 'e.pdf'],
  );
});

Deno.test('stageComposerFiles reserves slots for staged voice', () => {
  const staged = stageComposerFiles({
    existing: [stubFile('a.pdf'), stubFile('b.pdf')],
    incoming: [stubFile('c.pdf'), stubFile('d.pdf'), stubFile('e.pdf')],
    maxFiles: 5,
    voiceCount: 1,
  });
  assertEquals(staged.files.length, 4);
  assertEquals(staged.dropped, 1);
  assertEquals(staged.issues, [{ code: 'too_many_files', params: { maxFiles: 5 } }]);
});

Deno.test('stageComposerFiles drops the whole pick when already at capacity', () => {
  const staged = stageComposerFiles({
    existing: [stubFile('a.pdf'), stubFile('b.pdf'), stubFile('c.pdf')],
    incoming: [stubFile('d.pdf'), stubFile('e.pdf')],
    maxFiles: 3,
  });
  assertEquals(staged.files.length, 3);
  assertEquals(staged.dropped, 2);
  assertEquals(staged.issues, [{ code: 'too_many_files', params: { maxFiles: 3 } }]);
});

Deno.test('canStageVoice blocks when files already fill maxFiles', () => {
  assertEquals(canStageVoice({ fileCount: 5, maxFiles: 5 }), false);
  assertEquals(canStageVoice({ fileCount: 4, maxFiles: 5 }), true);
  assertEquals(canStageVoice({ fileCount: 5 }), true);
});

Deno.test('parseAspectRatio reads profile ratios', () => {
  assertEquals(parseAspectRatio('16:9'), 16 / 9);
  assertEquals(parseAspectRatio(' 1:1 '), 1);
  assertEquals(parseAspectRatio(undefined), undefined);
  assertEquals(parseAspectRatio('wide'), undefined);
  assertEquals(parseAspectRatio('0:1'), undefined);
});

Deno.test('a file the profile cannot take is refused as it is attached, and named', () => {
  const iface = interfaceFromProfile(
    defineProfile({
      id: 'attach_check',
      type: 'text',
      identity: { handle: 'attach_check', system: 'You look.' },
      models: { fast: HOST_BINDINGS.gemini35FlashLite },
      tools: { allow: [] },
      inputs: { text: true, attachments: { accept: ['image/png'] }, ...CHAT_MEDIA_LIMITS },
    }),
    defaultKernelScope.tools,
  );
  const leaf = new File([new Uint8Array([1])], 'leaf.png', { type: 'image/png' });
  const odd = new File([new Uint8Array([1])], 'broken-photo.heic', { type: 'image/heic' });
  const staged = stageComposerFiles({
    existing: [],
    incoming: [odd, leaf],
    maxFiles: iface.inputs.maxFiles,
    check: { inputs: iface.inputs, voice: [] },
  });
  assertEquals(staged.files, [leaf]);
  assertEquals(staged.dropped, 1);
  assertEquals(staged.issues.length, 1);
  assertEquals(JSON.stringify(staged.issues[0]).includes('broken-photo.heic'), true);
});
