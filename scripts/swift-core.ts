/**
 * Plays every shared scenario in Apple's JavaScriptCore, on this Mac, and compares what the client
 * core did with `swift/scenarios/built`. It needs macOS and Xcode's command-line tools.
 *
 *   deno run -A scripts/swift-core.ts [--no-jit] [scenarios folder]
 *
 * `--no-jit` has the engine compile nothing, as it must in an app on an iPhone. What it builds goes
 * in a folder of the system's temporary one.
 *
 * @module
 */

import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { askShims } from '../swift/runner/shims.ts';

const ROOT = new URL('../', import.meta.url);
const at = (path: string) => fileURLToPath(new URL(path, ROOT));

/** Where the client core's own files are said to be. Nothing is read from there. */
const CORE_URL = 'theorem://core/core.js';

async function run(command: string, args: string[], env: Record<string, string> = {}) {
  const { code } = await new Deno.Command(command, {
    args,
    env,
    cwd: at('.'),
    stdout: 'inherit',
    stderr: 'inherit',
  }).output();
  return code;
}

async function must(command: string, args: string[]): Promise<void> {
  if ((await run(command, args)) !== 0) throw new Error(`${command} ${args[0]} failed`);
}

/** Bundles a module and all it imports as one plain script: JavaScriptCore loads no modules. */
async function bundle(entry: string, folder: string): Promise<string> {
  const options = ['bundle', '--quiet', '--platform', 'browser'];
  // why: The client loads `prepare-turn.ts` with `import()`. Made into one file at once, `deno
  // bundle` then leaves out the start of a module that is imported through a `mod.ts`. Made into
  // parts first, it has no `mod.ts` left to go through.
  await must('deno', [...options, '--code-splitting', '--outdir', folder, entry]);
  const out = join(folder, 'all.js');
  await must('deno', [...options, '-o', out, join(folder, basename(entry, '.ts').concat('.js'))]);
  const code = (await Deno.readTextFile(out)).replaceAll('import.meta.url', `'${CORE_URL}'`);
  const left = /\bimport\.meta\b|^(?:import|export)\b/m.exec(code)?.[0];
  if (left) throw new Error(`the bundle has '${left}', which only a module can have`);
  return `(() => {\n'use strict';\n${code}\n})();\n`;
}

/** The shims, and then the players with the core: some of the core needs the shims as it loads. */
async function writeScript(to: string): Promise<void> {
  const parts = await Promise.all([
    bundle(at('swift/core/start.ts'), join(out, 'shims')),
    bundle(at('swift/runner/play.ts'), join(out, 'play')),
  ]);
  await Deno.writeTextFile(to, parts.join(''));
}

const args = Deno.args.filter((arg) => arg !== '--no-jit');
const scenarios = args[0] ?? at('swift/scenarios');
const out = await Deno.makeTempDir({ prefix: 'theorem-swift-core-' });
const [script, runner, shims] = ['core.js', 'runner', 'shims.json'].map((name) => join(out, name));
try {
  await Promise.all([
    writeScript(script),
    must('swiftc', [
      '-O',
      '-module-cache-path',
      join(out, '..', 'theorem-swift-modules'),
      '-o',
      runner,
      at('swift/runner/main.swift'),
    ]),
    askShims().then((answers) => Deno.writeTextFile(shims, JSON.stringify(answers))),
  ]);
  const env: Record<string, string> = Deno.args.includes('--no-jit') ? { JSC_useJIT: '0' } : {};
  Deno.exitCode = await run(runner, [script, scenarios, shims], env);
} finally {
  await Deno.remove(out, { recursive: true });
}
