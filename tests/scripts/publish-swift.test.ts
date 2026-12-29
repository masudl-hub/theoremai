import { join } from 'node:path';
import { assert, assertEquals, assertRejects, assertThrows } from '@std/assert';
import {
  publishedManifest,
  publishedReadme,
  swiftPackage,
  writePackage,
} from '../../scripts/publish-swift.ts';

const read = (path: string) => Deno.readTextFile(new URL(`../../${path}`, import.meta.url));

async function git(cwd: string, ...args: string[]): Promise<string> {
  const { code, stdout, stderr } = await new Deno.Command('git', { args, cwd }).output();
  if (code !== 0) throw new Error(new TextDecoder().decode(stderr));
  return new TextDecoder().decode(stdout).trim();
}

/** Runs `test` with a checkout of a repository that has one commit on `main`, and its origin. */
async function withCheckout(test: (root: string, origin: string) => Promise<void>): Promise<void> {
  const folder = await Deno.makeTempDir({ prefix: 'theorem-swift-remote-' });
  const [root, origin] = [join(folder, 'checkout'), join(folder, 'origin')];
  try {
    await git(folder, 'init', '--quiet', '--bare', origin);
    await git(folder, 'init', '--quiet', '--initial-branch', 'main', root);
    await git(root, 'remote', 'add', 'origin', origin);
    await Deno.writeTextFile(join(root, 'theorem.ts'), 'the source');
    await git(root, 'add', '.');
    const by = ['-c', 'user.name=t', '-c', 'user.email=t@t.test'];
    await git(root, ...by, 'commit', '--quiet', '-m', 'source');
    await git(root, 'push', '--quiet', 'origin', 'main');
    await test(root, origin);
  } finally {
    await Deno.remove(folder, { recursive: true });
  }
}

/** A package that holds only the files given. */
const holding = (files: Record<string, string>) => async (folder: string) => {
  for (const [name, text] of Object.entries(files)) {
    await Deno.writeTextFile(join(folder, name), text);
  }
};

Deno.test('the published manifest has every product and no tests', async () => {
  const manifest = await read('swift/Package.swift');
  const published = publishedManifest(manifest);
  assertEquals(published.match(/\.library\(.*/g), manifest.match(/\.library\(.*/g));
  assertEquals(published.match(/\.target\(.*/g), manifest.match(/\.target\(.*/g));
  assert(!published.includes('Test'));
});

Deno.test('a test target the manifest splits over lines stops the publish', () => {
  assertThrows(() => publishedManifest('    .testTarget(\n      name: "TheoremTests"),\n'));
});

Deno.test('a link to a file of this repository leads to it on GitHub, and other links stay', () => {
  const blob = 'https://github.com/masudl-hub/theoremai/blob/main';
  assertEquals(
    publishedReadme(
      '[a](../CONTRIBUTING.md#b) [c](old-app/README.md) [d](#e) [f](https://g.test/h)',
    ),
    `[a](${blob}/CONTRIBUTING.md#b) [c](${blob}/swift/old-app/README.md) [d](#e) [f](https://g.test/h)`,
  );
});

Deno.test('the package holds the sources git has, and nothing else of the repository', async () => {
  const core = new URL('../../swift/Sources/Theorem/Core/core.js', import.meta.url);
  const isBuilt = await Deno.stat(core).then(
    () => true,
    () => false,
  );
  const folder = await Deno.makeTempDir({ prefix: 'theorem-swift-package-' });
  try {
    if (!isBuilt) {
      await assertRejects(() => writePackage(folder), Error, 'deno task swift:build');
      return;
    }
    await writePackage(folder);
    const root = [...Deno.readDirSync(folder)].map(({ name }) => name).sort();
    assertEquals(root, ['LICENSE', 'Package.swift', 'README.md', 'Sources']);
    const sources = [...Deno.readDirSync(join(folder, 'Sources'))].map(({ name }) => name).sort();
    assertEquals(sources, ['Theorem', 'TheoremUI', 'TheoremWire']);
    assert((await Deno.stat(join(folder, 'Sources/Theorem/Core/core.js'))).size > 100_000);
  } finally {
    await Deno.remove(folder, { recursive: true });
  }
});

Deno.test('a version is a tag that holds the package alone, and no branch or file moves', () =>
  withCheckout(async (root, origin) => {
    const main = await git(origin, 'rev-parse', 'main');
    await Deno.writeTextFile(join(root, 'package.json'), 'the version CI wrote');
    const swift = swiftPackage('aaa', root, holding({ 'Package.swift': '1', 'core.js': '1' }));
    assertEquals(await swift.published('1.0.0-next.1.gaaa'), false);
    await swift.publish('1.0.0-next.1.gaaa');
    assertEquals(await swift.published('1.0.0-next.1.gaaa'), true);
    assertEquals(await swift.published('1.0.0'), false);

    const tag = '1.0.0-next.1.gaaa';
    assertEquals(await git(origin, 'ls-tree', '--name-only', tag), 'Package.swift\ncore.js');
    assertEquals(await git(origin, 'rev-list', '--count', tag), '1');
    assert((await git(origin, 'log', '-1', '--format=%b', tag)).endsWith('/commit/aaa'));
    assertEquals(
      await git(origin, 'for-each-ref', '--format=%(refname)', 'refs/heads'),
      'refs/heads/main',
    );
    assertEquals(await git(origin, 'rev-parse', 'main'), main);
    assertEquals(await git(root, 'status', '--porcelain'), '?? package.json');
  }));

Deno.test('a published version never changes', () =>
  withCheckout(async (root, origin) => {
    await swiftPackage('aaa', root, holding({ 'a.swift': '1' })).publish('1.0.0');
    await assertRejects(() =>
      swiftPackage('bbb', root, holding({ 'a.swift': '2' })).publish('1.0.0'),
    );
    assertEquals(await git(origin, 'show', '1.0.0:a.swift'), '1');
  }));

Deno.test('the tag of the GitHub release is not a Swift version', () =>
  withCheckout(async (root) => {
    await git(root, 'push', '--quiet', 'origin', 'main:refs/tags/v1.0.0');
    assertEquals(await swiftPackage('aaa', root).published('1.0.0'), false);
  }));
