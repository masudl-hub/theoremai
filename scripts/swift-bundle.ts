/**
 * Makes one plain script of a TypeScript module, for JavaScriptCore, which loads no modules.
 *
 *   deno task swift:build
 *
 * writes the two scripts the Swift package holds to `swift/Sources/Theorem/Core`: `shims.js`, and
 * `core.js`, which needs those functions while it loads. With `--check` it writes nothing, and fails
 * when either differs from what the code makes now.
 *
 * @module
 */

import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = new URL('../', import.meta.url);
export const at = (path: string) => fileURLToPath(new URL(path, ROOT));

/** Where the client core's own files are said to be. Nothing is read from there. */
const CORE_URL = 'theorem://core/core.js';

export async function run(command: string, args: string[], env: Record<string, string> = {}) {
  const { code } = await new Deno.Command(command, {
    args,
    env,
    cwd: at('.'),
    stdout: 'inherit',
    stderr: 'inherit',
  }).output();
  return code;
}

export async function must(command: string, args: string[]): Promise<void> {
  if ((await run(command, args)) !== 0) throw new Error(`${command} ${args[0]} failed`);
}

/** Bundles a module and all it imports as one plain script: JavaScriptCore loads no modules. */
export async function bundle(entry: string, folder: string, small = false): Promise<string> {
  const options = ['bundle', '--quiet', '--platform', 'browser'];
  // why: The client loads `prepare-turn.ts` with `import()`. Made into one file at once, `deno
  // bundle` then leaves out the start of a module that is imported through a `mod.ts`. Made into
  // parts first, it has no `mod.ts` left to go through.
  await must('deno', [...options, '--code-splitting', '--outdir', folder, entry]);
  const out = join(folder, 'all.js');
  await must('deno', [
    ...options,
    ...(small ? ['--minify'] : []),
    '-o',
    out,
    join(folder, basename(entry, '.ts').concat('.js')),
  ]);
  const code = (await Deno.readTextFile(out)).replaceAll('import.meta.url', `'${CORE_URL}'`);
  const left = /\bimport\.meta\b|^(?:import|export)\b/m.exec(code)?.[0];
  if (left) throw new Error(`the bundle has '${left}', which only a module can have`);
  return `(() => {\n'use strict';\n${code}\n})();\n`;
}

/** Where the Swift package keeps its scripts. They are built, not kept in git. */
const CORE = at('swift/Sources/Theorem/Core');

if (import.meta.main) {
  const folder = await Deno.makeTempDir({ prefix: 'theorem-swift-build-' });
  try {
    await Deno.mkdir(CORE, { recursive: true });
    const entries = { shims: 'swift/core/start.ts', core: 'swift/core/bridge.ts' };
    await Promise.all(
      Object.entries(entries).map(async ([name, entry]) => {
        const script = await bundle(at(entry), join(folder, name), true);
        const kept = join(CORE, `${name}.js`);
        if (!Deno.args.includes('--check')) await Deno.writeTextFile(kept, script);
        else if ((await Deno.readTextFile(kept).catch(() => '')) !== script) {
          console.error(`${name}.js is not what the code makes now: run \`deno task swift:build\``);
          Deno.exitCode = 1;
        }
      }),
    );
  } finally {
    await Deno.remove(folder, { recursive: true });
  }
}
