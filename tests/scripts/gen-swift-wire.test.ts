import { assert, assertEquals } from '@std/assert';
import { OUT, type Schema, swiftWire, wireRoots } from '../../scripts/gen-swift-wire.ts';

Deno.test('the Swift types are the ones the wire schemas make now (`deno task swift-wire`)', async () => {
  assert((await Deno.readTextFile(OUT)) === swiftWire(), 'run `deno task swift-wire`');
});

type Sample = { name: string; value: unknown };

type Inner = (next: unknown) => unknown[];

/** Values of a schema that says its one type. */
const TYPED: Record<string, (schema: Schema, inner: Inner) => unknown[]> = {
  string: (schema) => ['x'.repeat(Math.max(1, schema.minLength ?? 1))],
  boolean: () => [true, false],
  integer: (schema) => [Math.max(1, schema.minimum ?? 1)],
  number: (schema) => [schema.maximum === undefined ? 1.5 : schema.maximum / 2],
  null: () => [null],
  array: (schema, inner) =>
    inner(schema.items).map((item) => Array(schema.minItems ?? 1).fill(item)),
  object: (schema, inner) =>
    schema.properties
      ? objects(schema, inner)
      : inner(schema.additionalProperties).map((value) => ({ x: value })),
};

/** Values of a schema made of others, or nothing when it is not. */
function composed(schema: Schema, inner: Inner): unknown[] | undefined {
  const options = schema.anyOf ?? schema.oneOf;
  if (options) return options.flatMap(inner);
  if (!schema.allOf) return undefined;
  const [first, ...rest] = schema.allOf.map(inner) as Record<string, unknown>[][];
  return first.map((value) => Object.assign({}, value, ...rest.map((values) => values[0])));
}

function typed(schema: Schema, inner: Inner): unknown[] {
  if (Array.isArray(schema.type)) return schema.type.flatMap((type) => inner({ ...schema, type }));
  const make = TYPED[schema.type ?? ''];
  return make ? make(schema, inner) : [null, true, 7, 'x', [1.5], { x: null }];
}

/** Values `schema` takes: every option of a union, every value of a set, and each field both ways. */
function samples(schema: Schema, root: Schema, depth = 0): unknown[] {
  const inner = (next: unknown) => samples((next ?? {}) as Schema, root, depth + 1);
  // why: `{ not: {} }` is a field that a message of this kind never has.
  if (depth > 14 || schema.not) return [];
  if (schema.$ref) return inner(root.$defs?.[schema.$ref.replace('#/$defs/', '')]).slice(0, 24);
  if (schema.const !== undefined) return [schema.const];
  if (schema.enum) return schema.enum;
  return composed(schema, inner) ?? typed(schema, inner);
}

function objects(schema: Schema, inner: Inner): unknown[] {
  const fields = Object.entries(schema.properties ?? {}).map(([name, field]) => {
    const { type, anyOf, oneOf, $ref } = field as Schema;
    const anyJson = !(type ?? anyOf ?? oneOf ?? $ref);
    // why: Swift holds a null in an optional field as a missing one, unless the field is any JSON.
    const keepsNull = anyJson || schema.required?.includes(name);
    return [name, inner(field).filter((value) => value !== null || keepsNull)] as const;
  });
  // why: Past the depth limit a needed field has no sample, so neither has the object.
  if (fields.some(([name, values]) => !values.length && schema.required?.includes(name))) return [];
  const held = fields.filter(([, values]) => values.length > 0);
  const full = Object.fromEntries(held.map(([name, values]) => [name, values[0]]));
  const least = Object.fromEntries(
    Object.entries(full).filter(([name]) => schema.required?.includes(name)),
  );
  const others = held.flatMap(([name, values]) =>
    values.slice(1).map((value) => ({ ...least, [name]: value })),
  );
  return [full, least, ...others];
}

const SWIFTC = await new Deno.Command('swiftc', {
  args: ['--version'],
  stdout: 'null',
  stderr: 'null',
})
  .output()
  .then(
    ({ success }) => success,
    () => false,
  );

/** Reads each line's value as its type, and prints it as that type writes it. */
function driver(names: string[]): string {
  return `import Foundation
struct Line<Value: Codable>: Codable { var value: Value }
struct Name: Codable { var name: String }
func echo<Value: Codable>(_: Value.Type, _ data: Data) throws -> Data {
  try OrderedJSON.encode(try OrderedJSON.decode(Line<Value>.self, from: data))
}
@main enum Main {
  static func main() throws {
    while let line = readLine() {
      let data = Data(line.utf8)
      do {
        let echoed: Data
        switch try JSONDecoder().decode(Name.self, from: data).name {
${names.map((name) => `        case "${name}": echoed = try echo(Wire.${name}.self, data)`).join('\n')}
        default: fatalError("no such type")
        }
        print(String(decoding: echoed, as: UTF8.self))
      } catch { print(String(decoding: try JSONEncoder().encode(["error": "\\(error)"]), as: UTF8.self)) }
    }
  }
}
`;
}

/** Builds the driver, and runs `use` with what reads lines through it. */
async function withSwift(
  names: string[],
  use: (echo: (lines: string[]) => Promise<string[]>) => Promise<void>,
): Promise<void> {
  const dir = await Deno.makeTempDir();
  try {
    await Deno.writeTextFile(`${dir}/Main.swift`, driver(names));
    const folder = new URL('.', OUT);
    const sources = [...Deno.readDirSync(folder)]
      .filter(({ name }) => name.endsWith('.swift'))
      .map(({ name }) => new URL(name, folder).pathname);
    const built = await new Deno.Command('swiftc', {
      args: [
        ...['-swift-version', '6', '-warnings-as-errors', '-parse-as-library'],
        ...['-module-cache-path', `${Deno.env.get('TMPDIR') ?? '/tmp'}/swift-modules`],
        ...['-o', `${dir}/echo`, `${dir}/Main.swift`, ...sources],
      ],
    }).output();
    assert(built.success, new TextDecoder().decode(built.stderr).slice(0, 4000));
    await use(async (lines) => {
      await Deno.writeTextFile(`${dir}/lines`, lines.join('\n'));
      const ran = await new Deno.Command('sh', {
        args: ['-c', `"$0/echo" < "$0/lines"`, dir],
      }).output();
      assert(ran.success, new TextDecoder().decode(ran.stderr).slice(0, 4000));
      const read = new TextDecoder().decode(ran.stdout).trimEnd().split('\n');
      assertEquals(read.length, lines.length);
      return read;
    });
  } finally {
    await Deno.remove(dir, { recursive: true });
  }
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** `value` with its nulls in fields taken out, which Swift holds as missing, and its keys in order. */
function plain(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(plain);
  if (!isObject(value)) return value;
  const held = Object.entries(value).filter(([, field]) => field !== null && field !== undefined);
  return Object.fromEntries(
    held.sort(([a], [b]) => (a < b ? -1 : 1)).map(([key, field]) => [key, plain(field)]),
  );
}

const KIND_KEYS = ['type', 'kind', 'status', 'phase', 'role'];
const WRONG = [null, true, 7, -1.5, 'zz', [], {}];

/**
 * `texts` broken one place at a time: each field taken out, given a value of every other type, a
 * word no one knows, or a field no one knows. Each place is broken once for each kind of object it
 * is in, however many samples have it.
 */
function broken(texts: string[], keep: (value: unknown) => void): void {
  const done = new Set<string>();
  for (const text of [...texts].sort((a, b) => a.length - b.length)) {
    const root = JSON.parse(text);
    const once = (key: string, change: () => void, undo: () => void) => {
      if (done.has(key)) return;
      done.add(key);
      change();
      keep(structuredClone(root));
      undo();
    };
    const walk = (value: unknown, at: string, put: (next: unknown) => void) => {
      const swap = (how: string, next: unknown) =>
        once(
          `${at}|${how}`,
          () => put(next),
          () => put(value),
        );
      for (const wrong of WRONG) swap(JSON.stringify(wrong), wrong);
      if (typeof value === 'string' && value !== 'x') swap(`word ${value}`, 'future');
      if (Array.isArray(value) && value.length > 0) {
        walk(value[0], `${at}[]`, (next) => {
          value[0] = next;
        });
      }
      if (!isObject(value)) return;
      swap('extra', { ...value, future: { a: [1, null] } });
      const kind = KIND_KEYS.map((key) =>
        typeof value[key] === 'string' ? value[key] : '',
      ).join();
      for (const [key, held] of Object.entries(value)) {
        const place = `${at}{${kind}}.${key}`;
        const restore = () => {
          value[key] = held;
        };
        once(`${place}|gone`, () => delete value[key], restore);
        walk(held, place, (next) => {
          value[key] = next;
        });
      }
    };
    walk(root, '', () => {});
  }
}

/** JSON at the edges of what a parser takes, as a field's text, and what Swift writes back. */
const HOSTILE: Record<string, string | undefined> = {
  '9223372036854775807': '9223372036854775807',
  '9223372036854775808': '9.223372036854776e+18',
  '1.7976931348623157e308': '1.7976931348623157e+308',
  '-0.0': '0',
  '1.0': '1',
  '"a\\u0000b"': '"a\\u0000b"',
  '"👩‍👩‍👧 e\\u0301"': '"👩‍👩‍👧 e\u0301"',
  '{"":null,"__proto__":1}': '{"":null,"__proto__":1}',
  [`${'['.repeat(400)}${']'.repeat(400)}`]: `${'['.repeat(400)}${']'.repeat(400)}`,
  '"\\ud83c"': '"\ufffd"',
  // why: Refused, not a crash: a number past any double, and nesting past 512.
  '1e400': undefined,
  [`${'['.repeat(20_000)}${']'.repeat(20_000)}`]: undefined,
};

Deno.test({
  name: 'Swift reads the whole wire, and what a newer or a broken host sends',
  ignore: !SWIFTC,
  fn: async (t) => {
    const roots = wireRoots();
    const lines: Sample[] = roots.flatMap(({ name, json }) =>
      [...new Set(samples(json, json).map((value) => JSON.stringify(value)))].map((text) => ({
        name,
        value: JSON.parse(text),
      })),
    );
    await withSwift(
      roots.map(({ name }) => name),
      async (echo) => {
        const read = async (sent: Sample[]) =>
          (await echo(sent.map((line) => JSON.stringify(line)))).map(
            (line): { value?: unknown; error?: string } => JSON.parse(line),
          );

        await t.step('every shape comes back as the same JSON', async () => {
          for (const [at, got] of (await read(lines)).entries()) {
            assertEquals(got, { value: lines[at].value }, JSON.stringify(lines[at]));
          }
        });

        await t.step('what the shared core lets through, Swift reads whole', async () => {
          const passed: Sample[] = [];
          for (const { name, schema } of roots) {
            const texts = lines.flatMap((line) =>
              line.name === name ? [JSON.stringify(line.value)] : [],
            );
            broken(texts, (value) => {
              const checked = schema.safeParse(value);
              if (checked.success) passed.push({ name, value: checked.data });
            });
          }
          assert(passed.length > 10_000, `only ${passed.length} broken messages got through`);
          const wrong = (await read(passed)).flatMap((got, at) =>
            got.error === undefined &&
            JSON.stringify(plain(got.value)) === JSON.stringify(plain(passed[at].value))
              ? []
              : [JSON.stringify({ sent: passed[at], got }).slice(0, 600)],
          );
          assertEquals(wrong.slice(0, 5), []);
        });

        await t.step('a kind and a word no one knows yet are kept as they came', async () => {
          const future: Sample[] = [
            { name: 'ChatLine', value: { type: 'from_the_future', body: { a: [1, null] } } },
            { name: 'TranscriptBlock', value: { id: 'b', kind: 'hologram', depth: 3 } },
            { name: 'AskResponse', value: { status: 'postponed' } },
          ];
          assertEquals(
            await read(future),
            future.map(({ value }) => ({ value })),
          );
        });

        await t.step(
          'hostile JSON is read exactly or refused, and never ends the app',
          async () => {
            const sent = Object.keys(HOSTILE).map(
              (body) => `{"name":"ChatLine","value":{"type":"future","body":${body}}}`,
            );
            const got = await echo([...sent, 'nonsense', '{"name":"ChatLine"}', '{']);
            for (const [at, wanted] of [...Object.values(HOSTILE), ...Array(3)].entries()) {
              const { value, error } = JSON.parse(got[at]);
              if (wanted === undefined) assert(error !== undefined, got[at].slice(0, 200));
              else assertEquals(value.body, JSON.parse(wanted));
            }
          },
        );
      },
    );
  },
});
