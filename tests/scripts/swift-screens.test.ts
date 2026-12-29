/**
 * No SwiftUI screen drifts from its React one without a test that fails. Each file of a pair, on both
 * sides, is as it was when someone last compared it with the other side. Both sides show the same
 * lines of text and draw the same icons.
 */
import { assert, assertEquals } from '@std/assert';
import {
  browserOnly,
  digest,
  FORMATS,
  formats,
  formatting,
  labels,
  named,
  now,
  open,
  openSwitches,
  readScreens,
  SWIFT,
  unread,
  usesAny,
} from '../../scripts/swift-screens.ts';

const ROOT = new URL('../../', import.meta.url);
const screens = await readScreens();
const current = await now(screens);

Deno.test('each screen is as it was when it was last compared with its other side (`deno task swift-screens`)', () => {
  assertEquals(unread(screens, current), []);
});

Deno.test('each pair names Swift files that exist, or says why there are none', async () => {
  for (const [path, { swift, why, differs }] of Object.entries(screens.files)) {
    assert(swift.length > 0 ? why === undefined : (why?.length ?? 0) > 20, path);
    assert(differs === undefined || differs.length > 20, path);
    for (const file of swift) assert((await Deno.stat(new URL(SWIFT + file, ROOT))).isFile, file);
  }
});

Deno.test('each SwiftUI file does the work of a web file, or says what it is for', async () => {
  const paired = new Set(Object.values(screens.files).flatMap(({ swift }) => swift));
  const alone: string[] = [];
  const read = async (folder: string): Promise<void> => {
    for await (const { name, isDirectory } of Deno.readDir(new URL(SWIFT + folder, ROOT))) {
      const path = `${folder}/${name}`;
      if (isDirectory) await read(path);
      else if (name.endsWith('.swift') && !paired.has(path)) alone.push(path);
    }
  };
  await read('TheoremUI');
  assertEquals(alone.sort(), Object.keys(screens.swiftOnly).sort());
  for (const [file, why] of Object.entries(screens.swiftOnly)) assert(why.length > 20, file);
});

Deno.test('the web and Swift screens show the same lines of text, or say why not', async () => {
  const { web, swift } = await labels();
  assertEquals([...web].sort(), Object.keys(screens.webLabels).sort());
  assertEquals([...swift].sort(), Object.keys(screens.swiftLabels).sort());
  for (const why of Object.values({ ...screens.webLabels, ...screens.swiftLabels }))
    assert(why.length > 20, why);
});

Deno.test('Swift has an icon for each place the web draws one', async () => {
  const read = (path: string) => Deno.readTextFile(new URL(path, ROOT));
  const web = await read('react/src/ui/icons.ts');
  const places = web.slice(web.indexOf('const DEFAULT_ICONS = {'));
  const drawn = [...places.slice(0, places.indexOf('\n}')).matchAll(/^ {2}(\w+):/gm)];
  const swift = await read(`${SWIFT}TheoremUI/Parts/Theme/Icons.swift`);
  const cases = swift.slice(swift.indexOf('enum TheoremIcon:'), swift.indexOf('enum IconArt'));
  const has = new Set([...cases.matchAll(/case ([^\n]+)/g)].flatMap((m) => m[1]?.split(', ')));
  assert(drawn.length > 60);
  assertEquals(
    drawn.map((m) => m[1]).filter((name) => !has.has(name)),
    [],
  );
});

Deno.test('a changed file on either side, a new and a removed web file, and a new control library, are each named', () => {
  const pairs = {
    'a.tsx': { swift: ['A.swift'] },
    'b.tsx': { swift: [], why: 'a browser has it' },
    'gone.tsx': { swift: ['A.swift'] },
  };
  const read = { 'a.tsx': '1', 'b.tsx': '1', [`${SWIFT}A.swift`]: '1' };
  const held = { ...screens, library: '1', files: pairs, read };
  const web = ['a.tsx', 'b.tsx', 'new.tsx'];
  const same = { library: '1', web, files: { ...read, 'new.tsx': '1' } };
  const start = [
    'new.tsx is new: write in swift/screens.json what does its work in Swift',
    'gone.tsx is gone, or the shared core runs it now: take it out',
  ];
  assertEquals(unread(held, same), start);
  const files = { 'a.tsx': '2', 'b.tsx': '2', [`${SWIFT}A.swift`]: '2', 'new.tsx': '1' };
  assertEquals(unread(held, { library: '2', web, files }), [
    start[0],
    'a.tsx changed: compare it with A.swift',
    'b.tsx changed: compare it with nothing in Swift (a browser has it)',
    `${SWIFT}A.swift changed: compare it with a.tsx, gone.tsx`,
    start[1],
    '@astryxdesign/core went from 1 to 2: compare how the screens look',
  ]);
});

Deno.test('a digest changes with the code, and not with a comment or a line break', async () => {
  const [plain, spaced, other] = await Promise.all([
    digest('a.tsx', 'const a = <p>{1}</p>;'),
    digest('a.tsx', '/** Says one. */\nconst a =\n  // why: x\n  <p>{1}</p>;'),
    digest('a.tsx', 'const a = <p>{2}</p>;'),
  ]);
  assertEquals(plain, spaced);
  assert(plain !== other);
  const [swift, noted, changed, link] = await Promise.all([
    digest('A.swift', 'let a = 1\nlet b = "https://a.co"\n'),
    digest('A.swift', '/// Says one.\nlet a = 1\n  // Why.\n  let b = "https://a.co"\n'),
    digest('A.swift', 'let a = 2\nlet b = "https://a.co"\n'),
    digest('A.swift', 'let a = 1\nlet b = "https://b.co"\n'),
  ]);
  assertEquals(swift.trim(), noted.trim());
  assert(swift !== changed && swift !== link);
  const [types, others] = await Promise.all([
    digest('A.swift', 'let a = ["image/*", "one", "*/*"]\n'),
    digest('A.swift', 'let a = ["image/*", "two", "*/*"]\n'),
  ]);
  assert(types !== others);
});

Deno.test('a file asks for what only a browser has where it uses it, and not where it only names its type', async () => {
  const names = await browserOnly();
  const asks = (text: string) => usesAny(text, names);
  assert(asks('const s = await navigator.mediaDevices.getUserMedia({});'));
  assert(asks('const a = new globalThis.AudioContext();'));
  assert(asks('const image = new Image();'));
  assert(asks("localStorage.getItem('a');"));
  assert(!asks('const a = new URL(location.href);'));
  assert(!asks('let a: AudioContext | null = null;'));
  assert(!asks('const at = (document: Doc) => document.position;'));
  assert(!asks('const a = { window: 1 }.window;'));
});

Deno.test('a key put together from its start names every label that starts so', () => {
  const keys = ['@theorem.a.one', '@theorem.a.two', '@theorem.b'];
  assertEquals([...named('t(`@theorem.a.', keys)], ['@theorem.a.one', '@theorem.a.two']);
  assertEquals([...named("t('@theorem.b')", keys)], ['@theorem.b']);
});

Deno.test('no Swift switch over a generated type has a `default:` that hides a case the web adds', async () => {
  assertEquals(await open(), []);
});

Deno.test("a `default:` is found where its cases are a generated type's, and only there", () => {
  const known = [new Set(['text', 'media', 'unknown'])];
  const over = (cases: string) => `  switch block {\n${cases}  default: break\n  }`;
  assertEquals(openSwitches(over('  case .text(let text): show(text)\n'), known), [3]);
  assertEquals(openSwitches(over('  case .text, .media:\n    show()\n'), known), [4]);
  assertEquals(openSwitches(over('  case .increment: more()\n'), known), []);
  assertEquals(openSwitches(over('  case "text": show()\n'), known), []);
});

Deno.test('every number and date on a Swift screen is written in one file, which a Swift test reads against `Intl`', async () => {
  assertEquals(await formatting(), [FORMATS]);
  assertEquals(formats('Text(n.formatted(.number))'), true);
  assertEquals(formats('// n.formatted(.number)\nText(Formats.number(n))'), false);
});
