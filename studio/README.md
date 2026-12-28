# @theoremjs/studio

[![npm](https://img.shields.io/npm/v/@theoremjs/studio?logo=npm&label=npm&color=cb3837)](https://www.npmjs.com/package/@theoremjs/studio)
[![CI](https://github.com/masudl-hub/theoremai/actions/workflows/ci.yml/badge.svg)](https://github.com/masudl-hub/theoremai/actions/workflows/ci.yml)
[![MIT License](https://img.shields.io/badge/license-MIT-blue)](https://github.com/masudl-hub/theoremai/blob/main/LICENSE)
[![Ask DeepWiki](https://deepwiki.com/badge.svg)](https://deepwiki.com/masudl-hub/theoremai)

Edit, run, and test Theorem agents in a studio: on your own project with one command, or as a screen in your own app.

## The idea

The **studio** is a screen for one agent **profile** (see [`@theoremjs/agents`](https://www.npmjs.com/package/@theoremjs/agents)) at a time. You edit the profile as a form or as code, run it in a chat beside the editor, and probe its guardrails.

In the form, the system prompt opens formatted. Private text sits on a shaded ground. A block that starts and ends on private text is one shaded box, with its bullets inside it and any shared words in it cut out. Each option is one row: its name, then its values.

The studio keeps the prompt exactly as your file writes it: its lines, its parts and the white space at their edges. A line you don't change stays as written when you save, and a prompt you don't touch never shows as different from your files.

A value the files write once, in a constant or a helper, changes on every agent that shares it. Taking a model or a setting out of one agent takes it out of that agent only.

While your edits differ from your files, the chat runs both versions side by side: **Saved (your files)** and **Edited (studio)**. Each message, steer and stop reaches both, and each side can run its own model. **Hide saved** leaves the edited one alone.

The screen keeps the profile it edits in the browser, as a **draft**. It sends the draft with every request to a server under `/api/studio`. You choose which server answers:

```text
                    ┌──────────────────────────────┐
                    │ BROWSER                      │
                    │ <StudioScreen />             │
                    │ edits the draft · runs it    │
                    └──────────────┬───────────────┘
                                   │ POST /api/studio/*
                                   │ (the draft rides along)
                 ┌─────────────────┴──────────────────┐
                 ▼                                    ▼
┌────────────────────────────────┐  ┌────────────────────────────────┐
│ THE COMMAND                    │  │ YOUR APP                       │
│ npx theorem-studio             │  │ createStudioDraftHandler()     │
│                                │  │                                │
│ your project, on this machine  │  │ any visitor, on your server    │
│ saves edits to your files      │  │ saves nothing                  │
└────────────────────────────────┘  └────────────────────────────────┘
```

- **The command** opens your project's agents. It runs them with your project's tools and keys, and writes your edits back to your files.
- **The screen in your app** shows the same studio to your users. Your server answers with one handler. It runs drafts only on keys you choose to lend.

## Install

```bash
npm install -D @theoremjs/studio @theoremjs/agents @theoremjs/web
```

The command needs [Deno](https://deno.com). The installed `@theoremjs/studio`, `@theoremjs/agents`, and `@theoremjs/web` versions must match exactly. The command does not need React, so it installs beside any React version, or none. It needs `zod` 4.6.6 or later. It installs its own TypeScript 6, which it uses to read and change your project's files.

To show the screen in your app, also install `@theoremjs/react` at the same version, and React 19 and the design packages at the versions `@theoremjs/react` lists in `peerDependencies`:

```bash
npm install @theoremjs/react react react-dom @astryxdesign/core@0.7.28 @astryxdesign/theme-neutral@0.7.28 @stylexjs/stylex@0.19.0
```

## Open your project

```bash
npx theorem-studio
```

The command starts two servers that only this machine reaches: your project's server, under Deno, and the studio's page. It opens the project's **setup file**: `studio.setup.ts` or `<name>.studio.setup.ts`. When the project has several, it asks which one.

Add `"studio": "theorem-studio"` to your scripts to run it as `npm run studio`.

```text
theorem-studio [setup] [--editor <command>] [--deno-config <file>] [--no-watch] [--quiet] [--offline] [--verbose]
```

| Option | What it does |
| --- | --- |
| `setup` | The setup file to open, by its file or its name. |
| `--editor <command>` | The editor the studio opens a line of your files in. Default: `$VISUAL` or `$EDITOR` when it opens a window, else `code`. |
| `--deno-config <file>` | The Deno config your project loads with. Default: the `deno.json` or `deno.jsonc` in the folder you ran the command in, else the studio's. |
| `--no-watch` | Do not watch the files the setup reads. The studio reads them again when you come back to it. |
| `--quiet` | Print nothing about the project. Without it, the command prints what loaded (the setup, its entry, each agent with its type and providers, the tools by kind), then each problem, difference and unregistered profile or tool the page flags, when the project opens and when the list changes, then one line for each provider's key, then one line for each run that fails and each error the page meets. A line that repeats the one before is printed once. A project with nothing to look at prints `theorem studio: nothing to look at`. |
| `--offline` | Do not check the keys. Without it, the command sends each provider its models use one request, the `check` its definition declares, and prints whether the key works, is refused, is empty, or could not be checked. It never prints a key. |
| `--verbose` | Also print a line for every run, as it answers. Without it, only a run that fails prints, with what it said. |

### What the studio shows of your tools

The studio shows each tool your project registers, read from its registration. What your files write as code stays in your files: the row shows the value, says where the file sets it, and Save does not change it.

- **An access picked per call.** A tool with `access: { values, of }` shows the strongest of `values`, which is the access a tool has with no call in view. The `access` row says that the file sets it in code. A project run, and an edit to another setting of the tool, keep `of`, so each call still gets the access `of` picks.
- **An agent tool's own input.** The studio holds an agent tool's `fieldText`, `hostOnly` and `hostFields`, with each host field as JSON Schema. It builds the tool's input from them as the kernel does, so a label can name a host field, such as `{topic}`. The `onAgentCall` hook that reads the host fields is your host's code: a run in the page has none.

### Reading an open studio

Two more commands read a studio that is open on your project. They change nothing, so you, a script or a coding agent can run them at any time from another terminal:

```text
theorem-studio status [setup]
theorem-studio errors [setup] [--follow]
```

| Command | What it prints |
| --- | --- |
| `status` | Where the studio is open, what it loaded, what each key check said, and what to look at now. |
| `errors` | Every event the studio printed about the project (what to look at, each key that does not work, each run that fails, each error the page meets), each with its time. A run that ends well is not kept. |
| `errors --follow` | The same, then each new event as it comes, until the studio stops. |

With several setups open, name the one to read. The `agents` command runs the same commands through the studio you installed: `npx agents studio status`.

### The app's entry

The studio runs your agents the way your app runs them. Your app's entry point exports `theorem`, a `TurnWiring` from `@theoremjs/agents`, and your app's own server uses the same object:

```ts
// server/theorem.ts
import type { TurnWiring } from '@theoremjs/agents';

export const theorem: TurnWiring = {
  register: () => registerSupport(),
  provider: { vault: { openai: Deno.env.get('OPENAI_API_KEY') ?? '' } },
  prepare: (turn) => ({ ...turn, system: systemPromptFor(turn.host) }),
};
```

| Field | What the studio does with it |
|---|---|
| `register()` | Calls it once as it loads the project, before anything runs: register the project's profiles and tools here. It may be `async`. |
| `provider` | The keys, network, and limits every model call runs on. Without it, a run's model call fails for want of a key. |
| `prepare(turn)` | Gives it each text, image and speech turn, and runs the turn it returns: add the system prompt, history, credentials or `onStage` your app adds, and the `execution` and `background` that keep your app's late tool calls. The studio keeps the profile and the context the run was given, and records each call in its own session too. |
| `lateResultsDecider` | Decides, as your server does, who tells a chat's model that a background call ended. Unset, no chat wakes and no reply reads a late result. |

Unless the setup exports `conversation` for an agent, the studio's chat keeps its own conversation and never writes to your app's stores. `prepare` can change the history it is given.

The studio loads your entry in the environment you start it in. If the entry reads its keys as it loads, from `Deno.env` or a file an environment variable names, set them on the command that starts the studio, as you do for your app: `OPENAI_API_KEY=… theorem-studio`.

### What a setup file exports

The studio reads only these exports. `entry` is required; the others are optional.

| Export | What the studio does with it |
|---|---|
| `entry` | The path of your app's entry point, from the setup file: `export const entry = './server/theorem.ts'`. The studio loads its `theorem`, and reads the files it imports as part of the project. |
| `people`, `host` | Who a run's tools act for (below). |
| `conversation` | The agents whose chat runs on your app's own conversation (below). |
| `questions` | What each decision profile asks, by the profile's id: `{ [profileId]: { [questionId]: DecisionQuestion } }`. When your app builds a profile's questions for each decision, export the builder your app passes to `createTheoremDecisionHandler` instead, `{ input?, build }`: the run shows a form for `input` above the state, and each answer shows the questions `build` made. The editor shows where the builder is and lists no questions. |
| `images` | The pictures each decision profile can send, by the profile's id. A decision sends only those its state or questions name: `{ [profileId]: { [reference]: DecisionAsset } }`, where a reference is the name its questions write, such as `'<ghs02>'`. |

A setup file that still exports `default()` or `provider` does not open: the command names the move to the entry.

### Run an agent's chat on your app's conversation

Export `conversation` from the setup file when your app saves an agent's chats itself, and a studio chat must save there too. It takes an agent's profile id, and returns the conversation for that agent or `undefined`:

```ts
// theorem.studio.setup.ts
import type { StudioConversations } from '@theoremjs/studio/conversation';

export const conversation: StudioConversations = (profileId) =>
  profileId === 'support' ? { core: supportCore(), intake: supportIntake, onContinue } : undefined;
```

| Field | Use |
|---|---|
| `core` | Your app's `ConversationCore` from `@theoremjs/web/server`. Each chat call for the agent runs on it: a turn, a steer, a stop, a read, a rewind, an answer to a gate and a follow-up. |
| `intake` | Saves each message the page sends in your app, as the web handler's `intake`. |
| `onContinue` | Says who runs the next reply when one ends with items that wait, as the web handler's `onContinue`. Theorem sets no default. |

For that agent:

- The core brings its own `prepare`, provider, keys, stores, inbox, notifier and background calls. The studio does not use `theorem.prepare`, `theorem.lateResultsDecider` or its own background calls for it.
- A reply saves in your app, not in the studio's sealed store.
- The open chat redraws when your core's notifier publishes under the session your core keeps the chat under, for example after your app saves a reply. With no `notifier` on the core, the chat redraws on its next turn or reload.
- A reply the core refuses, with `{ refuse: { text } }` from `prepare`, shows as the reply and runs no model.
- The core reads `host` from the setup's `host` export. Wrap each call as your app does for a request.
- "Continue live" on a replay answers `409`, because a replay cannot go on in your app's conversation. Start a new chat.
- The page shows no per-run trace for these replies.
- Draft runs, guardrail probes and key tests do not use the core.

Every other agent keeps the studio's own conversation.

### Keys a run uses

A profile's model names a key slot. `theorem.provider.vault` holds a key for each slot, so a studio run signs with the key the same profile uses in your app. Load the keys however your start script does, and read them when the entry loads; the studio never writes them down.

For a key that comes from a secret store, a slot can hold a function instead. The studio calls it with the provider and slot when a call needs the key. A slot left out or empty fails that run with the slot's name, not a guess at another key.

### Who a run acts as

A setup file can export `people` and `host` to let the builder pick who the project's tools act for:

```ts
import type { StudioActingAs, StudioPeople } from '@theoremjs/studio/people';

export const people: StudioPeople = {
  places: [{ id: 'stage', label: 'Stage' }],
  existing: (place) => [{ id: 'user-1', label: 'Test user' }], // optional
  fresh: (place) => makeTestUser(place), // optional; removing it later is yours
  start: undefined, // optional pick the studio opens on; without it, no one
};
export function host(request: Request, actingAs: StudioActingAs | undefined): unknown {
  return actingAs ? buildContextFor(actingAs.person.id) : undefined;
}
```

The builder picks a place and a person in Settings, under People. Each run carries the pick, and `host` builds the tools' context from it. `host` may be `async`; the run waits for it. Each person keeps their own chat and session. Without `people`, every run acts as no one.

## Show the studio in your app

Use this when your users should edit and run agents on your site: a playground, or an internal tool. You need a Vite build, the screen, and one server route.

### 1. Add the Vite plugin

`studioVite` resolves the screen's packages to your install, so your page has one copy of React and Astryx. It also serves the code editor's icons and the type declarations it checks a profile's code against.

```ts
// vite.config.ts
import { studioVite } from '@theoremjs/studio/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), studioVite({ hostRoot: import.meta.dirname })],
});
```

`hostRoot` is the folder of the app that shows the screen.

### 2. Show the screen

```tsx
import { LayerProvider } from '@astryxdesign/core/Layer';
import { Theme } from '@astryxdesign/core/theme';
import { theoremStudioTheme } from '@theoremjs/studio/ui/built/theorem-studio.ts';
import { openStudio } from '@theoremjs/studio/ui/lib/studio-open.ts';
import { StudioScreen } from '@theoremjs/studio/ui/studio-screen.tsx';
import '@theoremjs/studio/ui/figtree.css';
import '@astryxdesign/core/reset.css';
import '@astryxdesign/core/astryx.css';
import '@theoremjs/studio/ui/built/theme.css';
import '@theoremjs/studio/ui/motion.css';

// In the browser, before the first render: it reads this tab's kept workspace.
const opened = await openStudio();

export function Studio() {
  return (
    <Theme theme={theoremStudioTheme} mode="dark">
      <LayerProvider>
        <StudioScreen opened={opened} host={{ kernelVersion: '0.3.3' }} />
      </LayerProvider>
    </Theme>
  );
}
```

Render it in the browser only. `openStudio()` reads the tab's kept workspace from the browser, so it does not run on a server. It returns a promise: await it before the first render.

`host` tells the screen about your page:

| Field | What it does |
| --- | --- |
| `kernelVersion` | The `@theoremjs/agents` version, shown under the studio's title. Required. |
| `lentKeys` | Keys your page lends to whoever opens the studio. See [Lend your keys](#lend-your-keys). |
| `toolHandlers` | Handlers for your page's own function tools, by name. A tool with none answers with its sample reply or a stub. |
| `hasSettings` | True when your page has a door to Settings. Keys then show in Settings, not above the providers list. |
| `mountSurface` | Mounts the screen's surface while the screen is open, and returns the unmount. |
| `onReport` | Called as what is on screen changes, and with `null` when the screen closes. |

To show a picture of the studio on a page that is not the studio, such as a home page, use `StudioEditorPreview` from the same file. It draws the studio's editor for a workspace, open on the workspace's `selected` node: the toolbar with the issue count, over the inspector with each issue on its row. Nothing on it changes anything, it writes no storage, and it reports nothing. It takes `workspace`, and `on`, where your page's studio runs, so it shows the issues your studio would. On a remote tool, `probe` is a connection test already run, a `ProbeResult`: the inspector shows it done, scrolled to the end of the tool's page.

`StudioTreeMap`, from `ui/tree-map.tsx`, draws a workspace's tree, every row open, as the map draws: a map token for each row, and a line from each row to its children. Beside it, what feeds the tree, shared by every agent drawn: each provider once, with a line into each model it serves and the protocols those models speak under it; each tool the agents allow, by type, with a line into each Tools row that allows it, an MCP tool's sessions under it, and an agent tool's agent under it with a line to the runner; and one Runner, with a line from each agent's name but a host's and the steps of a turn under it. Past those stands the Tool runner, with a line from the runner's tool loop and what it checks of each call under it: permission, sign-in, network and the result. It has no background; it sits on what holds it. It takes `workspace`, and `agents`, the keys of the agents to draw (every agent when unset); nothing on it opens or changes anything. With `still`, the keys of the agents it shows closed, closed it shows those agents whole, with each agent's models and tools beside it, the runs one under another centred on the rows, and each row's lines running along one trunk to them, a model or tool two agents share drawn once with a line from each; an agent the tree draws as an agent tool's agent has a line back from that tool. With `closed`, the places of the tokens it shows closed, by id, in its own pixels, it grows out of something else: closed it stands at its own size from the top left of what holds it, with those tokens where they are given and nothing else, and growing, the tree draws out round them, and each glides to where it stands grown once its line reaches it, its line with it. With `grow`, from 0 to 1, it grows with the value and has no clock of its own: it grows to its size, what the tree does not draw folds away, and then it draws out from the tree's agents as one pen would, at an even pace, each line running out from the node it leaves and the node at its end showing as the line reaches it. Nothing moves before the drawing comes to it: what it shows closed glides into place once its line reaches it, its line with it, or, where something would show where it stands, sets off just before that shows and goes slower, so its line catches it as it lands. A token on its way passes under the tokens at rest; no two tokens at rest meet. With `fit`, a width and height, it fills that box grown, its rows and gaps stretching to it. With `room`, the box it stands in now, closed and grown it stands in the middle of that box, scaled down where it would not fit. With `draggable`, a token dragged moves where it is dropped, its lines with it, and the field dragged moves the whole map; nothing it moves is kept.

### 3. Answer at `/api/studio`

The screen sends every request under `/api/studio`. Mount one handler there:

```ts
import { createStudioDraftHandler, STUDIO_BASE } from '@theoremjs/studio/server';

const studio = createStudioDraftHandler();

export default {
  fetch(request: Request): Promise<Response> | Response {
    if (new URL(request.url).pathname.startsWith(`${STUDIO_BASE}/`)) return studio(request);
    return new Response('Not found', { status: 404 });
  },
};
```

The handler takes a Web `Request` and returns a `Response`. It serves no project: each request carries its draft.

Without lent keys, the handler answers three requests:

- the guardrail probe, on a scripted model, so no model is called;
- the key test: one request to the check the key's provider declares (`checkKey`), to public hosts only;
- the tool connection test, which reaches public hosts only.

Drafts then run in the browser, on the builder's own keys.

To call `onProbePassed` after the reply on a Worker, pass `ctx.waitUntil` as the second argument: `studio(request, (work) => ctx.waitUntil(work))`.

## Lend your keys

Use this when visitors without a key should still run drafts: a public playground on your free-tier keys. The drafts then run on your server, so you decide what they may use.

You describe the keys once, as a `LentKeys`. It says which models the keys run and which built-in tools each model may use. It also says how large a decision may be, including how many images it may carry (`decision.images`) and how heavy each may be (`decision.imageBytes`). A decision's own pictures and the ones dropped into its state count together, and what runs on the keys keep to. Give the same `LentKeys` to the screen and to the handler:

```ts
import type { LentKeys } from '@theoremjs/studio';
import { createStudioDraftHandler } from '@theoremjs/studio/server';

declare const keys: LentKeys;
declare const env: { GEMINI_KEY: string };

const studio = createStudioDraftHandler({
  lent: {
    mode: 'demo',
    keys,
    // Fill each key slot the draft's models name.
    hostOptions: (profile) => ({
      vault: Object.fromEntries(
        'models' in profile
          ? Object.values(profile.models).flatMap((model) => (model.keySlot ? [[model.keySlot, env.GEMINI_KEY]] : []))
          : [],
      ),
    }),
  },
  spend: (kind, request) => {
    // Count `kind` for whoever sent `request`. Throw a TheoremError to refuse it.
  },
});
```

```tsx
<StudioScreen opened={opened} host={{ kernelVersion: '0.3.3', lentKeys: keys }} />
```

`hostOptions` gets each draft's profile. The draft names its own key slots, so fill the slots its models name. A decision or embedding whose vault holds no key is refused with `auth`.

With `lent`, the handler also runs chats, calls, decisions, and embeddings. A draft that names a model the keys do not run is refused with the reason `LentKeys.violation` gives.

| Option | What it does |
| --- | --- |
| `lent` | `{ mode: 'demo', keys }`, with `hostOptions` filling each profile's key slots, and your tool handlers. Without it, no draft runs on the server. |
| `spend` | Spends one `decision`, `call`, or `agent` turn for whoever sent the request, before it runs. Throw a `TheoremError` to refuse it; the screen shows its wording. Default: nothing is counted. |
| `resolveHost` | Resolves the names the connection test calls, so the network guard refuses one that answers a private address. Workers have no DNS lookup: pass `dnsOverHttpsResolver(...)`. Default: `lent.resolveHost`. |
| `onProbePassed` | Gets each probed text that some guardrail boundary let through, after the reply. |
| `sessionStore`, `pageToolBroker`, `own` | Where visitor sessions, page tool results, and a running chat's steers and stops are kept. Default: in memory. A host on several isolates needs stores they all reach. |
| `conversationKey` | The key chat conversations are sealed with. Default: a new one for this handler's lifetime. A restart, or another isolate, then cannot open a chat, and the chat continues from the page's transcript. Pass one key to every isolate to keep each conversation on the server. |
| `draftNetwork` | True only when the handler serves the builder alone, on their own machine, as the command's does. A connection test then keeps to the draft's network guardrail. Otherwise it reaches public hosts only. |

Live calls on lent keys open a WebSocket to `/api/live/relay`, not `/api/studio`. This package does not ship that relay. Build it on your server with `attachStudioLiveSession` from `@theoremjs/studio/browser`, and see the relay section of [`@theoremjs/web`](https://www.npmjs.com/package/@theoremjs/web).

## Entry points

| Import | What it holds |
| --- | --- |
| `theorem-studio` | The command. |
| `@theoremjs/studio/server` | `createStudioDraftHandler`, `STUDIO_BASE`, and their types. |
| `@theoremjs/studio/ui/*` | The screen: `ui/studio-screen.tsx`, `ui/lib/studio-open.ts`, the theme in `ui/built/`, and the stylesheets. |
| `@theoremjs/studio/vite` | `studioVite`. |
| `@theoremjs/studio/conversation` | `StudioConversations` and `StudioConversation`, for a setup file. |
| `@theoremjs/studio/people` | `StudioPeople` and `StudioActingAs`, for a setup file. |
| `@theoremjs/studio/browser` | Runs a draft in the browser on the builder's keys, and `attachStudioLiveSession` for a live relay. |
| `@theoremjs/studio/runtime` | `studioScope` and the run functions the handler is built on, for a server of your own. |
| `@theoremjs/studio/surface` | `studioSurface`: the draft as nodes an agent can read and set. |
| `@theoremjs/studio` | The draft and its tools (below). |

## The `@theoremjs/studio` entry

Use these when you build on the studio's draft yourself: compile it, export it as source, or probe its guardrails.

| Export | Purpose |
| --- | --- |
| `StudioDraft`, `createBlankDraft()`, `createExampleDraft()`, `COOKBOOKS` | Editable profile draft; blank, the travel concierge, or the canonical cookbook catalog (`research`, `concierge`, `architect`, `live-concierge`, `decision`, `gemini-embedding-2`, `narrator`, `console`) |
| `createResearchWorkspace()`, `addResearchExample()`, `createResearchScoutDraft()`, `createPageReaderExampleDraft()`, `cookbookOpening()`, `openingFromRecords()` | The lead system cookbook: `research.scout` (OpenRouter `openrouter/free` by default, Gemini `gemini-3.8-flash` on `geminiInteractions` to pick, streamed thoughts, prose reply, liquid tool labels; no attachment accept list and no effort select — Goals examples turn those on) linked to `research.pagereader` (Jev decision profile that filters page passages at `post_tool`). `cookbookOpening('research')` projects its recorded `.trace.json` with the same helpers Replay exchange and Continue live use |
| `projectProfileSlice()`, `projectToolSlice()`, `stitchCookbook()`, `resolveCookbookSlice()` | Project or stitch individual profile facets, tool sub-objects (`auth`, `mapping`, `labels`), or full runnable programs from `COOKBOOKS` |
| `GOOGLE_BUILTIN_TOOLS`, `OPENROUTER_BUILTIN_TOOLS`, `GOOGLE_SPEECH_VOICES`, `localBindingViolation()`, `ollamaModelThinks()` | Provider and model cookbooks: hosted builtin tool definitions, provider media/voice vocabularies, and model binding checks |
| `createDecisionExampleDraft()`, `decisionExampleDraft(images?)`, `DECISION_EXAMPLE_STATE`, `decisionExampleAssets()` | The Pantry cookbook (`COOKBOOKS.decision`, agent `pantry.jev`): Jev 1.14 asked about a pantry shelf, with box, Number and Choice questions. Its four pictures ship with it, and load only when the example is made, so `createDecisionExampleDraft` and `decisionExampleAssets` return a promise; `decisionExampleDraft` is the same draft with the pictures it is given, none by default, for a page that only shows its shape. The ginger, the colour chart and the flag are the decision's own; a decision sends each one its state or questions name. Each box question names the image it reads: the Ginger and Union Jack questions read `photo`, and the chart question reads `<apple_ripeness>`. The run tab starts with the shelf in its state. Each is written as its reference, such as `<ginger>`, in the state or in the questions. The shelf and ginger photos are CC0 and the flag is public domain, all from Wikimedia Commons. The colour chart was drawn for the example |
| `createLiveExampleDraft()`, `createGeminiEmbeddingExampleDraft()`, `createNarratorExampleDraft()`, `createConsoleExampleDraft()`, `createArchitectWorkspace()` | The other examples: the concierge as a live agent, a multimodal embedding profile on Gemini Embeddings 2's free preview model that takes every file type it does, a speech narrator, a host tool console, and a code architect that calls the narrator through an agent tool |
| `setProfileType()`, `includeFacet()`, `excludeFacet()`, `newModelBinding()`, `newToolSpec()` | Draft edits that keep it consistent with `PROFILE_GRAPH` |
| `studioTree()`, `studioNodeRef()`, `modelBindingNodeId()`, `toolSpecNodeId()` | The draft as a tree; node ids that issues point at |
| `compileStudio()` | Draft → profile definition, custom tools, structured schema; or issues keyed by node |
| `studioSource()` | Compiled draft as a TypeScript module (`registerTool`, `defineProfile`, `registerProfile`) |
| `LentKeys`, `LentHolds`, `StudioRunsOn`, `ON_OWN_KEYS`, `modelBindingViolation()` | What a studio runs on: a page's lent keys (which models, built-ins, and decision sizes they allow, and what runs on them keep to whatever a profile says), or the builder's own keys or machine, where a profile runs as written |
| `zodFromJsonSchema()`, `parseJsonSchema()` | Authored JSON Schema → Zod for registration |
| `maskedStudioRun()`, `studioRunCredentials()`, `withStudioRunCredentials()`, `readStudioRunIdFromUrl()`, `studioRunDefines()` | Handoff of a compiled draft to the run tab: the copy the browser keeps has its tools' credentials masked, and the run tab gets them back from the studio tab that opened it. `studioRunDefines()` says whether a kept run still defines on this package |
| `createStudioTransport()`, `studioInterface()` | The run tab's transport for a compiled draft; its `traces` feed receives the records each run writes |
| `runGuardrailProbes()`, `runGuardrailProbe()`, `probeDraft()`, `PROBE_BOUNDARIES`, `PROBE_BOUNDARY_NOTES`, `PROBE_STATUSES` | Test a draft's guardrails: send one text across every boundary, or across one, on a scripted model. Each boundary answers with a status (passed, flagged, redacted, or blocked), whether its turn was tainted by a remote read, the guardrail events, what went on past the boundary, and the turn's trace records. No model or host is called. Each boundary's note says what crosses it, when the kernel reads it and what the kernel does there |
| `PROBE_BATTERY` | Hard texts to probe with: disguised attacks and harmless texts that look like attacks, each with the boundary it crosses and whether a guardrail should act on it |
| `createStudioTraceRouter()`, `STUDIO_RUN_METADATA_KEY`, `StudioTraceLine` | Trace delivery: the server registers the router's sink for `STUDIO_TRACE_DESTINATION`; each run opens a route and passes its metadata, and gets back `{ type: 'trace', record }` lines (after a text run's events, or on the Live socket as each record is written) |
| `demoToolSpecs()`, `demoInputsSpec()` | Every example tool seed, and the inputs facet seed |
| `DEMO_CONCIERGE_SYSTEM`, `DEMO_ALLOWED_HOSTS` | Demo system prompt and egress allowlist |
| `DEMO_HTTP_SAMPLE_INPUT`, `demoHttpSampleInput()` | Connection-test payloads for demo HTTP tools |
| `registerStudioTools()`, `StudioToolHandlers` | Register a draft's tools; a function tool answers with its sample reply, else the handler the host gives for its name, else a stub from its output schema |
| `stubOutputFromSchema()` | Generic stub object from a JSON Schema |
| `StudioInputsSpec`, `StudioToolSeed`, `StudioToolSpecSeed` | Serializable seed shapes |
