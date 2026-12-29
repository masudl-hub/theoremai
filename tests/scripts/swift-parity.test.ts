import { assert, assertEquals } from '@std/assert';
import { drift, listed, offered, readParity } from '../../scripts/swift-parity.ts';

const parity = await readParity();
// why: Reading the exports type-checks two packages, so every test shares one read.
const now = offered();

Deno.test('swift/parity.json lists everything the web client and the React package offer (`deno task swift-parity`)', () => {
  assertEquals(drift(parity, now), []);
});

// why: the npm packages and the Swift package are published together, so a name without its Swift
// side would be published as a gap.
Deno.test('no name waits to be built in Swift', () => {
  const waiting = Object.values(parity.names).flatMap(({ core, ui }) => [...core, ...ui]);
  assertEquals(waiting, []);
});

Deno.test('a name is in one list, and each web-only name and member says why', () => {
  for (const [entry, names] of Object.entries(parity.names)) {
    const all = listed(names);
    assertEquals(all.length, new Set(all).size, `${entry} lists a name twice`);
    for (const [name, why] of Object.entries(names.webOnly)) assert(why.length > 20, name);
  }
  const members = new Set(
    Object.entries(parity.members).flatMap(([type, held]) => [
      ...held,
      ...held.map((member) => `${type}.${member}`),
    ]),
  );
  for (const [member, why] of Object.entries(parity.webOnlyMembers)) {
    assert(members.has(member), `${member} is no member`);
    assert(why.length > 20, member);
  }
});

Deno.test('each name Swift is said to have is in the Swift package', async () => {
  let source = '';
  const read = async (folder: URL): Promise<void> => {
    for await (const file of Deno.readDir(folder)) {
      if (file.isDirectory) await read(new URL(`${file.name}/`, folder));
      else if (file.name.endsWith('.swift'))
        source += await Deno.readTextFile(new URL(file.name, folder));
    }
  };
  await read(new URL('../../swift/Sources/', import.meta.url));
  for (const { swift } of Object.values(parity.names)) {
    for (const [name, path] of Object.entries(swift)) {
      for (const part of path.split('.')) {
        const declared = new RegExp(
          `public [a-z() ]*\\b(struct|enum|class|actor|protocol|typealias|func|let|var) ${part}\\b`,
        );
        assert(declared.test(source), `${name}: Swift declares no public ${part} (${path})`);
      }
    }
  }
});

Deno.test('a new export, a new prop and a removed one are each named', () => {
  const names = { ...now.names, react: [...now.names.react.slice(1), 'useSomethingNew'] };
  const members = { ...now.members, ChatState: [...now.members.ChatState, 'novel'] };
  assertEquals(drift(parity, { names, members }), [
    'names.react: add useSomethingNew',
    `names.react: remove ${now.names.react[0]}`,
    'members.ChatState: add novel',
  ]);
});
