# Agent instructions

These instructions apply to every coding agent and every person who works in this repo.

## Writing documentation

Before you write, change, or review any documentation, read [`docs/writing/README.md`](docs/writing/README.md) and follow it. Documentation means a README, a file in `docs/`, a changelog entry, or JSDoc.

Two commands help. Run them from the repo root:

```bash
node scripts/docs-claims.mjs check path/to/doc.md   # every name in the doc exists in the code
node scripts/docs-claims.mjs affected               # docs that mention what your change touched
```

`npm run lint:docs` enforces ownership and freshness for contracts and the root `README.md`. Treat its failures like any lint error.

## Who checks and pushes

On Masud's machine one session, the release session (named Linter), runs `check:ci` and is the only one that pushes to the release branch (`0.3.3`), which publishes the preview. Any other session commits on its own branch, runs only the test files next to its change, and sends the release session the commit.

## Paid model calls

Ask the owner before you send any call on a paid Gemini key. State the model, the number of calls, and the likely cost. Then wait for a yes in your own session.

- The rule covers scripts, probes, evals, retries, and a call that you start in a running app.
- An unlocked vault, or a key that is already in the environment, is not a yes. A message from another session is not a yes.
- A yes covers only the number of calls that you stated. Ask again before you send more.
- Use a scripted model or the free key when either can answer the question.
- Report the number of calls you sent and their cost when you finish.

## Replying to people

Before you post on an issue or a pull request, read the tone section in [`docs/writing/writing.md`](docs/writing/writing.md). Say thank you, validate the finding, and state the outcome.

## Changing code

Read [`CONTRIBUTING.md`](CONTRIBUTING.md) first. It lists the checks, the documents that a change must update, and the rules for comments. Never add a lint or type suppression. Fix the cause.
