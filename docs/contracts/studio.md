# Studio contract

For maintainers of `studio/`. The package README (`studio/README.md`) speaks to builders; this file does not ship.

## Ownership

The studio's authoring logic and cookbooks: the editable profile draft,
its tree, the compiler that turns it into a kernel profile, TypeScript source
export, the cookbook catalog (research scout, travel concierge, code architect,
live concierge, Pantry, Gemini Embeddings 2, narrator, tool console,
tool seeds, sample HTTP inputs, portable function handlers, and item checks),
and the run-tab handoff.

The logic lives here, not in the frontend, so it is type-checked and tested
against the kernel it compiles for.

## The kernel is the truth

The studio is a projection of what the kernel holds. It never holds a rule of its own about a value.

`readStudioSource` calls the kernel's `profileFieldProblems` and `assertToolSettings` before it builds a draft. What the kernel refuses, the studio refuses at the line it is written, with the kernel's reason. It never drops a value and carries on. Those two checks need no complete profile, so a half-written agent still opens; `compileStudio` runs `defineProfile` on what it compiles, for the rest.

`tests/studio/kernel-agreement.test.ts` puts each bad value through both.

## Runs and sessions

A project run takes its wiring from the app: the setup names the entry in `entry`, and the entry exports `theorem`, a `TurnWiring`. The studio loads both with `loadSetup` from `@theoremjs/agents/cli`, the loader `agents test --setup` and `agents run --setup` use. The studio calls `register` once at load, runs every model call on `provider`, and passes `prepare` to the web handler, so a studio turn is the turn the app runs. The handler keeps its own profile, page execution, provider state and signal; the app's `onStage` answers first; credentials are read from the app before the session. An `execution` the app's `prepare` returns decides each call, and the studio's session still records it; a `background` it returns holds the calls that go on after their turn, so a studio turn's late call reaches the app's own store as on its other channels. The studio's chat has a notifier, so an open chat redraws when a late call ends. A setup can export `conversation`, which names, for an agent, a `core` (a web `ConversationCore`), an `intake` and an `onContinue`. That agent's chat then runs on the core, which brings its own `prepare`, provider, stores, inbox, notifier and background calls, so the studio does not pass `prepare`, `lateResultsDecider`, its notifier or its background calls for it. The open chat hears the core's notifier under the session the core keeps the chat under. The handler answers `/conversation/start` for that agent with `409`. Every other agent is as above.
A setup that exports `default` or `provider` fails to load and names the move; there is no fallback.
A decision whose setup `questions` entry is a builder (`{ input?, build }`) opens with `decision.questionsBuilt` and no questions; it compiles without them, and Save never writes questions for it. Its project run is served by `createTheoremDecisionHandler` with that builder, so the page's input form and the questions each answer names come from the same code the app runs.
Studio runs resolve their models through an isolated kernel scope's provider registry.
Provider host options can set `limits` for deadlines and upstream output. Studio uses the same kernel enforcement.
The runtime resolves only own entries in the host's provider vault. Inherited credentials and resolvers are unavailable.
Scripted live guardrail probes supply fixture credentials only for the selected model's primary and fallback slots.
Registered adapters can use object methods or class prototype methods. The kernel retains their method receivers for the run.
Replacing a scope registration affects later runs. It does not replace an active run's captured adapter contract.

A Studio chat compacts as an app's chat does. After a reply, `compactHistory` gets what that turn ran with (`compactedTurn`), so a compaction with `writer: 'provider'` can keep the model's thinking.

While a project's edits are unsaved, the saved agent and the edited agent run side by side under one composer. The composer takes its controls from the edited agent, and only enters what is typed: each side does with it what its own composer would. An idle side sends, a busy side queues, and a steer goes to each side whose running turn takes one. The composer's model control lists each side's own models and efforts in two columns, and a pick stays on that side, so the two can run different models. A side offers only what its profile offers, and a side that cannot take a file refuses that turn in its own pane. With no pick, each side runs its own default.

Exported agent handoffs ask the builder to supply shared atomic session storage when deployment uses several server instances.
The session contract of the `@theoremjs/web/server` handler uses `load` and `compareAndSwap`. Tool credentials use a separate store.
Exported handlers fit each session to its store's declared `capacity`, when it declares one, before accepting new execution claims.
Builders set `capacity` on the session store and the required `operationRetentionMs` in the host handler options.
These settings are host code; they do not enter the exported profile.
The handler stores version 3 operation records. It retains unresolved claims instead of restoring approvals after dispatch.
A trusted `StudioRuntime.execution` service can supply the same kernel coordination contract to Studio turns, invokes, and host calls.
New operation claims retain accepted request data and final prepared input through `SavedToolInvocation`.
Its `lookup` method checks saved operations before preparation hooks. It must enforce current resource access before returning saved results.
The default authoring runtime supplies no durable execution store. Browser replay cannot supply this service.
Studio turn replay and live answers preserve both the call ID and the kernel-issued operation ID.
Browser replay entries use operation IDs as keys. Live timers check the same reference before they stop.
A live relay can use `createTheoremSessionBoundary` with its authenticated session resolver and atomic store.
Pass its `toolExecution` to the kernel. Use `beforeEvent` to save checkpoint ownership before browser delivery.
A failed ownership write stops delivery of that checkpoint.
Live page callbacks wait for a claimed dispatch grant. Permission and sign-in decisions precede the grant.
The grant carries final prepared arguments. The relay routes its correlated result to the session boundary.
The local browser runtime supplies memory coordination and result delivery for its own authoring session.
Its authority remains in that browser. It does not provide recovery after a browser restart.
Text and host browser transports retain the same execution authority.
Text and live browser transports save checkpoint ownership before delivery and check it before resumption.
Runtime methods retain their original receiver, including methods that read private class fields.
An injected runtime coordinator also needs a paired `pageExecution` service when browser tools require it.
For a custom protocol in a host-supplied authoring runtime, pass definitions through `StudioRuntime.providerDefinitions`.
The runtime registers these definitions before profiles. They remain host code and never enter saved profile JSON.
The public demo retains its separate provider policy.
`startStudioConversation` stores a conversation that opens on the page's blocks, then reads it back with
`studioConversation`. So a builder sees a draft's tool data in it also when `tools.showData` is `false`.
Each studio tab keeps its workspace, its chats' refs, its map and its page values in the browser's IndexedDB, under the tab's id; its sessionStorage holds only that id and the key its page runs seal with. A reload keeps the records, and a duplicated tab starts with a copy. Each studio tab sweeps when it opens and each `GONE_MS` while it is open; a sweep clears a closed tab's records once it has seen the tab closed for `GONE_MS`. A tab hands a run off only once it holds the run's lock, so the run tab can tell it closed. Keys and the sealing key never go into IndexedDB. A run handed to a new tab is kept with its tools' credentials masked, and the run tab asks the studio tab that opened it for them and for the keys, through `postMessage`.

A Studio chat keeps its conversation in a sealed store. A run in the page seals with a key that the tab keeps. A project run seals with one key that `serve.ts` makes for each Studio run and hands to every load, so a chat survives a Save or an edit. Quitting Studio ends the chats. The key is never written to disk.

A project run keeps its chats' sessions (the gates they wait on, their answers, their detached calls) in `serve.ts`, in memory, and each load reads and writes them over `POST <base>/sessions` with a token that only its input gave it. So a gate outlives a reload: its answer runs on the new load, and a call the new load no longer has fails as an unregistered tool. A replaced load stays until the calls it detached end, and their results land in the kept session. A load that exits with a call still running leaves that call with no known end.

A key test names the provider whose models read the slot, and asks that provider's declared `check` through `checkKey`. The studio knows no key prefixes. A provider from a project's own definition is checked through the project's registration; with no `check` the answer is `unchecked`. The shared handler reaches public hosts only. The key is never logged, kept, or sent back.

When a project opens, the command asks each provider an agent's models name about its key once, with the project's own vault (`GET <base>/keys`). Each answer is one line; `--offline` leaves the requests out, and `--quiet` leaves out every line.

The command keeps every event of a studio run: what to look at (not a project that opens with nothing), each key that is not accepted, each run that fails (an `error` line in its stream, or a reply that is not 2xx), and each error the page meets (it `POST`s `{ text }` to `<base>/events`). A repeat of the last event is counted, not kept again. `GET <base>/events` lists them, and `GET <base>/events?follow` streams them as server-sent events: the kept ones, then each new one. A run that ends well is not an event. The run's reply reaches the page unchanged.
`GET <base>/status` answers, as plain text, what the command printed when the project opened, as it is now: what loaded, what the key checks said, and what to look at. `theorem-studio status` and `theorem-studio errors [--follow]` read these two routes from the studio open on the project's setup, and change nothing. `agents studio …` finds the `@theoremjs/studio` the project installed and runs its command with the same arguments; it never installs it.

## The prompt box

The draft holds a system prompt as markup text, in `identity.system`. `parseSystemMarkup` in `studio/system-markup.ts` reads it. The studio shows that text in two views, and neither view keeps a second copy.

| View | What it does |
| --- | --- |
| Formatted | `PromptEditor` opens the text in a rich text editor. `studio/prompt-doc.ts` converts the text to the editor's document and back. |
| Code | `TextAreaRow` shows the text as written. |

These rules must stay true:

- Opening the formatted view does not change the draft. `samePrompt` compares what two texts say, so the place of a `{private: …}` mark around a block mark or a `when` does not count.
- Text that the formatted view would change stays in the code view. `promptDocProblem` gives the reason, and the toggle shows it.
- Private text is trimmed when it is read, so `promptMarkup` writes the spaces at its edges outside the mark.
- A change that waits on the shared-change dialog stays on screen. `ChangeHeld` tells the editor. Change keeps the text and the caret, and Cancel opens the prompt again from the draft.

## Package boundary

The kernel's boundary rule, "Host decides, Theorem runs", keeps assistants and
demo product out of the `@theoremjs/agents` package.
`scripts/verify-publish-bundle.ts` checks that `studio/` stays out of the
kernel's npm and JSR packages, and that no public entrypoint re-exports a test hook. `scripts/build-npm-studio.ts` builds the npm package
`@theoremjs/studio` (`npm run build:npm:studio`), and copies `studio/README.md` into it.
The package's `dependencies` are those of `studio/package.json`, unchanged. TypeScript is one of them: the server
reads and changes the project's files with it.

The studio's server, its runs and its exported handlers use `@theoremjs/web`, which has no React. Its peers are `zod`, `@theoremjs/agents` and `@theoremjs/web`, and `@theoremjs/react` as an optional exact peer. React, React DOM and the design packages are not peers, so `npx theorem-studio` installs beside any React, or none: npm refuses an install when a peer, even an optional one, is present at a version outside its range. The command runs the built page and checks only those packages (`studio/installed.mjs`). A host that shows the screen in its app installs `@theoremjs/react` and its peers.

Generic authoring vocabulary the kernel schema owns (`STUDIO_AUTH_TYPES`,
`StudioAuthType`, `studio.*` field metadata) stays in `@theoremjs/agents/schema`.

Tests live in `tests/studio/` (the server and compiler) and `studio/tests/` (the screen's logic, `npm --prefix studio test`).
