/** @module Reads the samples of a WAV file: whole numbers of 8 to 32 bits, or floats of 32 or 64. */

export type Wave = { sampleRate: number; channels: Float32Array<ArrayBuffer>[] };

const [WHOLE, FLOAT, EXTENSIBLE] = [1, 3, 0xfffe];

type Format = { kind: number; channels: number; sampleRate: number; size: number };

const nameAt = (data: DataView, at: number) =>
  String.fromCharCode(...[0, 1, 2, 3].map((place) => data.getUint8(at + place)));

function refuse(): never {
  // labels-exempt: internal diagnostic; the user reads the error kind's wording
  throw new DOMException('The sound is not a WAV file that can be read', 'EncodingError');
}

function formatAt(data: DataView, at: number, size: number): Format {
  const kind = data.getUint16(at, true);
  return {
    // why: An extensible format gives its kind in the first bytes of an id further on.
    kind: kind === EXTENSIBLE && size >= 40 ? data.getUint16(at + 24, true) : kind,
    channels: data.getUint16(at + 2, true),
    sampleRate: data.getUint32(at + 4, true),
    size: data.getUint16(at + 14, true) / 8,
  };
}

/** Reads one sample as a number from -1 to 1. */
function readerOf(data: DataView, { kind, size }: Format): (at: number) => number {
  if (kind === FLOAT && size === 4) return (at) => data.getFloat32(at, true);
  if (kind === FLOAT && size === 8) return (at) => data.getFloat64(at, true);
  if (kind !== WHOLE) return refuse();
  // why: Only 8-bit samples have no sign.
  if (size === 1) return (at) => (data.getUint8(at) - 128) / 128;
  if (size === 2) return (at) => data.getInt16(at, true) / 2 ** 15;
  if (size === 3) return (at) => (data.getInt16(at + 1, true) * 256 + data.getUint8(at)) / 2 ** 23;
  if (size === 4) return (at) => data.getInt32(at, true) / 2 ** 31;
  return refuse();
}

export function readWave(file: Uint8Array): Wave {
  const data = new DataView(file.buffer, file.byteOffset, file.byteLength);
  if (file.byteLength < 12 || nameAt(data, 0) !== 'RIFF' || nameAt(data, 8) !== 'WAVE') refuse();
  let format: Format | undefined;
  for (let at = 12; at + 8 <= file.byteLength; ) {
    const name = nameAt(data, at);
    const said = data.getUint32(at + 4, true);
    const start = at + 8;
    // why: A file that was streamed says a size it does not have.
    const size = Math.min(said, file.byteLength - start);
    if (name === 'fmt ' && size >= 16) format = formatAt(data, start, size);
    if (name === 'data' && format) return samples(data, start, size, format);
    at = start + size + (size % 2);
  }
  return refuse();
}

function samples(data: DataView, start: number, size: number, format: Format): Wave {
  const { channels, sampleRate } = format;
  if (channels === 0 || sampleRate === 0) refuse();
  const read = readerOf(data, format);
  const count = Math.floor(size / (format.size * channels));
  return {
    sampleRate,
    channels: Array.from({ length: channels }, (_, channel) =>
      Float32Array.from({ length: count }, (_, at) =>
        read(start + (at * channels + channel) * format.size),
      ),
    ),
  };
}
