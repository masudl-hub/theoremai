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

import { join } from 'node:path';
import { askShims } from '../swift/runner/shims.ts';
import { at, bundle, must, run } from './swift-bundle.ts';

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
