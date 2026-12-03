// invariant: A page opens without the field docs, the catalog or the detection patterns. It reads the
// closed unions and the label wording from modules that import none of them, and loads the
// detection patterns only when it sends (`web/src/client/prepare-turn.ts`).
import { assert, assertEquals } from '@std/assert';

const ROOT = new URL('../../', import.meta.url);

type InfoModule = {
  specifier: string;
  dependencies?: { specifier: string; code?: { specifier: string }; isDynamic?: boolean }[];
};

/** The repo files a module loads before it runs: every static import, followed. */
async function staticGraph(path: string): Promise<Set<string>> {
  const out = await new Deno.Command(Deno.execPath(), {
    args: ['info', '--json', new URL(path, ROOT).pathname],
    cwd: ROOT.pathname,
  }).output();
  assert(out.success, new TextDecoder().decode(out.stderr));
  const { roots, modules } = JSON.parse(new TextDecoder().decode(out.stdout)) as {
    roots: string[];
    modules: InfoModule[];
  };
  const byUrl = new Map(modules.map((m) => [m.specifier, m]));
  const seen = new Set<string>();
  const queue = [...roots];
  while (queue.length > 0) {
    const url = queue.pop() ?? '';
    if (seen.has(url)) continue;
    seen.add(url);
    for (const dep of byUrl.get(url)?.dependencies ?? []) {
      if (!dep.isDynamic && dep.code) queue.push(dep.code.specifier);
    }
  }
  const root = ROOT.href;
  return new Set([...seen].filter((u) => u.startsWith(root)).map((u) => u.slice(root.length)));
}

const DOCS_AND_CATALOG = [
  'src/kernel/field-docs.ts',
  'src/guardrails/label-notes.ts',
  'src/kernel/schema.ts',
];
const DETECTION = [
  'src/guardrails/detect-at.ts',
  'src/guardrails/credential-rules.ts',
  'src/guardrails/egress-urls.ts',
  'src/guardrails/injection.ts',
  'src/guardrails/canary.ts',
];

function assertNone(graph: Set<string>, banned: readonly string[]): void {
  assertEquals(
    banned.filter((path) => graph.has(path)),
    [],
  );
}

Deno.test('the label wording loads without the label docs or the field docs', async () => {
  assertNone(await staticGraph('src/guardrails/labels.ts'), DOCS_AND_CATALOG);
});

Deno.test('the closed unions import nothing', async () => {
  assertEquals([...(await staticGraph('src/kernel/vocabulary.ts'))], ['src/kernel/vocabulary.ts']);
});

Deno.test('the profile interface schema loads without the catalog or the detection patterns', async () => {
  const graph = await staticGraph('src/interface/profile-interface.ts');
  assertNone(graph, [...DOCS_AND_CATALOG, ...DETECTION]);
});

Deno.test('the web client reads a draft with the detection patterns only in prepare-turn, which it loads when it sends', async () => {
  const dir = new URL('web/src/client/', ROOT);
  const readers: string[] = [];
  const staticLoads: string[] = [];
  for await (const entry of Deno.readDir(dir)) {
    if (!entry.isFile || !entry.name.endsWith('.ts')) continue;
    const source = await Deno.readTextFile(new URL(entry.name, dir));
    if (/\b(prepareUserTurn|sanitizeUserDraft)\b/.test(source)) readers.push(entry.name);
    if (/from '\.\/prepare-turn\.ts'/.test(source)) staticLoads.push(entry.name);
  }
  assertEquals(readers, ['prepare-turn.ts']);
  assertEquals(staticLoads, []);
});
