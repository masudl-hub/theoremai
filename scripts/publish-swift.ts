/**
 * Publishes the Swift package at the version the npm packages carry. Swift Package Manager installs
 * from a git repository, and reads `Package.swift` at the root of the tag that names the version.
 * So each version is a commit in this repository that holds the package alone and is on no branch,
 * with a tag. The tag is the version without a `v`; `v<version>` is the GitHub release.
 *
 *   deno task swift:package <folder>         writes the package as it is published, and sends nothing
 *   deno run -A scripts/publish-swift.ts     publishes the version in package.json, from publish-npm.yml
 *
 * publish-preview.ts publishes a preview with the functions here. Run `deno task swift:build` first.
 *
 * @module
 */

import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const SOURCE = 'https://github.com/masudl-hub/theoremai';

/** The scripts `deno task swift:build` makes. Git does not hold them, and the package needs them. */
const BUILT = ['core.js', 'shims.js'].map((name) => `swift/Sources/Theorem/Core/${name}`);

/** Runs `git` in `cwd` and gives what it prints; throws when it fails. */
async function git(args: string[], cwd: string, env: Record<string, string> = {}): Promise<string> {
  const { code, stdout, stderr } = await new Deno.Command('git', { args, cwd, env }).output();
  if (code !== 0) {
    throw new Error(`git ${args[0]} failed in ${cwd}: ${new TextDecoder().decode(stderr)}`);
  }
  return new TextDecoder().decode(stdout);
}

/** The package's manifest without its tests, which need the rest of this repository to run. */
export function publishedManifest(manifest: string): string {
  const published = manifest.replace(/^ *\.testTarget\(.*\),\n/gm, '');
  if (/testTarget|Tests/.test(published)) {
    throw new Error('swift/Package.swift has a test target that is not on one line');
  }
  return published;
}

/** The README, with each link to a file of this repository as a link to it on GitHub. */
export function publishedReadme(readme: string): string {
  return readme.replace(/\]\((?!https?:|#|mailto:)([^)]+)\)/g, (_, path: string) => {
    const { pathname, hash } = new URL(path, 'file:///swift/README.md');
    return `](${SOURCE}/blob/main${pathname}${hash})`;
  });
}

/** Writes the package as it is published to `folder`: the manifest, the sources, README, license. */
export async function writePackage(folder: string): Promise<void> {
  const read = (path: string) => Deno.readTextFile(join(ROOT, path));
  const tracked = (await git(['ls-files', '-z', 'swift/Sources'], ROOT)).split('\0');
  for (const path of [...tracked.filter(Boolean), ...BUILT]) {
    const to = join(folder, path.slice('swift/'.length));
    await Deno.mkdir(dirname(to), { recursive: true });
    await Deno.copyFile(join(ROOT, path), to).catch((cause) => {
      const hint = BUILT.includes(path) ? ': run `deno task swift:build` first' : '';
      throw new Error(`cannot copy ${path}${hint}`, { cause });
    });
  }
  await Deno.writeTextFile(
    join(folder, 'Package.swift'),
    publishedManifest(await read('swift/Package.swift')),
  );
  await Deno.writeTextFile(
    join(folder, 'README.md'),
    publishedReadme(await read('swift/README.md')),
  );
  await Deno.copyFile(join(ROOT, 'LICENSE'), join(folder, 'LICENSE'));
}

/** The Swift package's versions, as a run that publishes uses them. */
export interface SwiftPackage {
  /** Whether the repository on GitHub has a tag for `version`. */
  published: (version: string) => Promise<boolean>;
  /** Commits the package on its own, and sends it as the tag `version`. No branch moves. */
  publish: (version: string) => Promise<void>;
}

/**
 * The versions in the `origin` of the checkout at `root`. `write` puts the package in a folder;
 * `sha` is the commit it is from.
 */
export function swiftPackage(
  sha: string,
  root: string = ROOT,
  write: (folder: string) => Promise<void> = writePackage,
): SwiftPackage {
  return {
    published: async (version) =>
      (await git(['ls-remote', 'origin', `refs/tags/${version}`], root)) !== '',
    publish: async (version) => {
      const scratch = await Deno.makeTempDir({ prefix: 'theorem-swift-publish-' });
      try {
        const folder = join(scratch, 'package');
        await Deno.mkdir(folder);
        await write(folder);
        // why: an index and a work tree of its own, so the checkout's files and index stay as they are.
        const own = { GIT_INDEX_FILE: join(scratch, 'index'), GIT_WORK_TREE: folder };
        await git(['add', '--all', '--force', '.'], root, own);
        const tree = (await git(['write-tree'], root, own)).trim();
        const by = ['-c', 'user.name=theorem', '-c', 'user.email=theorem@users.noreply.github.com'];
        const message = `Theorem ${version} for Swift\n\nFrom ${SOURCE}/commit/${sha}`;
        const commit = (await git([...by, 'commit-tree', tree, '-m', message], root)).trim();
        await git(['push', '--quiet', 'origin', `${commit}:refs/tags/${version}`], root);
      } finally {
        await Deno.remove(scratch, { recursive: true });
      }
    },
  };
}

/** The environment variable `key`; throws when it is not set. */
export function env(key: string): string {
  const value = Deno.env.get(key);
  if (!value) throw new Error(`${key} is not set`);
  return value;
}

if (import.meta.main) {
  const [folder] = Deno.args;
  if (folder) {
    await writePackage(folder);
    console.log(`Wrote the Swift package to ${folder}.`);
  } else {
    const { version } = JSON.parse(await Deno.readTextFile(join(ROOT, 'package.json')));
    const swift = swiftPackage(env('GITHUB_SHA'));
    if (await swift.published(version)) console.log(`Swift ${version} is already up.`);
    else {
      await swift.publish(version);
      console.log(`Published Swift ${version}.`);
    }
  }
}
