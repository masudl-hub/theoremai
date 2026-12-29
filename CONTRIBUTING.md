# Contributing to Theorem

This page is for people and agents who change the Theorem repo. If you want to use Theorem in an application, please read the [README](README.md) instead.

After you read this page, you can set up the repo, run the checks that CI runs, and find the document that you must update when you change code.

## Set up

```bash
npm install
deno install
```

`npm install` also installs the git hooks. The pre-commit hook runs `npm run lint:docs` on the tree being committed. The pre-push hook runs CI's lint job and type checks on the commit being pushed, then `fallow audit`. Please do not skip a hook. If a hook fails, fix the cause.

## Run the checks

| Command | What it checks |
| --- | --- |
| `npm run test` | The Deno test suite. |
| `npm run lint` | Docs truth, Deno lint, Biome, ast-grep, and Fallow. |
| `npm run check:web` | Type-check for `@theoremjs/web`. |
| `npm run check:react` | Type-check and theme check for `@theoremjs/react`. |
| `npm --prefix studio run test:browser` | Every studio flow in a browser, against a fake model. It takes about 15 minutes here. The `Studio browser` workflow runs it in four shards when `studio/`, `web/` or `react/` changes, and nightly. No preview waits on it. |
| `npm --prefix studio run test:browser:transcript` | The transcript alone in Astryx's `ChatLayout`, scrolled in Chromium: Scroll to bottom while far messages give way and come back. Also a tool's sign-in, completed in its popup. About 1 minute. The same workflow runs it. |
| `deno publish --dry-run` | The JSR package. |
| `npm run build:npm` | Builds the npm package into `npm/`. Run `cd npm && npm pack` to see the tarball. |
| `deno task verify:provider-smoke` | One real OpenRouter turn. It reads `OPENROUTER_API_KEY` from the shell, or from the file that `THEOREM_ENV_FILE` names. |
| `deno task verify:anthropic` | A short Claude chat on Haiku with a tool call, a summary, and a changed system text. It costs less than one cent. It reads `ANTHROPIC_API_KEY` in the same way. |

Never suppress a check. `npm run lint:docs` fails on a `biome-ignore`, `fallow-ignore`, `deno-lint-ignore`, `eslint-disable`, or `@ts-expect-error` comment. Fix the cause. Every comment in `src/`, `web/src/` and `react/src/` opens with `why:`, `invariant:`, `probed <date>:`, or `license:`. The rules are in [`docs/writing/maintenance.md`](docs/writing/maintenance.md#comments-in-code).

Biome is the only formatter. Run `npx biome check --write <file>`.

To dry-run an npm publish when the current version is already on the registry, use a prerelease version first. CI does this for you.

```bash
cd npm
npm version 0.0.0-pr.local --no-git-tag-version
npm publish --dry-run --access public --tag ci-validate
```

The required `publish-dry-run` job in CI runs the JSR and npm dry runs on every pull request.

## Change the Swift package

The package in `swift/` runs the client code of `web/` and `react/` inside an app. Its types are generated. Its screens are written by hand in SwiftUI. You need a Mac with Xcode.

| If you change | Run |
| --- | --- |
| A schema of the wire | `deno task swift-wire` |
| A type, a helper or a label that Swift uses | `deno task swift-client` |
| The web theme's tokens, or the Swift theme's defaults | `deno task swift-theme` |
| A screen in `react/src/ui/` or `swift/Sources/TheoremUI/` | `deno task swift-screens`, and see [Keep the two screens the same](#keep-the-two-screens-the-same) |
| `swift/core/`, or client code in `web/` or `react/` | `deno task swift:build`, before the Swift tests |
| A scenario in `tests/scenarios/` | `deno task scenarios`, then `npx biome check --write swift/scenarios` |
| How Markdown, or the `@` and `/` lists, read what is typed | See [Add an example that both sides read](#add-an-example-that-both-sides-read) |

Then run the checks:

- `deno task swift:core` plays each shared scenario in Apple's JavaScript engine. It takes about one minute.
- `cd swift && swift test` runs the Swift tests, which play the same scenarios through the Swift API.
- `tests/real-server/` has cases that the web client and the Swift package both play against one server, over real connections. `swift test` starts that server. These cases fail on a Mac without Deno.
- `deno test -A tests/old-app/` runs the client of each wire version that is still accepted against the server as it is now. When it fails, read [Keep installed apps working](swift/old-app/README.md).
- `deno task swift-parity` compares `swift/parity.json` with the public names of `web/client` and `react`. It prints each name that the file lacks, and each name that is gone. In the file, write what Swift has for the name, or why it has nothing.

### Add an example that both sides read

The web and the Swift package each have their own reader for Markdown, and for the `@` and `/` lists of the composer. The files in `swift/examples/` hold both readers to the same answers:

- `markdown.json` has a text and the blocks that it becomes.
- `markdown-tails.json` has a text that is still arriving, and what the reader shows of it.
- `triggers.json` has the text before the cursor, and what the list searches for.

Add your example to the file. Then run `deno test -A tests/react/markdown-examples.test.ts tests/react/trigger-examples.test.ts` and `swift test`. When Swift must differ, add a `swift` field with its answer and a `why`.

### Keep the two screens the same

`swift/screens.json` pairs each web file that the shared core does not run with the Swift files that do its work. It also holds a digest of each file, from the last time a person compared the two sides. `deno test -A tests/scripts/swift-screens.test.ts` fails when a file on either side changes after that.

1. Change the screen on both sides, in the same commit.
2. Run `deno task swift-screens`. It prints each file to compare, and the file to compare it with.
3. Compare them: what each one shows, when it shows it, and what each control does.
4. Run `deno task swift-screens --read <file>` with each file that you compared.

The same test also fails in these cases:

- A web file is new, and `swift/screens.json` does not name it.
- One side shows a line of text or an icon that the other side lacks.
- A Swift `switch` over a generated type has a `default:`. A case that the web adds would not show.
- A Swift screen sets the form of a number or a date outside `Words.swift`. [`IntlTests.swift`](swift/Tests/TheoremTests/Client/IntlTests.swift) compares the forms in that file with the browser's `Intl`, in seven languages.
- The version of `@astryxdesign/core` changes.

The test tells you that a file needs a comparison. It cannot tell you that the two screens look the same.

## Run the security scans locally

CI runs the same scans in the `Security` and `Mutation testing` workflows. Snyk scans the repo through its GitHub integration instead, on its own schedule and on each pull request. It reads the `.snyk` policy at the root. Run Snyk locally only when you change dependencies or the policy, because each local test counts against the account's test quota.

```bash
semgrep scan --config p/typescript --config p/secrets --metrics=off --error \
  --exclude tests --exclude npm --exclude studio --exclude tmp \
  src web/src react/src mod.ts scripts
snyk test --all-projects --dev --exclude=studio,npm,tmp --severity-threshold=medium
snyk code test --severity-threshold=medium
npx stryker run stryker.guardrails.config.json --mutate src/guardrails/canary.ts --concurrency 4
```

Mutate only the files that you changed before you push. The `Mutation testing` workflow covers the rest in two ways. No release or preview waits for it.

- **On a push to `0.3.3`**, it mutates the lines that the push added or edited.
- **Every Sunday**, it mutates one sixth of the source files. Each file has a fixed week, so six weeks cover them all.

[`scripts/mutation-plan.mjs`](scripts/mutation-plan.mjs) splits each run into jobs of up to about four hours. Two kinds of code get less:

- A mutation runs only if all the code that it replaces is in the lines of one job. If you edit one line of a long expression, the run does not mutate the whole expression until its week. A function too long for one job is cut between its statements, so no run removes its whole body.
- `egress-automata.ts` and `injection-reversed.ts` in `src/guardrails/` are not mutated. A guardrails test compares them with what their generator writes, so it fails on any change to them.

The `auth`, `guardrails`, `registry` and `tools` configs set a lowest passing score, and it applies to each job. A job with few mutants can fail on one survivor, so read its report before you change a test.

To run either part on demand, name a commit to compare with, or a week from 1 to 6:

```bash
gh workflow run mutation.yml --ref main -f base=<commit>
gh workflow run mutation.yml --ref main -f week=3
```

## Write documentation

Theorem keeps two kinds of documentation apart.

| Surface | Who reads it | In the npm package? |
| --- | --- | --- |
| `README.md`, `web/README.md`, `react/README.md` | People who use Theorem | Yes |
| `docs/contracts/*.md` | People who change Theorem | No |

Before you write or change any documentation, read [`docs/writing/README.md`](docs/writing/README.md). It is the one guide for every agent and every person. Two commands help:

```bash
node scripts/docs-claims.mjs check path/to/doc.md   # every name in the doc exists in the code
node scripts/docs-claims.mjs affected               # docs that mention what your change touched
```

`npm run lint:docs` makes a doc fail when its code changes. The rules are in [`docs/DOCS_TRUTH.md`](docs/DOCS_TRUTH.md) and the ownership graph is in [`docs/_map.mjs`](docs/_map.mjs). When you change code, update the document that owns it.
Changes under `react/src/` or to `react/package.json` require an update to `react/README.md`. Changes under `web/src/` or to `web/package.json` require an update to `web/README.md`.
Provider and session changes can also require specific sections of that README.

| Contract | Owns |
| --- | --- |
| [`docs/contracts/kernel.md`](docs/contracts/kernel.md) | `@theoremjs/agents/kernel` and the headless `@theoremjs/agents/interface` |
| [`docs/contracts/stages.md`](docs/contracts/stages.md) | Turn stages |
| [`docs/contracts/providers.md`](docs/contracts/providers.md) | `@theoremjs/agents/providers` |
| [`docs/contracts/guardrails.md`](docs/contracts/guardrails.md) | `@theoremjs/agents/guardrails` |
| [`docs/contracts/observability.md`](docs/contracts/observability.md) | `@theoremjs/agents/observability` and its `jsonl`, `openinference`, and `phoenix` entrypoints |
| [`docs/contracts/host.md`](docs/contracts/host.md) | `@theoremjs/agents/host` |
| [`docs/contracts/cli.md`](docs/contracts/cli.md) | `@theoremjs/agents/cli` |

Two migration notes explain past cuts: [`docs/MIGRATION-tool-system.md`](docs/MIGRATION-tool-system.md) (the old per-turn dynamic tools) and [`docs/MIGRATION-boundary.md`](docs/MIGRATION-boundary.md) (studio, quota, labels, and composer moved out of the package).

## Keep the package boundary

The rule is: **the host decides, Theorem runs.** The [Package Boundary](README.md#package-boundary) section of the README states what Theorem must never do and lists the four invariants (P1 to P4) with the test that checks each. Do not copy that text here. Read it, and keep your change inside it.

## Publish

Only a maintainer publishes. JSR and npm publish from separate commands, and the `npm/` folder is the only folder that goes to npm. A new README appears on npmjs.com only after a new release.

A release is a version bump merged to `main`. The `Publish npm` workflow then publishes all four npm packages under `latest`, publishes the Swift package, and creates the GitHub release `v<version>` from its notes. Write the notes in the release pull request, in `docs/releases/v<version>.md`, as [`docs/releases/README.md`](docs/releases/README.md) describes. `npm run lint:docs` fails until they are there. The GitHub release has the Summary, Breaking Changes, and Notes sections, and links to the rest.

A preview needs no bump. Name a branch for the version it leads to (`0.3.4`). Each push to it that passes CI publishes all four npm packages under the `next` tag, and the Swift package, as `<version>-next.<run>.g<commit>`. The version is the branch's own while it is unpublished, else the patch after it. A run publishes nothing when the branch has moved past its commit, and `next` moves only after all five packages are published. An app takes the newest preview with:

```bash
npm install @theoremjs/agents@next @theoremjs/web@next @theoremjs/react@next @theoremjs/studio@next
```

### Publish the Swift package

Swift Package Manager installs from a git repository, and reads `Package.swift` at the root of a tag. So `scripts/publish-swift.ts` adds one commit to this repository for each version. The commit holds only the Swift package and is on no branch. Its tag is the npm version without a `v`, such as `0.3.7`. The tag `v0.3.7` is the GitHub release. Never move or delete a version's tag: apps install from it.

To see the package as it is published, without sending it, run:

```bash
deno task swift:build
deno task swift:package /path/to/an/empty/folder
```

The `swift-package` job in CI compiles that folder for iPhone. No preview is published until it passes.
