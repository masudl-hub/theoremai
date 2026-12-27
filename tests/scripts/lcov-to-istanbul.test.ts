import { assertEquals } from '@std/assert';

Deno.test('LCOV source ranges include nested functions without changing recorded hit counts', async () => {
  const directory = await Deno.makeTempDir();
  try {
    const source = `${directory}/nested.ts`;
    const input = `${directory}/input.lcov`;
    const output = `${directory}/output.json`;
    await Deno.writeTextFile(
      source,
      'export function outer() {\n  const inner = () => 1;\n  return inner();\n}\n',
    );
    await Deno.writeTextFile(
      input,
      `SF:${source}\nFN:1,outer\nFN:2,inner\nFNDA:7,outer\nFNDA:7,inner\nDA:1,7\nDA:2,7\nDA:3,7\nDA:4,7\nend_of_record\n`,
    );
    const result = await new Deno.Command('node', {
      args: ['scripts/lcov-to-istanbul.mjs', input, output],
    }).output();
    assertEquals(result.code, 0, new TextDecoder().decode(result.stderr));
    const data = JSON.parse(await Deno.readTextFile(output))[source];
    assertEquals(data.fnMap['0'].loc.end.line, 4);
    assertEquals(data.fnMap['1'].loc.end.line, 2);
    assertEquals(data.f, { '0': 7, '1': 7 });
    assertEquals(Object.values(data.s), [7, 7, 7, 7]);
  } finally {
    await Deno.remove(directory, { recursive: true });
  }
});

Deno.test('a file recorded by several runs has its hits summed', async () => {
  const directory = await Deno.makeTempDir();
  try {
    const source = `${directory}/shared.ts`;
    const input = `${directory}/input.lcov`;
    const output = `${directory}/output.json`;
    await Deno.writeTextFile(source, 'export function shared() {\n  return 1;\n}\n');
    const run = (hits: number) =>
      `SF:${source}\nFN:1,shared\nFNDA:${hits},shared\nDA:1,${hits}\nDA:2,${hits}\nend_of_record\n`;
    await Deno.writeTextFile(input, run(2) + run(0) + run(3));
    const result = await new Deno.Command('node', {
      args: ['scripts/lcov-to-istanbul.mjs', input, output],
    }).output();
    assertEquals(result.code, 0, new TextDecoder().decode(result.stderr));
    const data = JSON.parse(await Deno.readTextFile(output))[source];
    assertEquals(data.f, { '0': 5 });
    assertEquals(Object.values(data.s), [5, 5]);
  } finally {
    await Deno.remove(directory, { recursive: true });
  }
});

Deno.test('a method is placed at its name, and an unnamed function has the hits of its first line', async () => {
  const directory = await Deno.makeTempDir();
  try {
    const source = `${directory}/places.ts`;
    const input = `${directory}/input.lcov`;
    const output = `${directory}/output.json`;
    await Deno.writeTextFile(
      source,
      'class Page {\n  async #draw() {\n    return [1].map((n) => {\n      return n;\n    });\n  }\n}\n',
    );
    await Deno.writeTextFile(
      input,
      `SF:${source}\nFN:2,#draw\nFNDA:3,#draw\nDA:2,3\nDA:3,3\nDA:4,5\nend_of_record\n`,
    );
    const result = await new Deno.Command('node', {
      args: ['scripts/lcov-to-istanbul.mjs', input, output],
    }).output();
    assertEquals(result.code, 0, new TextDecoder().decode(result.stderr));
    const data = JSON.parse(await Deno.readTextFile(output))[source];
    assertEquals(data.fnMap['0'].decl.start, { line: 2, column: 8 });
    assertEquals(data.fnMap['1'].loc.start, { line: 3, column: 19 });
    assertEquals(data.f, { '0': 3, '1': 5 });
  } finally {
    await Deno.remove(directory, { recursive: true });
  }
});

type FileCoverage = {
  statementMap: Record<string, { start: { line: number } }>;
  s: Record<string, number>;
  fnMap: Record<string, { name: string }>;
  f: Record<string, number>;
};

/** What the script writes for `source` from Deno's own coverage of a test that runs `body`. */
async function covered(source: string, body: string) {
  const directory = await Deno.makeTempDir();
  const run = async (command: string, args: string[], cwd?: string) => {
    const result = await new Deno.Command(command, { args, cwd }).output();
    assertEquals(result.code, 0, new TextDecoder().decode(result.stderr));
  };
  try {
    await Deno.writeTextFile(`${directory}/lines.ts`, source);
    await Deno.writeTextFile(
      `${directory}/lines.test.ts`,
      `import * as lines from './lines.ts';\nDeno.test('t', () => { ${body} });\n`,
    );
    await run('deno', ['test', '--no-check', '--coverage=v8', 'lines.test.ts'], directory);
    await run('deno', ['coverage', 'v8', '--lcov', '--output=input.lcov'], directory);
    await run('node', [
      'scripts/lcov-to-istanbul.mjs',
      `${directory}/input.lcov`,
      `${directory}/output.json`,
    ]);
    const files: [string, FileCoverage][] = Object.entries(
      JSON.parse(await Deno.readTextFile(`${directory}/output.json`)),
    );
    const data = files.find(([path]) => path.endsWith('/lines.ts'))?.[1];
    if (!data) throw new Error('no coverage was written for lines.ts');
    return {
      functions: Object.entries(data.fnMap).map(([id, { name }]) => [name, data.f[id]]),
      lines: Object.entries(data.statementMap).map(([id, { start }]) => [start.line, data.s[id]]),
    };
  } finally {
    await Deno.remove(directory, { recursive: true });
  }
}

Deno.test('an uncalled function on a line that ran is never reported as run', async () => {
  const { functions } = await covered(
    `export function outer() {
  const o = { go: () => 1, 'q-r': () => 2, get z() { return 3; } };
  return [o, [].map((n) => n)];
}
export class Page {
  draw = () => 4;
}
export class Kept {
  static all = 1;
  pick = () => 4;
  constructor() {}
}
export const later = [].map((n) =>
  String(
    n,
  )
);
export const twins = [{ a: () => 5 }, { a: () => 6 }];
twins[0].a();
`,
    'lines.outer(); new lines.Page(); new lines.Kept();',
  );
  assertEquals(functions, [
    ['outer', 1],
    ['go', 0],
    ['q-r', 0],
    ['get z', 0],
    ['draw', 0],
    ['pick', 0],
    ['Kept', 1],
  ]);
});

Deno.test('nothing inside a function that never ran is reported as run', async () => {
  const { functions, lines } = await covered(
    `export const wrapped = (n: number) =>
  n > 1 ? 'many' : 'one';
export function idle(rows: number[]) {
  const short = rows.map((n) => n + 1);
  return short.map((n) =>
    n > 1 ? 'many' : 'one'
  );
}
export function busy(rows: number[]) {
  if (rows.length === 0) return [];
  return rows.map((n) => n + 1);
}
`,
    'lines.busy([1]);',
  );
  assertEquals(functions, [
    ['wrapped', 0],
    ['idle', 0],
    ['(anonymous_2)', 0],
    ['(anonymous_3)', 0],
    ['busy', 1],
  ]);
  assertEquals(
    lines.filter(([line]) => [2, 4, 5, 6, 8].includes(Number(line))),
    [2, 4, 5, 6, 8].map((line) => [line, 0]),
  );
});
