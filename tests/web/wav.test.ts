import { assertEquals, assertThrows } from '@std/assert';
import { wrapPcmAsWav } from '../../src/providers/shared/pcm.ts';
import { readWave } from '../../web/src/client/live/wav.ts';

/** A WAV file of two channels and three samples each, with a chunk before them that is skipped. */
function wave(): Uint8Array {
  const samples = [0, 0x4000, 0x4000, 0x4000, -0x8000, 0];
  const data = new DataView(new ArrayBuffer(56 + samples.length * 2));
  const name = (at: number, text: string) =>
    new Uint8Array(data.buffer).set(new TextEncoder().encode(text), at);
  name(0, 'RIFFxxxxWAVEfmt ');
  data.setUint32(16, 16, true);
  for (const [at, value] of [1, 2].entries()) data.setUint16(20 + at * 2, value, true);
  data.setUint32(24, 24_000, true);
  data.setUint16(34, 16, true);
  name(36, 'LIST');
  data.setUint32(40, 3, true);
  name(48, 'data');
  data.setUint32(52, 0xffffffff, true);
  for (const [at, value] of samples.entries()) data.setInt16(56 + at * 2, value, true);
  return new Uint8Array(data.buffer);
}

Deno.test('A WAV file is read past chunks it does not need, one channel at a time', () => {
  const { sampleRate, channels } = readWave(wave());
  assertEquals(
    [sampleRate, channels.map((one) => [...one])],
    [
      24_000,
      [
        [0, 0.5, -1],
        [0.5, 0.5, 0],
      ],
    ],
  );
});

Deno.test('A file that starts partway into its buffer is read from its own start', () => {
  const file = wave();
  const held = new Uint8Array(file.length + 7);
  held.set(file, 7);
  assertEquals(readWave(held.subarray(7)), readWave(file));
});

Deno.test('Theorem’s own WAV of one sample is read', () => {
  const file = wrapPcmAsWav(new Uint8Array([0, 0x40]), { sampleRate: 24_000, channels: 1 });
  assertEquals(
    readWave(file).channels.map((one) => [...one]),
    [[0.5]],
  );
});

Deno.test('A file that is no WAV is refused with EncodingError', () => {
  for (const size of [0, 60])
    assertEquals(
      assertThrows(() => readWave(new Uint8Array(size)), DOMException).name,
      'EncodingError',
    );
});
