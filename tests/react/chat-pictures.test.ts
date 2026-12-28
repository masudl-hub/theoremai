/// <reference lib="dom" />
/// <reference lib="deno.ns" />
import { assert, assertEquals } from '@std/assert';
import { Window } from 'happy-dom';

const win = new Window({ url: 'http://localhost/' });
for (const key of [
  'window',
  'document',
  'navigator',
  'Node',
  'Element',
  'HTMLElement',
  'HTMLDivElement',
  'Text',
  'MutationObserver',
  'getComputedStyle',
  'matchMedia',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'ResizeObserver',
  'IntersectionObserver',
  'DocumentFragment',
  'Event',
  'KeyboardEvent',
]) {
  const value = key === 'window' ? win : (win as unknown as Record<string, unknown>)[key];
  const bound = /^(get|request|cancel|match)/.test(key)
    ? (value as (...args: unknown[]) => unknown).bind(win)
    : value;
  Object.defineProperty(globalThis, key, { value: bound, configurable: true, writable: true });
}
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

/** Each picture's own size by address, as a browser reads it; an address not here cannot be read. */
const sizes = new Map<string, [number, number]>();
/** Reads still to finish, so a test sees what shows before a picture's shape is known. */
const pending: (() => void)[] = [];
Object.assign(globalThis, {
  Image: class {
    src = '';
    naturalWidth = 0;
    naturalHeight = 0;
    decode() {
      return new Promise<void>((done, fail) => {
        pending.push(() => {
          const size = sizes.get(this.src);
          if (!size) return fail(new Error('cannot read'));
          [this.naturalWidth, this.naturalHeight] = size;
          done();
        });
      });
    }
  },
});

// why: Specifiers held in values keep the type check off the React tree, which has its own.
const load = (path: string) => import(path);
const react = '../../react/node_modules';
const React = await load(`${react}/react/index.js`);
const { createRoot } = await load(`${react}/react-dom/client.js`);
const { ChatTranscript } = await load('../../react/src/ui/ChatTranscript.tsx');
// A picture takes half the column, less half the gap between the two columns.
const CHAT_PICTURE_WIDTH = 'calc((100% - var(--spacing-2)) / 2)';
const { ToolMediaProvider } = await load('../../react/src/ui/tool-media.tsx');
const { act, createElement: h } = React.default ?? React;
// why: The .tsx under test transpiles to the classic JSX runtime, which reads this global.
Object.assign(globalThis, { React: React.default ?? React });

const PORTRAIT = 'cG9ydHJhaXQ=';
const LANDSCAPE = 'bGFuZHNjYXBl';
const BROKEN = 'YnJva2Vu';
const TALL = 'dGFsbA==';
const address = (data: string) => `data:image/png;base64,${data}`;
sizes.set(address(PORTRAIT), [600, 800]);
sizes.set(address(LANDSCAPE), [1200, 800]);
sizes.set(address(TALL), [420, 800]);

/** What the page's viewer was opened on, newest last. */
const opened: string[] = [];
/** What held focus as the viewer was last drawn: Astryx's viewer gives focus back to it. */
let opener: Element | null = null;
/** How many items the page's viewer was last given. */
let walked = 0;
/** What the page's viewer was last told each item shows. */
let described: unknown[] = [];
const viewer = (props: {
  media: readonly { src: string; alt: string; caption?: unknown }[];
  index: number;
}) => {
  walked = props.media.length;
  described = props.media.map(({ alt, caption }) => [alt, caption]);
  opened.push(props.media[props.index]?.src ?? '');
  opener = document.activeElement;
  return null;
};

/** Saved files by address, as the app's resolver finds them; an address not here has none. */
const saved = new Map<string, string>();
const resolveMedia = (reference: { uri: string }) => saved.get(reference.uri) ?? null;

/** Draws `blocks` and finishes every read when `read` is set; returns the page and its end. */
async function shown(blocks: unknown[], read = true, imageOutput?: { ratio?: number }) {
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  await act(() =>
    root.render(
      h(
        ToolMediaProvider,
        { mediaViewer: viewer, resolveMedia },
        h(ChatTranscript, { handle: 'Orchid', blocks, imageOutput }),
      ),
    ),
  );
  if (read) await finishReads();
  return { host, end: () => act(() => root.unmount()) };
}

async function finishReads() {
  await act(async () => {
    for (const finish of pending.splice(0)) finish();
    await Promise.resolve();
  });
}

/** The card a picture sits in, which opens it. */
const cardOf = (picture: Element) =>
  picture.closest('.astryx-clickable-card') as HTMLElement | null;

/** The masonry column a picture stands in, as wide as the picture. */
const columnOf = (picture: Element) => cardOf(picture)?.parentElement ?? null;

/** How wide the picture's column is set to be; the picture fills it. */
function widthOf(picture: Element): string | undefined {
  if (cardOf(picture)?.style.getPropertyValue('--x-width') !== '100%') return undefined;
  const column = columnOf(picture);
  return column?.style.getPropertyValue('--x-width') || column?.style.width || undefined;
}

/** The picture's frame, width over height, as the frame is set. */
function ratioOf(picture: Element): number | undefined {
  const frame = picture.closest('.astryx-aspect-ratio') as HTMLElement | null;
  const ratio = frame?.style.getPropertyValue('--x-aspectRatio');
  return ratio ? Number(ratio) : undefined;
}

/** Taps the picture's card; whether the viewer opened on that picture. */
async function opens(picture: HTMLImageElement): Promise<boolean> {
  const tap = cardOf(picture)?.querySelector('button, [role="button"]') as HTMLElement | null;
  if (!tap) return false;
  await act(() => tap.click());
  return opened.at(-1) === picture.src;
}

Deno.test('a picture the person sent shows at half the column, at its own shape, and opens', async () => {
  const page = await shown([
    {
      id: 'u1',
      kind: 'user-attachment',
      name: 'fern.png',
      mimeType: 'image/png',
      sizeBytes: 9,
      data: PORTRAIT,
    },
  ]);
  const picture = page.host.querySelector<HTMLImageElement>('img[alt="fern.png"]');
  assert(picture, 'the picture shows');
  assertEquals(widthOf(picture), CHAT_PICTURE_WIDTH);
  assertEquals(ratioOf(picture), 600 / 800);
  assert(await opens(picture), 'a tap opens it full size');
  await page.end();
});

Deno.test('a press on a picture gives its card the focus, so the viewer returns there and not to the messages', async () => {
  const page = await shown([
    { id: 'u1', kind: 'user-text', text: 'Show me' },
    { id: 'm1', kind: 'media', mimeType: 'image/png', data: PORTRAIT },
  ]);
  // A browser gives a press's focus to the nearest thing around it that takes focus: the messages.
  page.host.tabIndex = 0;
  page.host.focus();
  const picture = page.host.querySelector<HTMLImageElement>('img[src^="data:"]');
  assert(picture, 'the picture shows');
  await act(() => picture.click());
  assertEquals(opened.at(-1), picture.src);
  assert(opener && opener === cardOf(picture)?.querySelector('button'), "the card's own button");
  await page.end();
});

Deno.test('a picture shows nowhere until its shape is known, so its frame never changes size', async () => {
  const data = 'bGF0ZXI=';
  sizes.set(address(data), [1200, 800]);
  const page = await shown(
    [
      {
        id: 'u1',
        kind: 'user-attachment',
        name: 'later.png',
        mimeType: 'image/png',
        sizeBytes: 9,
        data,
      },
    ],
    false,
  );
  assertEquals(page.host.querySelector('img'), null);
  assert(page.host.textContent?.includes('later.png'), 'its name holds its place');
  await finishReads();
  const picture = page.host.querySelector('img[alt="later.png"]');
  assert(picture);
  assertEquals(ratioOf(picture), 1200 / 800);
  await page.end();
});

Deno.test('a picture drawn again has its shape at once', async () => {
  const blocks = [
    {
      id: 'u1',
      kind: 'user-attachment',
      name: 'again.png',
      mimeType: 'image/png',
      sizeBytes: 9,
      data: LANDSCAPE,
    },
  ];
  await (await shown(blocks)).end();
  const page = await shown(blocks, false);
  assert(page.host.querySelector('img[alt="again.png"]'), 'shown on its first draw');
  await page.end();
});

Deno.test('pictures in a row each take half the column, each at its own shape', async () => {
  const page = await shown([
    { id: 'u1', kind: 'user-text', text: 'Show me' },
    { id: 'm1', kind: 'media', mimeType: 'image/png', data: PORTRAIT },
    { id: 'm2', kind: 'media', mimeType: 'image/png', data: LANDSCAPE },
  ]);
  const pictures = [...page.host.querySelectorAll('img')].filter((img) =>
    img.src.startsWith('data:'),
  );
  assertEquals(pictures.length, 2);
  assertEquals(pictures.map(ratioOf), [600 / 800, 1200 / 800]);
  assertEquals(pictures.map(widthOf), [CHAT_PICTURE_WIDTH, CHAT_PICTURE_WIDTH]);
  await page.end();
});

Deno.test('pictures sent together sit side by side, each at half the column', async () => {
  const sent = (id: string, name: string, data: string) => ({
    id,
    kind: 'user-attachment',
    name,
    mimeType: 'image/png',
    sizeBytes: 9,
    data,
  });
  const page = await shown([
    sent('u1', 'tall.png', PORTRAIT),
    sent('u2', 'wide.png', LANDSCAPE),
    { id: 'u3', kind: 'user-text', text: 'Both today' },
  ]);
  const tall = page.host.querySelector('img[alt="tall.png"]');
  const wide = page.host.querySelector('img[alt="wide.png"]');
  assert(tall && wide, 'both pictures show');
  assertEquals([widthOf(tall), widthOf(wide)], [CHAT_PICTURE_WIDTH, CHAT_PICTURE_WIDTH]);
  assertEquals([ratioOf(tall), ratioOf(wide)], [600 / 800, 1200 / 800]);
  const tallColumn = columnOf(tall);
  const wideColumn = columnOf(wide);
  assert(tallColumn && wideColumn && tallColumn !== wideColumn, 'each in a column of its own');
  const row = tallColumn.parentElement;
  assert(row && row === wideColumn.parentElement, 'the two columns sit side by side');
  assert(!row.textContent?.includes('Both today'), 'the row holds only the pictures');
  await page.end();
});

Deno.test('each picture goes under the shorter column, so pictures of any shape pack together', async () => {
  const page = await shown([
    { id: 'u1', kind: 'user-text', text: 'Show me' },
    { id: 'm1', kind: 'media', mimeType: 'image/png', data: PORTRAIT },
    { id: 'm2', kind: 'media', mimeType: 'image/png', data: LANDSCAPE },
    { id: 'm3', kind: 'media', mimeType: 'image/png', data: LANDSCAPE },
  ]);
  const [tall, wide, under] = [...page.host.querySelectorAll('img')].filter((img) =>
    img.src.startsWith('data:'),
  );
  assert(tall && wide && under, 'all three show');
  assert(columnOf(tall) !== columnOf(wide), 'the first two start the two columns');
  assert(columnOf(under) === columnOf(wide), 'the third goes under the shorter, wide one');
  await page.end();
});

Deno.test('a tall picture fills its column, drawn whole and taller', async () => {
  const page = await shown([
    { id: 'u1', kind: 'user-text', text: 'Show me' },
    { id: 'm1', kind: 'media', mimeType: 'image/png', data: TALL },
  ]);
  const [picture] = [...page.host.querySelectorAll('img')].filter((img) =>
    img.src.startsWith('data:'),
  );
  assert(picture, 'the picture shows');
  assertEquals(ratioOf(picture), 420 / 800, 'at its own shape: nothing cropped or stretched');
  assertEquals(cardOf(picture)?.style.getPropertyValue('--x-width'), '100%');
  await page.end();
});

Deno.test('a picture is never drawn wider than its own pixel width, on a sharp screen too', async () => {
  // A sharp screen counts two of its pixels to one of the page's: the picture's width still holds.
  Object.defineProperty(globalThis, 'devicePixelRatio', { value: 2, configurable: true });
  const page = await shown([
    { id: 'u1', kind: 'user-text', text: 'Show me' },
    { id: 'm1', kind: 'media', mimeType: 'image/png', data: PORTRAIT },
  ]);
  const [picture] = [...page.host.querySelectorAll('img')].filter((img) =>
    img.src.startsWith('data:'),
  );
  assert(picture, 'the picture shows');
  assertEquals(
    cardOf(picture)?.style.getPropertyValue('--x-maxWidth'),
    'calc(600px + 2 * var(--border-width))',
    'its own 600 pixels, and the card border around them',
  );
  await page.end();
  Reflect.deleteProperty(globalThis, 'devicePixelRatio');
});

Deno.test('a picture that cannot be read shows as its named file', async () => {
  const page = await shown([
    {
      id: 'u1',
      kind: 'user-attachment',
      name: 'broken.png',
      mimeType: 'image/png',
      sizeBytes: 9,
      data: BROKEN,
    },
  ]);
  assertEquals(page.host.querySelector('img'), null);
  assert(page.host.textContent?.includes('broken.png'));
  await page.end();
});

/** A picture or video a tool sent as a reference, which only the app's resolver can find. */
const linked = (id: string, uri: string, type = 'image', mimeType = 'image/png') => ({
  id,
  kind: 'media',
  mimeType,
  uri,
  type,
  fromTool: true,
  sent: true,
});
saved.set('app://tall.png', address(PORTRAIT));
saved.set('app://wide.png', address(LANDSCAPE));
saved.set('app://under.png', address(TALL));
saved.set('app://clip.mp4', 'https://files.test/clip.mp4');
saved.set('app://again.mp4', 'https://files.test/again.mp4');
const ASK = { id: 'u1', kind: 'user-text', text: 'Show me' };
const picturesIn = (host: Element) =>
  [...host.querySelectorAll('img')].filter((img) => img.src.startsWith('data:'));

Deno.test('pictures a tool sent as references stand in one masonry and share one viewer', async () => {
  const page = await shown([
    ASK,
    linked('m1', 'app://tall.png'),
    linked('m2', 'app://wide.png'),
    linked('m3', 'app://under.png'),
  ]);
  const pictures = picturesIn(page.host);
  assertEquals(pictures.length, 3);
  const bySrc = (data: string) => pictures.find((img) => img.src === address(data));
  const [tall, wide, under] = [bySrc(PORTRAIT), bySrc(LANDSCAPE), bySrc(TALL)];
  assert(tall && wide && under, 'all three show');
  assertEquals([tall, wide, under].map(widthOf), Array(3).fill(CHAT_PICTURE_WIDTH));
  assert(columnOf(tall) !== columnOf(wide), 'the first two start the two columns');
  assert(columnOf(under) === columnOf(wide), 'the third goes under the shorter, wide one');
  for (const picture of [tall, wide, under]) assert(await opens(picture), 'each opens on itself');
  assertEquals(walked, 3, 'the viewer walks all three');
  await page.end();
});

Deno.test('a picture in bytes and one sent as a reference stand together', async () => {
  const page = await shown([
    ASK,
    { id: 'm1', kind: 'media', mimeType: 'image/png', data: PORTRAIT },
    linked('m2', 'app://wide.png'),
  ]);
  const [tall, wide] = picturesIn(page.host);
  assert(tall && wide, 'both show');
  assert(columnOf(tall) !== columnOf(wide), 'each in a column of its own');
  assert(columnOf(tall)?.parentElement === columnOf(wide)?.parentElement, 'side by side');
  await page.end();
});

Deno.test('a reference nothing resolves stays named, and the pictures after it open on themselves', async () => {
  const page = await shown([
    ASK,
    linked('m1', 'app://lost.png'),
    linked('m2', 'app://tall.png'),
    linked('m3', 'app://wide.png'),
  ]);
  assert(page.host.textContent?.includes('lost.png'), 'its file name shows');
  const pictures = picturesIn(page.host);
  assertEquals(pictures.length, 2);
  for (const picture of pictures) assert(await opens(picture), 'each opens on itself');
  assertEquals(walked, 2, 'the viewer walks only what can be shown');
  await page.end();
});

Deno.test('a video sent as a reference shares the viewer with the pictures beside it', async () => {
  const page = await shown([
    ASK,
    linked('m1', 'app://tall.png'),
    linked('m2', 'app://clip.mp4', 'video', 'video/mp4'),
  ]);
  const [picture] = picturesIn(page.host);
  assert(picture && (await opens(picture)), 'the picture opens on itself');
  assertEquals(walked, 2, 'the viewer walks the picture and the video');
  await page.end();
});

/** What a screen reader calls each picture, and the button that opens it. */
const namesOf = (host: Element) =>
  picturesIn(host).map((picture) => [
    picture.getAttribute('alt'),
    cardOf(picture)?.querySelector('button')?.getAttribute('aria-label') ??
      cardOf(picture)?.querySelector('button')?.textContent,
  ]);

Deno.test('a picture is named by its description, else by its kind and what made it', async () => {
  const page = await shown([
    ASK,
    { ...linked('m1', 'app://tall.png'), description: ' A fern <b>frond</b> ' },
    { ...linked('m2', 'app://wide.png'), description: '  ' },
    // A saved reply can keep only `sent`.
    { ...linked('m3', 'app://under.png'), fromTool: undefined },
    { id: 'm4', kind: 'media', mimeType: 'image/png', data: PORTRAIT },
  ]);
  const names = namesOf(page.host).map(([alt, button]) => {
    assertEquals(button, alt, 'the button that opens a picture has its name');
    return alt;
  });
  assertEquals(names.toSorted(), ['A fern <b>frond</b>', 'Generated image', 'Image', 'Image']);
  assertEquals(page.host.querySelector('b'), null, 'a description is plain text');
  const [picture] = picturesIn(page.host);
  assert(picture && (await opens(picture)));
  assertEquals(
    described,
    [
      ['A fern <b>frond</b>', undefined],
      ['Image', undefined],
      ['Image', undefined],
      ['Generated image', undefined],
    ],
    'the viewer names each picture the same, and draws no caption',
  );
  await page.end();
});

Deno.test('a video is named once, by its description or as a video', async () => {
  const page = await shown([
    ASK,
    { ...linked('m1', 'app://clip.mp4', 'video', 'video/mp4'), description: 'A fern unrolls' },
    linked('m2', 'app://again.mp4', 'video', 'video/mp4'),
    { id: 'm3', kind: 'media', mimeType: 'video/mp4', data: 'Y2xpcA==' },
  ]);
  assertEquals(
    [...page.host.querySelectorAll('.astryx-thumbnail')].map((video) =>
      video.getAttribute('aria-label'),
    ),
    ['A fern unrolls', 'Video', 'Generated video'],
  );
  await page.end();
});

Deno.test("an image agent's large pictures say what opens: the generated one, or what is described", async () => {
  const page = await shown(
    [
      ASK,
      { id: 'm1', kind: 'media', mimeType: 'image/png', data: PORTRAIT },
      { ...linked('m2', 'app://wide.png'), description: 'A fern frond' },
      linked('m3', 'app://under.png'),
    ],
    true,
    {},
  );
  assertEquals(namesOf(page.host), [
    ['Generated image', 'Open generated image'],
    ['A fern frond', 'A fern frond'],
    ['Image', 'Image'],
  ]);
  await page.end();
});
